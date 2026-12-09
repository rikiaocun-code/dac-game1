import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { findRoomByCode } from "@/lib/game/room-loader";

const joinBodySchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("new"),
    name: z
      .string()
      .trim()
      .min(1, "プレイヤー名を入力してください")
      .max(20, "プレイヤー名は20文字以内で入力してください"),
  }),
  z.object({
    mode: z.literal("takeover"),
    playerId: z.string().uuid("不正なプレイヤーIDです"),
  }),
]);

/**
 * 既存プレイヤー一覧（別端末復帰・キャッシュ消去時の選択用）を取得
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const room = await findRoomByCode(code);
    if (!room) {
      return NextResponse.json(
        { error: "指定されたルームコードは見つかりません。" },
        { status: 404 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: players, error } = await supabase
      .from("players")
      .select("id, name, is_active, created_at")
      .eq("room_id", room.id)
      .order("created_at", { ascending: true });

    if (error) throw error;

    return NextResponse.json({
      room: {
        id: room.id,
        code: room.code,
        status: room.status,
        currentRound: room.currentRound,
      },
      players: (players ?? []).map((p) => ({
        playerId: p.id as string,
        name: p.name as string,
        isActive: Boolean(p.is_active),
      })),
    });
  } catch (err) {
    console.error("[GET /api/rooms/[code]/join]", err);
    return NextResponse.json(
      { error: "ルーム情報の確認に失敗しました。" },
      { status: 500 }
    );
  }
}

/**
 * 新規入室（LOBBYのみ）または既存プレイヤー復帰（トークン再発行）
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

    const rawBody = await request.json().catch(() => null);
    const parsed = joinBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "入力内容を確認してください" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();

    if (parsed.data.mode === "new") {
      if (room.status !== "LOBBY") {
        return NextResponse.json(
          {
            error:
              "ゲーム開始後は新規入室できません。既存プレイヤー一覧から復帰してください。",
          },
          { status: 409 }
        );
      }

      const name = parsed.data.name;
      const { data: player, error: playerErr } = await supabase
        .from("players")
        .insert({
          room_id: room.id,
          name,
          is_active: true,
        })
        .select("id, name")
        .single();

      if (playerErr) {
        if (playerErr.code === "23505") {
          return NextResponse.json(
            {
              error:
                "同じ名前のプレイヤーが既に参加しています。別の名前を入力するか、既存プレイヤーから復帰してください。",
            },
            { status: 409 }
          );
        }
        throw playerErr;
      }

      const sessionToken = crypto.randomUUID();
      const { error: sessionErr } = await supabase
        .from("player_sessions")
        .insert({
          player_id: player.id,
          room_id: room.id,
          session_token: sessionToken,
        });

      if (sessionErr) {
        await supabase.from("players").delete().eq("id", player.id);
        throw sessionErr;
      }

      return NextResponse.json(
        {
          roomCode: room.code,
          playerId: player.id as string,
          playerName: player.name as string,
          sessionToken,
        },
        { status: 201 }
      );
    }

    // mode === "takeover": 既存プレイヤー復帰（トークンを安全にローテーション）
    const { data: targetPlayer, error: findErr } = await supabase
      .from("players")
      .select("id, name, room_id")
      .eq("id", parsed.data.playerId)
      .eq("room_id", room.id)
      .maybeSingle();

    if (findErr || !targetPlayer) {
      return NextResponse.json(
        { error: "対象のプレイヤーが見つかりません。" },
        { status: 404 }
      );
    }

    const newSessionToken = crypto.randomUUID();
    const { error: upsertErr } = await supabase
      .from("player_sessions")
      .upsert(
        {
          player_id: targetPlayer.id,
          room_id: room.id,
          session_token: newSessionToken,
        },
        { onConflict: "player_id" }
      );

    if (upsertErr) throw upsertErr;

    return NextResponse.json({
      roomCode: room.code,
      playerId: targetPlayer.id as string,
      playerName: targetPlayer.name as string,
      sessionToken: newSessionToken,
    });
  } catch (err) {
    console.error("[POST /api/rooms/[code]/join]", err);
    return NextResponse.json(
      { error: "入室処理に失敗しました。" },
      { status: 500 }
    );
  }
}
