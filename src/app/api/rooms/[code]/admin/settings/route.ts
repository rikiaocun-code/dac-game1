import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAdminAuthenticated } from "@/lib/auth/session";
import { roomSettingsSchema } from "@/lib/game/defaults";
import { findRoomByCode } from "@/lib/game/room-loader";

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

    const isAdmin = await isAdminAuthenticated(room.id, room.code);
    if (!isAdmin) {
      return NextResponse.json(
        { error: "管理者認証が必要です。" },
        { status: 401 }
      );
    }

    if (room.status !== "LOBBY" && room.status !== "SETTLEMENT") {
      return NextResponse.json(
        {
          error:
            "ルール設定の変更は参加待機中（LOBBY）またはラウンド間（SETTLEMENT）のみ可能です。",
        },
        { status: 409 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = roomSettingsSchema.safeParse(rawBody?.settings ?? rawBody);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: issue
            ? `${issue.path.join(".")}: ${issue.message}`
            : "設定内容を確認してください",
        },
        { status: 400 }
      );
    }

    const nextSettings = parsed.data;
    if (
      room.status === "SETTLEMENT" &&
      nextSettings.totalRounds < room.currentRound
    ) {
      return NextResponse.json(
        {
          error: `総ラウンド数は現在のラウンド数（${room.currentRound}）以上に設定してください。`,
        },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("rooms")
      .update({ settings: nextSettings })
      .eq("id", room.id);

    if (error) throw error;

    return NextResponse.json({ settings: nextSettings });
  } catch (err) {
    console.error("[PATCH /api/rooms/[code]/admin/settings]", err);
    return NextResponse.json(
      { error: "設定の保存に失敗しました。" },
      { status: 500 }
    );
  }
}
