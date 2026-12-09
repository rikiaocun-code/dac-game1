import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated, verifyPlayerToken } from "@/lib/auth/session";
import { findRoomByCode } from "@/lib/game/room-loader";

const predictionSchema = z
  .object({
    isNoneSelected: z.boolean(),
    targetPlayerId: z.string().uuid().nullable().optional(),
  })
  .refine(
    (d) =>
      (d.isNoneSelected && !d.targetPlayerId) ||
      (!d.isNoneSelected && Boolean(d.targetPlayerId)),
    "投票対象または「該当なし」を選択してください"
  );

/**
 * 1位予想の取得：
 * - PREDICTION / DAIFUGO 中は自分自身の投票のみ返却（他人の投票先は完全秘匿）
 * - SETTLEMENT / FINISHED 以降のみ全員の投票を公開
 */
export async function GET(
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

    const supabase = getSupabaseAdmin();

    let myPrediction: {
      targetPlayerId: string | null;
      isNoneSelected: boolean;
    } | null = null;

    if (player && room.currentRound > 0) {
      const { data: own } = await supabase
        .from("predictions")
        .select("target_player_id, is_none_selected")
        .eq("room_id", room.id)
        .eq("round_number", room.currentRound)
        .eq("voter_player_id", player.playerId)
        .maybeSingle();

      if (own) {
        myPrediction = {
          targetPlayerId: (own.target_player_id as string | null) ?? null,
          isNoneSelected: Boolean(own.is_none_selected),
        };
      }
    }

    // 精算フェーズ以前は他人の投票先を絶対に返却しない
    if (room.status !== "SETTLEMENT" && room.status !== "FINISHED") {
      return NextResponse.json(
        { myPrediction, revealedPredictions: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const { data: allRows, error } = await supabase
      .from("predictions")
      .select(
        "id, round_number, voter_player_id, target_player_id, is_none_selected"
      )
      .eq("room_id", room.id)
      .order("round_number", { ascending: true });

    if (error) throw error;

    return NextResponse.json(
      {
        myPrediction,
        revealedPredictions: (allRows ?? []).map((r) => ({
          id: r.id as string,
          roundNumber: r.round_number as number,
          voterPlayerId: r.voter_player_id as string,
          targetPlayerId: (r.target_player_id as string | null) ?? null,
          isNoneSelected: Boolean(r.is_none_selected),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[GET /api/rooms/[code]/predictions]", err);
    return NextResponse.json(
      { error: "予想情報の取得に失敗しました。" },
      { status: 500 }
    );
  }
}

/**
 * 1位予想・秘密投票の提出／更新
 */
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
    const player = await verifyPlayerToken(room.id, token);
    if (!player) {
      return NextResponse.json(
        { error: "プレイヤー認証が必要です。" },
        { status: 401 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = predictionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "投票内容を確認してください" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("rpc_submit_prediction", {
      p_room_id: room.id,
      p_round_number: room.currentRound,
      p_voter_player_id: player.playerId,
      p_target_player_id: parsed.data.isNoneSelected
        ? null
        : (parsed.data.targetPlayerId ?? null),
      p_is_none_selected: parsed.data.isNoneSelected,
    });

    if (error) {
      const msg = error.message || "";
      if (msg.includes("PREDICTION_LOCKED")) {
        return NextResponse.json(
          {
            error:
              "投票はすでにロックされています。訂正が必要な場合はホストにロック解除を依頼してください。",
          },
          { status: 409 }
        );
      }
      if (msg.includes("NOT_IN_PREDICTION_PHASE")) {
        return NextResponse.json(
          { error: "現在は1位予想フェーズではありません。" },
          { status: 409 }
        );
      }
      if (msg.includes("INVALID_PREDICTION_TARGET")) {
        return NextResponse.json(
          { error: "自分自身には投票できません。" },
          { status: 400 }
        );
      }
      if (msg.includes("TARGET_NOT_IN_SAME_AUCTION_TABLE")) {
        return NextResponse.json(
          { error: "同じオークション卓のメンバーのみ選択できます。" },
          { status: 400 }
        );
      }
      if (msg.includes("VOTER_NOT_ASSIGNED")) {
        return NextResponse.json(
          { error: "このラウンドの参加メンバーに登録されていません。" },
          { status: 403 }
        );
      }
      throw error;
    }

    return NextResponse.json({ ok: true, result: data });
  } catch (err) {
    console.error("[POST /api/rooms/[code]/predictions]", err);
    return NextResponse.json(
      { error: "秘密投票の送信に失敗しました。" },
      { status: 500 }
    );
  }
}
