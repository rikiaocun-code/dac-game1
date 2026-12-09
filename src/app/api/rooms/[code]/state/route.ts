import { NextResponse } from "next/server";
import { isAdminAuthenticated, verifyPlayerToken } from "@/lib/auth/session";
import { buildRoomStatePayload, findRoomByCode } from "@/lib/game/room-loader";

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

    const payload = await buildRoomStatePayload(
      room,
      player?.playerId ?? null,
      player?.name ?? null,
      isAdmin
    );

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[GET /api/rooms/[code]/state]", err);
    return NextResponse.json(
      { error: "ルーム状態の取得に失敗しました。" },
      { status: 500 }
    );
  }
}
