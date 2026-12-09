import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated, verifyPlayerToken } from "@/lib/auth/session";
import { findRoomByCode } from "@/lib/game/room-loader";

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
        { error: "認証が必要です。" },
        { status: 401 }
      );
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
          { error: "オークション進行中のみ確定取り消しが可能です。" },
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

    const { error: rpcErr } = await supabase.rpc("rpc_unlock_auction_slot", {
      p_room_id: room.id,
      p_slot_id: slot.id,
      p_updated_by_player_id: player?.playerId ?? null,
    });

    if (rpcErr) throw rpcErr;

    // 要件修正 #4: 精算後のアンロック時も自動で再精算を実行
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
        console.error("[unlock] auto re-settlement warning:", settleErr);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/rooms/[code]/slots/[slotId]/unlock]", err);
    return NextResponse.json(
      { error: "スロット確定の取り消しに失敗しました。" },
      { status: 500 }
    );
  }
}
