import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/auth/session";
import { findRoomByCode } from "@/lib/game/room-loader";

const toggleActiveSchema = z.object({
  playerId: z.string().uuid(),
  isActive: z.boolean(),
});

const deletePlayerSchema = z.object({
  playerId: z.string().uuid(),
});

const seedDummySchema = z.object({
  count: z.number().int().min(1).max(30).default(14),
});

/**
 * 開発検証用：ダミープレイヤーの一括追加（NEXT_PUBLIC_ENABLE_DEV_TOOLS=true かつ LOBBY のみ）
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    if (process.env.NEXT_PUBLIC_ENABLE_DEV_TOOLS !== "true") {
      return NextResponse.json(
        { error: "開発用ツールは無効化されています。" },
        { status: 403 }
      );
    }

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

    if (room.status !== "LOBBY") {
      return NextResponse.json(
        { error: "ダミー参加者の追加は待機中（LOBBY）のみ可能です。" },
        { status: 409 }
      );
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = seedDummySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "追加人数は1〜30人の範囲で指定してください。" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: existingPlayers, error: fetchErr } = await supabase
      .from("players")
      .select("name")
      .eq("room_id", room.id);

    if (fetchErr) throw fetchErr;

    const existingNames = new Set(
      (existingPlayers ?? []).map((p) => p.name as string)
    );

    const namesToInsert: string[] = [];
    let seq = 1;
    while (namesToInsert.length < parsed.data.count && seq <= 200) {
      const candidate = `テスト${String(seq).padStart(2, "0")}`;
      if (!existingNames.has(candidate)) {
        namesToInsert.push(candidate);
        existingNames.add(candidate);
      }
      seq++;
    }

    if (namesToInsert.length === 0) {
      return NextResponse.json(
        { error: "追加可能なダミー名の上限に達しています。" },
        { status: 400 }
      );
    }

    const { data: insertedPlayers, error: insertErr } = await supabase
      .from("players")
      .insert(
        namesToInsert.map((name) => ({
          room_id: room.id,
          name,
          is_active: true,
        }))
      )
      .select("id, name");

    if (insertErr) throw insertErr;

    const sessions = (insertedPlayers ?? []).map((p) => ({
      player_id: p.id as string,
      room_id: room.id,
      session_token: crypto.randomUUID(),
    }));

    if (sessions.length > 0) {
      const { error: sessErr } = await supabase
        .from("player_sessions")
        .insert(sessions);
      if (sessErr) throw sessErr;
    }

    return NextResponse.json(
      { ok: true, addedCount: sessions.length },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/rooms/[code]/admin/players]", err);
    return NextResponse.json(
      { error: "ダミープレイヤーの追加に失敗しました。" },
      { status: 500 }
    );
  }
}

/**
 * プレイヤーのアクティブ／非アクティブ切替（途中離脱対応）
 */
export async function PATCH(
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
    const parsed = toggleActiveSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "入力内容が不正です。" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("players")
      .update({ is_active: parsed.data.isActive })
      .eq("id", parsed.data.playerId)
      .eq("room_id", room.id);

    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[PATCH /api/rooms/[code]/admin/players]", err);
    return NextResponse.json(
      { error: "プレイヤー状態の更新に失敗しました。" },
      { status: 500 }
    );
  }
}

/**
 * プレイヤー物理削除（LOBBY 待機中のみ厳格許可）
 */
export async function DELETE(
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

    // 要件修正 #2: LOBBY 以外でのプレイヤー物理削除を禁止
    if (room.status !== "LOBBY") {
      return NextResponse.json(
        {
          error:
            "ゲーム開始後はプレイヤーを削除できません。途中離脱時は「非アクティブ化」を使用してください。",
        },
        { status: 409 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = deletePlayerSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "削除対象のプレイヤーIDが不正です。" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("players")
      .delete()
      .eq("id", parsed.data.playerId)
      .eq("room_id", room.id);

    if (error) throw error;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[DELETE /api/rooms/[code]/admin/players]", err);
    return NextResponse.json(
      { error: "プレイヤーの削除に失敗しました。" },
      { status: 500 }
    );
  }
}
