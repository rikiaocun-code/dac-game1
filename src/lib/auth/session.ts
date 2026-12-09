import crypto from "crypto";
import { cookies } from "next/headers";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

const ADMIN_COOKIE_PREFIX = "dac_admin_";
const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 24; // 24時間

function getSigningSecret(): string {
  const secret =
    process.env.ADMIN_SESSION_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error("ADMIN_SESSION_SECRET または SUPABASE_SERVICE_ROLE_KEY が未設定です。");
  }
  return crypto
    .createHash("sha256")
    .update(`dac-game-admin-cookie-v1:${secret}`)
    .digest("hex");
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function getAdminCookieName(roomCode: string): string {
  return `${ADMIN_COOKIE_PREFIX}${roomCode.toUpperCase()}`;
}

export function createAdminSessionToken(roomId: string, roomCode: string): string {
  const exp = Math.floor(Date.now() / 1000) + ADMIN_SESSION_TTL_SECONDS;
  const payload = JSON.stringify({
    roomId,
    roomCode: roomCode.toUpperCase(),
    exp,
  });
  const payloadB64 = Buffer.from(payload, "utf8").toString("base64url");
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifyAdminSessionToken(
  token: string | undefined,
  expectedRoomId: string,
  expectedRoomCode: string
): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return false;

  const expectedSig = signPayload(payloadB64);
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as { roomId?: string; roomCode?: string; exp?: number };
    const nowSec = Math.floor(Date.now() / 1000);
    return (
      parsed.roomId === expectedRoomId &&
      parsed.roomCode === expectedRoomCode.toUpperCase() &&
      typeof parsed.exp === "number" &&
      parsed.exp > nowSec
    );
  } catch {
    return false;
  }
}

export async function isAdminAuthenticated(
  roomId: string,
  roomCode: string
): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(getAdminCookieName(roomCode))?.value;
  return verifyAdminSessionToken(token, roomId, roomCode);
}

export function getAdminCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  };
}

export interface VerifiedPlayer {
  playerId: string;
  roomId: string;
  name: string;
  isActive: boolean;
}

/**
 * x-player-token ヘッダーからプレイヤーセッションを検証する。
 */
export async function verifyPlayerToken(
  roomId: string,
  sessionToken: string | null | undefined
): Promise<VerifiedPlayer | null> {
  if (!sessionToken) return null;
  const trimmed = sessionToken.trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed)) {
    return null;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("player_sessions")
    .select("player_id, room_id, players!inner(id, name, is_active)")
    .eq("room_id", roomId)
    .eq("session_token", trimmed)
    .maybeSingle();

  if (error || !data) return null;

  const playerRecord = Array.isArray(data.players) ? data.players[0] : data.players;
  if (!playerRecord) return null;

  return {
    playerId: data.player_id as string,
    roomId: data.room_id as string,
    name: playerRecord.name as string,
    isActive: Boolean(playerRecord.is_active),
  };
}
