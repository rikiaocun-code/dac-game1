import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated, verifyPlayerToken } from "@/lib/auth/session";
import { findRoomByCode } from "@/lib/game/room-loader";

const saveRanksSchema = z.object({
  roundNumber: z.number().int().min(1).optional(),
  daifugoTableIndex: z.number().int().min(1).max(26),
  ranks: z
    .array(
      z.object({
        playerId: z.string().uuid(),
        rank: z.number().int().min(1).max(50),
      })
    )
    .min(1, "順位を入力してください"),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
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

    const rawBody = await request.json().catch(() => null);
    const parsed = saveRanksSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "順位データを確認してください" },
        { status: 400 }
      );
    }

    const targetRound = parsed.data.roundNumber ?? room.currentRound;
    const supabase = getSupabaseAdmin();

    if (!isAdmin) {
      if (room.status !== "DAIFUGO" || targetRound !== room.currentRound) {
        return NextResponse.json(
          { error: "大富豪対局フェーズ中のみ卓内から順位を入力できます。" },
          { status: 403 }
        );
      }

      const { data: membership } = await supabase
        .from("round_assignments")
        .select("id")
        .eq("room_id", room.id)
        .eq("round_number", targetRound)
        .eq("daifugo_table_index", parsed.data.daifugoTableIndex)
        .eq("player_id", player!.playerId)
        .maybeSingle();

      if (!membership) {
        return NextResponse.json(
          { error: "自分が所属する大富豪卓の順位のみ入力できます。" },
          { status: 403 }
        );
      }
    }

    const rpcPayload = parsed.data.ranks.map((r) => ({
      player_id: r.playerId,
      rank: r.rank,
    }));

    const { error: rpcErr } = await supabase.rpc("rpc_save_daifugo_ranks", {
      p_room_id: room.id,
      p_round_number: targetRound,
      p_daifugo_table_index: parsed.data.daifugoTableIndex,
      p_ranks: rpcPayload,
    });

    if (rpcErr) {
      const msg = rpcErr.message || "";
      if (msg.includes("INVALID_RANKS_PAYLOAD")) {
        return NextResponse.json(
          {
            error:
              "卓メンバー全員（離脱者含む）に 1位〜最下位 を重複・未入力なしで設定してください。",
          },
          { status: 400 }
        );
      }
      if (msg.includes("PLAYER_NOT_IN_DAIFUGO_TABLE")) {
        return NextResponse.json(
          { error: "指定された卓に所属しないプレイヤーが含まれています。" },
          { status: 400 }
        );
      }
      throw rpcErr;
    }

    // 精算後の順位修正時は自動で再精算を実行して賞金・還流・予想的中を再同期
    const shouldResettle =
      room.status === "SETTLEMENT" ||
      room.status === "FINISHED" ||
      targetRound < room.currentRound;

    if (shouldResettle) {
      const { error: settleErr } = await supabase.rpc("rpc_settle_round", {
        p_room_id: room.id,
        p_round_number: targetRound,
      });
      if (
        settleErr &&
        !settleErr.message.includes("INCOMPLETE_DAIFUGO_RANKS")
      ) {
        console.error("[daifugo/ranks] auto re-settlement warning:", settleErr);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/rooms/[code]/daifugo/ranks]", err);
    return NextResponse.json(
      { error: "着順の保存に失敗しました。" },
      { status: 500 }
    );
  }
}
