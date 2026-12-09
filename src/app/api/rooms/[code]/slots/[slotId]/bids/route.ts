import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated, verifyPlayerToken } from "@/lib/auth/session";
import { findRoomByCode } from "@/lib/game/room-loader";

const submitBidSchema = z.object({
  bidAmount: z
    .number()
    .int("整数で入力してください")
    .min(0, "0以上で入力してください")
    .max(10_000_000, "金額が大きすぎます")
    .refine((v) => v % 1000 === 0, "入札額は1,000単位で入力してください"),
});

/**
 * 封印入札の取得：
 * - OPEN中: 自分の入札額（myBid）のみ返却。他プレイヤーの金額は絶対に返却しない。
 * - REVEALED / LOCKED: 卓メンバー全員の開票結果を返却。
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ code: string; slotId: string }> }
) {
  try {
    const { code, slotId } = await context.params;
    const room = await findRoomByCode(code);
    if (!room) {
      return NextResponse.json(
        { error: "指定されたルームが見つかりません。" },
        { status: 404 }
      );
    }

    const token = request.headers.get("x-player-token");
    const [player, isAdmin] = await Promise.all([
      verifyPlayerToken(room.id, token),
      isAdminAuthenticated(room.id, room.code),
    ]);

    if (!isAdmin && !player) {
      return NextResponse.json({ error: "認証が必要です。" }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const { data: slot, error: slotErr } = await supabase
      .from("auction_slots")
      .select("id, room_id, round_number, auction_table_index, status")
      .eq("id", slotId)
      .eq("room_id", room.id)
      .maybeSingle();

    if (slotErr || !slot) {
      return NextResponse.json(
        { error: "対象のスロットが見つかりません。" },
        { status: 404 }
      );
    }

    // 非管理者は自分が所属するオークション卓のスロットのみ取得可
    if (!isAdmin) {
      const { data: membership } = await supabase
        .from("round_assignments")
        .select("id")
        .eq("room_id", room.id)
        .eq("round_number", slot.round_number)
        .eq("auction_table_index", slot.auction_table_index)
        .eq("player_id", player!.playerId)
        .maybeSingle();

      if (!membership) {
        return NextResponse.json(
          { error: "他卓のスロット入札情報は参照できません。" },
          { status: 403 }
        );
      }
    }

    // 自分の入札額（プレイヤー時のみ）
    let myBid: number | null = null;
    if (player) {
      const { data: ownRow } = await supabase
        .from("sealed_bids")
        .select("bid_amount")
        .eq("slot_id", slot.id)
        .eq("player_id", player.playerId)
        .maybeSingle();
      if (ownRow) {
        myBid = Number(ownRow.bid_amount);
      }
    }

    // OPEN中は他人の入札額を一切返却しない（要件7.5 #1厳守）
    if (slot.status === "OPEN") {
      return NextResponse.json(
        { status: "OPEN", myBid, bids: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // REVEALED / LOCKED 時のみ全員の入札結果を開示
    const [{ data: members }, { data: bidRows }] = await Promise.all([
      supabase
        .from("round_assignments")
        .select("player_id, players!inner(id, name, is_active)")
        .eq("room_id", room.id)
        .eq("round_number", slot.round_number)
        .eq("auction_table_index", slot.auction_table_index),
      supabase
        .from("sealed_bids")
        .select("player_id, bid_amount")
        .eq("slot_id", slot.id),
    ]);

    const bidMap = new Map<string, number>();
    for (const row of bidRows ?? []) {
      bidMap.set(row.player_id as string, Number(row.bid_amount));
    }

    const bids = (members ?? [])
      .map((m) => {
        const p = Array.isArray(m.players) ? m.players[0] : m.players;
        const pid = m.player_id as string;
        const hasSubmitted = bidMap.has(pid);
        return {
          playerId: pid,
          playerName: (p?.name as string) ?? "",
          isActive: Boolean(p?.is_active),
          bidAmount: hasSubmitted ? (bidMap.get(pid) ?? 0) : 0,
          submitted: hasSubmitted,
        };
      })
      .sort((a, b) => b.bidAmount - a.bidAmount);

    return NextResponse.json(
      { status: slot.status, myBid, bids },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[GET /api/rooms/[code]/slots/[slotId]/bids]", err);
    return NextResponse.json(
      { error: "入札情報の取得に失敗しました。" },
      { status: 500 }
    );
  }
}

/**
 * 封印入札の提出（全員提出完了時は自動で一斉開票）
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ code: string; slotId: string }> }
) {
  try {
    const { code, slotId } = await context.params;
    const room = await findRoomByCode(code);
    if (!room) {
      return NextResponse.json(
        { error: "指定されたルームが見つかりません。" },
        { status: 404 }
      );
    }

    const token = request.headers.get("x-player-token");
    const player = await verifyPlayerToken(room.id, token);
    if (!player) {
      return NextResponse.json(
        { error: "プレイヤー認証が必要です。" },
        { status: 401 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = submitBidSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "入札額を確認してください" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: submitRes, error: submitErr } = await supabase.rpc(
      "rpc_submit_sealed_bid",
      {
        p_room_id: room.id,
        p_slot_id: slotId,
        p_player_id: player.playerId,
        p_bid_amount: parsed.data.bidAmount,
      }
    );

    if (submitErr) {
      const msg = submitErr.message || "";
      if (msg.includes("PREVIOUS_SLOT_NOT_LOCKED")) {
        return NextResponse.json(
          { error: "前のスロットが確定するまで次のスロットには入札できません。" },
          { status: 409 }
        );
      }
      if (msg.includes("INSUFFICIENT_BALANCE")) {
        return NextResponse.json(
          { error: "所持残高を超える金額は入札できません。" },
          { status: 400 }
        );
      }
      if (msg.includes("SLOT_NOT_OPEN")) {
        return NextResponse.json(
          { error: "このスロットは既に開票または確定されています。" },
          { status: 409 }
        );
      }
      if (msg.includes("PLAYER_NOT_IN_AUCTION_TABLE")) {
        return NextResponse.json(
          { error: "このオークション卓のメンバーではありません。" },
          { status: 403 }
        );
      }
      throw submitErr;
    }

    const resultObj = submitRes as { all_submitted?: boolean } | null;
    let revealed = false;

    // 卓のアクティブメンバー全員が提出完了したら即座に一斉開票
    if (resultObj?.all_submitted) {
      const { error: revErr } = await supabase.rpc("rpc_reveal_sealed_slot", {
        p_room_id: room.id,
        p_slot_id: slotId,
      });
      if (!revErr) {
        revealed = true;
      }
    }

    return NextResponse.json({
      ok: true,
      bidAmount: parsed.data.bidAmount,
      revealed,
    });
  } catch (err) {
    console.error("[POST /api/rooms/[code]/slots/[slotId]/bids]", err);
    return NextResponse.json(
      { error: "封印入札の提出に失敗しました。" },
      { status: 500 }
    );
  }
}

/**
 * 手動開票（卓内書記またはホスト）
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ code: string; slotId: string }> }
) {
  try {
    const { code, slotId } = await context.params;
    const room = await findRoomByCode(code);
    if (!room) {
      return NextResponse.json(
        { error: "指定されたルームが見つかりません。" },
        { status: 404 }
      );
    }

    const token = request.headers.get("x-player-token");
    const [player, isAdmin] = await Promise.all([
      verifyPlayerToken(room.id, token),
      isAdminAuthenticated(room.id, room.code),
    ]);

    if (!isAdmin && !player) {
      return NextResponse.json({ error: "認証が必要です。" }, { status: 401 });
    }

    const supabase = getSupabaseAdmin();
    const { data: slot, error: slotErr } = await supabase
      .from("auction_slots")
      .select("id, room_id, round_number, auction_table_index")
      .eq("id", slotId)
      .eq("room_id", room.id)
      .maybeSingle();

    if (slotErr || !slot) {
      return NextResponse.json(
        { error: "対象のスロットが見つかりません。" },
        { status: 404 }
      );
    }

    if (!isAdmin) {
      if (
        room.status !== "AUCTION" ||
        slot.round_number !== room.currentRound
      ) {
        return NextResponse.json(
          { error: "オークション進行中のみ開票できます。" },
          { status: 403 }
        );
      }

      const { data: assignment } = await supabase
        .from("round_assignments")
        .select("id")
        .eq("room_id", room.id)
        .eq("round_number", slot.round_number)
        .eq("auction_table_index", slot.auction_table_index)
        .eq("player_id", player!.playerId)
        .maybeSingle();

      if (!assignment) {
        return NextResponse.json(
          { error: "自分が所属するオークション卓でのみ開票できます。" },
          { status: 403 }
        );
      }
    }

    // 先頭の未確定スロット以外は手動開票不可（順次進行ガード）
    const { data: firstOpenSlot } = await supabase
      .from("auction_slots")
      .select("id")
      .eq("room_id", room.id)
      .eq("round_number", slot.round_number)
      .eq("auction_table_index", slot.auction_table_index)
      .neq("status", "LOCKED")
      .order("slot_index", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!firstOpenSlot || firstOpenSlot.id !== slot.id) {
      return NextResponse.json(
        { error: "前のスロットが確定するまでこのスロットは開票できません。" },
        { status: 409 }
      );
    }

    const { data, error } = await supabase.rpc("rpc_reveal_sealed_slot", {
      p_room_id: room.id,
      p_slot_id: slot.id,
    });

    if (error) throw error;

    return NextResponse.json({ ok: true, result: data });
  } catch (err) {
    console.error("[PATCH /api/rooms/[code]/slots/[slotId]/bids]", err);
    return NextResponse.json(
      { error: "開票処理に失敗しました。" },
      { status: 500 }
    );
  }
}
