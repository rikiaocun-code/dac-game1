import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { verifyPassword } from "@/lib/auth/password";
import {
  createAdminSessionToken,
  getAdminCookieName,
  getAdminCookieOptions,
  isAdminAuthenticated,
} from "@/lib/auth/session";
import { findRoomByCode } from "@/lib/game/room-loader";

const authSchema = z.object({
  password: z.string().trim().min(1, "パスワード／PINを入力してください"),
});

export async function GET(
  _request: Request,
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

    const authenticated = await isAdminAuthenticated(room.id, room.code);
    return NextResponse.json({ authenticated });
  } catch (err) {
    console.error("[GET /api/rooms/[code]/admin/auth]", err);
    return NextResponse.json(
      { error: "認証状態の確認に失敗しました。" },
      { status: 500 }
    );
  }
}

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
    const parsed = authSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "入力内容を確認してください" },
        { status: 400 }
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: secret, error } = await supabase
      .from("room_secrets")
      .select("admin_password_hash")
      .eq("room_id", room.id)
      .maybeSingle();

    if (error || !secret) {
      return NextResponse.json(
        { error: "管理者情報の検証に失敗しました。" },
        { status: 500 }
      );
    }

    const ok = verifyPassword(
      parsed.data.password,
      secret.admin_password_hash as string
    );
    if (!ok) {
      return NextResponse.json(
        { error: "管理者パスワード／PINが正しくありません。" },
        { status: 401 }
      );
    }

    const token = createAdminSessionToken(room.id, room.code);
    const response = NextResponse.json({ authenticated: true });
    response.cookies.set(
      getAdminCookieName(room.code),
      token,
      getAdminCookieOptions()
    );

    return response;
  } catch (err) {
    console.error("[POST /api/rooms/[code]/admin/auth]", err);
    return NextResponse.json(
      { error: "管理者認証に失敗しました。" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(getAdminCookieName(code.toUpperCase()), "", {
    ...getAdminCookieOptions(),
    maxAge: 0,
  });
  return response;
}
