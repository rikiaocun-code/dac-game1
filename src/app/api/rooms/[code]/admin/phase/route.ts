import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/auth/session";
import { getRoundPrizeConfig } from "@/lib/game/defaults";
import { findRoomByCode } from "@/lib/game/room-loader";
import {
  assignAuctionTables,
  assignDaifugoTablesRoundRobin,
} from "@/lib/game/shuffle";

const phaseActionSchema = z.object({
  action: z.enum([
    "START_GAME",
    "TO_PREDICTION",
    "TO_DAIFUGO",
    "SETTLE_ROUND",
    "NEXT_ROUND",
    "FINISH_GAME",
  ]),
  roundNumber: z.number().int().min(1).optional(),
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

    if (!(await isAdminAuthenticated(room.id, room.code))) {
      return NextResponse.json(
        { error: "管理者認証が必要です。" },
        { status: 401 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = phaseActionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "不正なフェーズ遷移リクエストです。" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { action } = parsed.data;

    if (action === "START_GAME" || action === "NEXT_ROUND") {
      const nextRound = action === "START_GAME" ? 1 : room.currentRound + 1;

      if (action === "START_GAME" && room.status !== "LOBBY") {
        return NextResponse.json(
          { error: "ゲームは既に開始されています。" },
          { status: 409 }
        );
      }

      if (action === "NEXT_ROUND") {
        if (room.status !== "SETTLEMENT") {
          return NextResponse.json(
            { error: "精算フェーズからのみ次ラウンドへ進めます。" },
            { status: 409 }
          );
        }
        if (nextRound > room.settings.totalRounds) {
          return NextResponse.json(
            { error: "すでに最終ラウンドが完了しています。" },
            { status: 409 }
          );
        }
      }

      const { data: activePlayers, error: pErr } = await supabase
        .from("players")
        .select("id")
        .eq("room_id", room.id)
        .eq("is_active", true);

      if (pErr) throw pErr;
      const activeIds = (activePlayers ?? []).map((p) => p.id as string);
      if (activeIds.length < 2) {
        return NextResponse.json(
          { error: "開始にはアクティブな参加者が2名以上必要です。" },
          { status: 400 }
        );
      }

      const assignments = assignAuctionTables(
        activeIds,
        room.settings.tableCount
      );
      const roundCfg = getRoundPrizeConfig(room.settings, nextRound);

      const { error: rpcErr } = await supabase.rpc("rpc_start_round", {
        p_room_id: room.id,
        p_round_number: nextRound,
        p_assignments: assignments,
        p_slots_per_table: room.settings.slotsPerTable,
        p_initial_balance: room.settings.initialBalance,
        p_round_grant: nextRound >= 2 ? roundCfg.roundGrant : 0,
      });

      if (rpcErr) throw rpcErr;

      return NextResponse.json({
        ok: true,
        status: "AUCTION",
        currentRound: nextRound,
      });
    }

    if (action === "TO_PREDICTION") {
      if (room.status !== "AUCTION") {
        return NextResponse.json(
          { error: "オークションフェーズからのみ1位予想へ進めます。" },
          { status: 409 }
        );
      }

      const { error } = await supabase
        .from("rooms")
        .update({ status: "PREDICTION", is_prediction_locked: false })
        .eq("id", room.id);

      if (error) throw error;

      return NextResponse.json({ ok: true, status: "PREDICTION" });
    }

    if (action === "TO_DAIFUGO") {
      if (room.status !== "PREDICTION") {
        return NextResponse.json(
          { error: "1位予想フェーズからのみ大富豪フェーズへ進めます。" },
          { status: 409 }
        );
      }

      const { data: currentAssignments, error: aErr } = await supabase
        .from("round_assignments")
        .select("id, player_id, auction_table_index")
        .eq("room_id", room.id)
        .eq("round_number", room.currentRound);

      if (aErr) throw aErr;
      if (!currentAssignments || currentAssignments.length === 0) {
        return NextResponse.json(
          { error: "当ラウンドの参加者割当が見つかりません。" },
          { status: 400 }
        );
      }

      const daifugoMap = assignDaifugoTablesRoundRobin(
        currentAssignments.map((a) => ({
          playerId: a.player_id as string,
          auctionTableIndex: a.auction_table_index as number,
        })),
        room.settings.tableCount
      );

      // 各プレイヤーの daifugo_table_index を更新
      await Promise.all(
        daifugoMap.map(async (item) => {
          const { error: uErr } = await supabase
            .from("round_assignments")
            .update({
              daifugo_table_index: item.daifugoTableIndex,
              daifugo_rank: null,
            })
            .eq("room_id", room.id)
            .eq("round_number", room.currentRound)
            .eq("player_id", item.playerId);
          if (uErr) throw uErr;
        })
      );

      const { error: rErr } = await supabase
        .from("rooms")
        .update({
          status: "DAIFUGO",
          is_prediction_locked: true,
        })
        .eq("id", room.id);

      if (rErr) throw rErr;

      return NextResponse.json({ ok: true, status: "DAIFUGO" });
    }

    if (action === "SETTLE_ROUND") {
      if (
        room.status !== "DAIFUGO" &&
        room.status !== "SETTLEMENT" &&
        room.status !== "FINISHED"
      ) {
        return NextResponse.json(
          { error: "大富豪フェーズ以降でのみ精算を実行できます。" },
          { status: 409 }
        );
      }

      const targetRound = parsed.data.roundNumber ?? room.currentRound;
      const { data, error: rpcErr } = await supabase.rpc("rpc_settle_round", {
        p_room_id: room.id,
        p_round_number: targetRound,
      });

      if (rpcErr) {
        if (rpcErr.message.includes("INCOMPLETE_DAIFUGO_RANKS")) {
          return NextResponse.json(
            {
              error:
                "着順が未入力の大富豪卓があります。全卓の順位を確定してから精算してください。",
            },
            { status: 400 }
          );
        }
        throw rpcErr;
      }

      return NextResponse.json({
        ok: true,
        status: room.status === "DAIFUGO" ? "SETTLEMENT" : room.status,
        summary: data,
      });
    }

    if (action === "FINISH_GAME") {
      if (room.status !== "SETTLEMENT") {
        return NextResponse.json(
          { error: "精算フェーズからのみ最終結果へ進めます。" },
          { status: 409 }
        );
      }

      const { error } = await supabase
        .from("rooms")
        .update({ status: "FINISHED" })
        .eq("id", room.id);

      if (error) throw error;

      return NextResponse.json({ ok: true, status: "FINISHED" });
    }

    return NextResponse.json({ error: "未対応の操作です。" }, { status: 400 });
  } catch (err) {
    console.error("[POST /api/rooms/[code]/admin/phase]", err);
    return NextResponse.json(
      { error: "フェーズ遷移に失敗しました。" },
      { status: 500 }
    );
  }
}
