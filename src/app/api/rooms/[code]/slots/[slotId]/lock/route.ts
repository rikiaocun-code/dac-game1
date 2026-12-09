import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated, verifyPlayerToken } from "@/lib/auth/session";
import { findRoomByCode } from "@/lib/game/room-loader";

const lockSlotSchema = z.object({
  winnerPlayerId: z.string().uuid("落札者を選択してください"),
  winningBid: z
    .number()
    .int("整数で入力してください")
    .min(0, "0以上で入力してください")
    .max(10_000_000, "金額が大きすぎます")
    .refine((v) => v % 1000 === 0, "落札額は1,000単位で入力してください"),
  isRandomDrawn: z.boolean().optional().default(false),
  allowModify: z.boolean().optional().default(false),
});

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
    const [player, isAdmin] = await Promise.all([
      verifyPlayerToken(room.id, token),
      isAdminAuthenticated(room.id, room.code),
    ]);

    if (!isAdmin && !player) {
      return NextResponse.json(
        { error: "認証が必要です。ルームへ再接続してください。" },
        { status: 401 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = lockSlotSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "入力内容を確認してください" },
        { status: 400 }
      );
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

    // 非管理者は現在ラウンドのAUCTIONフェーズかつ自分の所属卓のみ書記可能
    if (!isAdmin) {
      if (
        room.status !== "AUCTION" ||
        slot.round_number !== room.currentRound
      ) {
        return NextResponse.json(
          { error: "オークション進行中のみ卓内書記から確定できます。" },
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
          { error: "自分が所属するオークション卓のスロットのみ操作できます。" },
          { status: 403 }
        );
      }
    }

    const { data: rpcResult, error: rpcErr } = await supabase.rpc(
      "rpc_lock_auction_slot",
      {
        p_room_id: room.id,
        p_slot_id: slot.id,
        p_winner_player_id: parsed.data.winnerPlayerId,
        p_winning_bid: parsed.data.winningBid,
        p_is_random_drawn: parsed.data.isRandomDrawn,
        p_updated_by_player_id: player?.playerId ?? null,
        p_allow_modify: parsed.data.allowModify || isAdmin,
        p_allow_negative_balance: isAdmin,
      }
    );

    if (rpcErr) {
      const msg = rpcErr.message || "";
      if (msg.includes("SLOT_ALREADY_LOCKED")) {
        return NextResponse.json(
          {
            error:
              "このスロットは既に確定済みです。変更する場合は「修正モード」から上書きしてください。",
          },
          { status: 409 }
        );
      }
      if (msg.includes("INSUFFICIENT_BALANCE")) {
        return NextResponse.json(
          {
            error:
              "選択されたプレイヤーの所持残高が落札額を下回っています。金額または落札者を確認してください。",
          },
          { status: 400 }
        );
      }
      if (msg.includes("PLAYER_NOT_IN_AUCTION_TABLE")) {
        return NextResponse.json(
          { error: "指定されたプレイヤーはこのオークション卓のメンバーではありません。" },
          { status: 400 }
        );
      }
      throw rpcErr;
    }

    // 精算済みラウンドの修正時は還流プール・残高の整合性を保つため自動で再精算
    const shouldResettle =
      room.status === "SETTLEMENT" ||
      room.status === "FINISHED" ||
      (slot.round_number as number) < room.currentRound;

    if (shouldResettle) {
      const { error: settleErr } = await supabase.rpc("rpc_settle_round", {
        p_room_id: room.id,
        p_round_number: slot.round_number as number,
      });
      if (settleErr && !settleErr.message.includes("INCOMPLETE_DAIFUGO_RANKS")) {
        console.error("[lock] auto re-settlement warning:", settleErr);
      }
    }

    return NextResponse.json({ ok: true, result: rpcResult });
  } catch (err) {
    console.error("[POST /api/rooms/[code]/slots/[slotId]/lock]", err);
    return NextResponse.json(
      { error: "スロットの確定に失敗しました。" },
      { status: 500 }
    );
  }
}
