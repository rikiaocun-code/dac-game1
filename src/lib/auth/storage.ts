export interface StoredPlayerSession {
  playerId: string;
  sessionToken: string;
  playerName: string;
  roomCode: string;
}

const KEY_PREFIX = "dac_player_session_";

export function savePlayerSession(session: StoredPlayerSession): void {
  if (typeof window === "undefined") return;
  try {
    const key = `${KEY_PREFIX}${session.roomCode.toUpperCase()}`;
    window.localStorage.setItem(key, JSON.stringify(session));
  } catch {
    // Safari プライベートブラウズ等で失敗してもアプリをクラッシュさせない
  }
}

export function loadPlayerSession(roomCode: string): StoredPlayerSession | null {
  if (typeof window === "undefined") return null;
  try {
    const key = `${KEY_PREFIX}${roomCode.toUpperCase()}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPlayerSession>;
    if (!parsed.playerId || !parsed.sessionToken || !parsed.playerName) {
      return null;
    }
    return {
      playerId: parsed.playerId,
      sessionToken: parsed.sessionToken,
      playerName: parsed.playerName,
      roomCode: roomCode.toUpperCase(),
    };
  } catch {
    return null;
  }
}

export function clearPlayerSession(roomCode: string): void {
  if (typeof window === "undefined") return;
  try {
    const key = `${KEY_PREFIX}${roomCode.toUpperCase()}`;
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}
