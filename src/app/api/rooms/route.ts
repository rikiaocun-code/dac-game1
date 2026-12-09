import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { hashPassword } from "@/lib/auth/password";
import {
  createAdminSessionToken,
  getAdminCookieName,
  getAdminCookieOptions,
} from "@/lib/auth/session";
import {
  DEFAULT_ROOM_SETTINGS,
  generateRoomCode,
  roomSettingsSchema,
} from "@/lib/game/defaults";

const createRoomBodySchema = z.object({
  adminPassword: z
    .string()
    .trim()
    .min(4, "管理者パスワード／PINは4文字以上で設定してください")
    .max(64, "管理者パスワードは64文字以内で設定してください"),
  settings: roomSettingsSchema.optional(),
});

export async function POST(request: Request) {
  try {
    const rawBody = await request.json().catch(() => null);
    const parsed = createRoomBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "入力内容を確認してください" },
        { status: 400 }
      );
    }

    const { adminPassword, settings } = parsed.data;
    const roomSettings = settings ?? DEFAULT_ROOM_SETTINGS;
    const passwordHash = hashPassword(adminPassword);
    const supabase = getSupabaseAdmin();

    // 4桁ルームコードの衝突を回避しながら作成
    let createdRoom: { id: string; code: string } | null = null;
    for (let attempt = 0; attempt < 10; attempt++) {
      const code = generateRoomCode();
      const { data, error } = await supabase
        .from("rooms")
        .insert({
          code,
          status: "LOBBY",
          current_round: 0,
          settings: roomSettings,
        })
        .select("id, code")
        .single();

      if (!error && data) {
        createdRoom = { id: data.id as string, code: data.code as string };
        break;
      }

      // 23505 = unique_violation (code collision)
      if (error && error.code !== "23505") {
        throw error;
      }
    }

    if (!createdRoom) {
      return NextResponse.json(
        { error: "ルームコードの発行に失敗しました。再度お試しください。" },
        { status: 500 }
      );
    }

    const { error: secretError } = await supabase.from("room_secrets").insert({
      room_id: createdRoom.id,
      admin_password_hash: passwordHash,
    });

    if (secretError) {
      // secrets 保存失敗時は孤立した room を削除
      await supabase.from("rooms").delete().eq("id", createdRoom.id);
      throw secretError;
    }

    const adminToken = createAdminSessionToken(createdRoom.id, createdRoom.code);
    const response = NextResponse.json(
      {
        roomId: createdRoom.id,
        code: createdRoom.code,
      },
      { status: 201 }
    );

    response.cookies.set(
      getAdminCookieName(createdRoom.code),
      adminToken,
      getAdminCookieOptions()
    );

    return response;
  } catch (err) {
    console.error("[POST /api/rooms]", err);
    return NextResponse.json(
      { error: "ルームの作成に失敗しました。環境変数とDB接続を確認してください。" },
      { status: 500 }
    );
  }
}
