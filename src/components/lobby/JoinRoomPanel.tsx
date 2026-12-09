"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, RefreshCw, ShieldCheck, UserPlus, Users } from "lucide-react";
import { savePlayerSession, loadPlayerSession } from "@/lib/auth/storage";
import { phaseLabel } from "@/lib/game/format";
import type { RoomStatus } from "@/lib/game/types";
import {
  Button,
  Card,
  ErrorBanner,
  Modal,
  SectionHeading,
  TextInput,
} from "@/components/ui/Primitives";

interface LookupResult {
  room: {
    id: string;
    code: string;
    status: RoomStatus;
    currentRound: number;
  };
  players: Array<{
    playerId: string;
    name: string;
    isActive: boolean;
  }>;
}

interface JoinRoomPanelProps {
  initialCode?: string;
  lockCode?: boolean;
  onJoined?: (session: {
    playerId: string;
    sessionToken: string;
    playerName: string;
    roomCode: string;
  }) => void;
}

export function JoinRoomPanel({
  initialCode = "",
  lockCode = false,
  onJoined,
}: JoinRoomPanelProps) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [takeoverTarget, setTakeoverTarget] = useState<{
    playerId: string;
    name: string;
  } | null>(null);

  const performLookup = async (targetCode: string) => {
    const clean = targetCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(clean)) {
      setError("4桁の英数字ルームコードを入力してください。");
      return;
    }

    setLookingUp(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${clean}/join`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setLookup(null);
        throw new Error(data.error || "ルームが見つかりません。");
      }
      setLookup(data as LookupResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "通信エラーが発生しました");
    } finally {
      setLookingUp(false);
    }
  };

  useEffect(() => {
    if (initialCode && /^[A-Za-z0-9]{4}$/.test(initialCode)) {
      const upper = initialCode.toUpperCase();
      setCode(upper);
      void performLookup(upper);
    }
  }, [initialCode]);

  const finishJoin = (payload: {
    roomCode: string;
    playerId: string;
    playerName: string;
    sessionToken: string;
  }) => {
    savePlayerSession(payload);
    if (onJoined) {
      onJoined(payload);
    } else {
      router.push(`/r/${payload.roomCode}`);
    }
  };

  const handleNewJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lookup) return;
    if (!playerName.trim()) {
      setError("プレイヤー名を入力してください。");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${lookup.room.code}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "new", name: playerName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "入室に失敗しました。");
      }
      finishJoin(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "入室に失敗しました。");
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmTakeover = async () => {
    if (!lookup || !takeoverTarget) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${lookup.room.code}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "takeover",
          playerId: takeoverTarget.playerId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "復帰に失敗しました。");
      }
      setTakeoverTarget(null);
      finishJoin(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "復帰に失敗しました。");
    } finally {
      setSubmitting(false);
    }
  };

  const existingLocal =
    lookup && typeof window !== "undefined"
      ? loadPlayerSession(lookup.room.code)
      : null;

  return (
    <div className="space-y-4">
      {!lockCode && (
        <Card accent>
          <SectionHeading
            title="ルームコード入力"
            subtitle="ホストから共有された4桁コードを入力"
          />
          <form
            className="mt-4 flex items-end gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              void performLookup(code);
            }}
          >
            <div className="flex-1">
              <TextInput
                id="room-code-input"
                label="ルームコード（4桁）"
                value={code}
                maxLength={4}
                placeholder="例: A7K2"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => {
                  const val = e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                    .slice(0, 4);
                  setCode(val);
                  if (lookup && val !== lookup.room.code) {
                    setLookup(null);
                  }
                }}
                className="text-center font-mono text-lg tracking-[0.28em] uppercase"
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              disabled={lookingUp || code.length !== 4}
              className="shrink-0"
            >
              {lookingUp ? "確認中" : "ルーム確認"}
            </Button>
          </form>
        </Card>
      )}

      <ErrorBanner message={error} />

      {lookup && (
        <Card>
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <div className="text-xs text-[#9AAFA4]">接続先ルーム</div>
              <div className="mt-0.5 flex items-baseline gap-2.5">
                <span className="font-mono text-xl font-semibold tracking-[0.2em] text-[#C5A059] tabular-nums">
                  {lookup.room.code}
                </span>
                <span className="text-xs text-[#9AAFA4]">
                  {phaseLabel(lookup.room.status)}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void performLookup(lookup.room.code)}
              className="inline-flex items-center gap-1 rounded-[6px] border border-white/10 px-2.5 py-1.5 text-xs text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              更新
            </button>
          </div>

          {existingLocal && !onJoined && (
            <div className="mt-4 rounded-[6px] border border-[rgba(197,160,89,0.35)] bg-[#C5A059]/10 p-3">
              <div className="text-xs text-[#9AAFA4]">前回のセッションを検出</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-[#EFECE6]">
                  {existingLocal.playerName}
                </span>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => router.push(`/r/${lookup.room.code}`)}
                >
                  自動復帰
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Button>
              </div>
            </div>
          )}

          {/* 新規参加フォーム（LOBBYのみ） */}
          {lookup.room.status === "LOBBY" ? (
            <form onSubmit={handleNewJoin} className="mt-4 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#EFECE6]">
                <UserPlus className="h-4 w-4 text-[#C5A059]" strokeWidth={1.5} />
                新規プレイヤーとして参加
              </div>
              <TextInput
                id="player-name-input"
                placeholder="表示名（例: タカハシ）"
                maxLength={20}
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
              />
              <Button
                type="submit"
                variant="primary"
                fullWidth
                disabled={submitting || !playerName.trim()}
              >
                {submitting ? "入室中..." : "この名前でルームへ入室"}
              </Button>
            </form>
          ) : (
            <div className="mt-4 rounded-[6px] border border-white/10 bg-[#0D241B] p-3 text-xs text-[#9AAFA4]">
              ゲーム進行中のため新規入室はできません。下の既存プレイヤー一覧からご自身の名前を選択して復帰してください。
            </div>
          )}

          {/* 別端末・キャッシュ消去からの復帰リスト */}
          {lookup.players.length > 0 && (
            <div className="mt-5 border-t border-white/10 pt-4">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#B0C0B8]">
                <Users className="h-4 w-4 text-[#C5A059]" strokeWidth={1.5} />
                既存プレイヤーとして復帰（別端末・再読み込み時）
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-[#C25140]">
                ※他人の名前を選ぶと、本人の端末が強制ログアウトされます
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {lookup.players.map((p) => (
                  <button
                    key={p.playerId}
                    type="button"
                    onClick={() =>
                      setTakeoverTarget({ playerId: p.playerId, name: p.name })
                    }
                    className="flex items-center justify-between rounded-[6px] border border-white/10 bg-[#0D241B] px-3 py-2.5 text-left text-sm text-[#EFECE6] hover:border-[rgba(197,160,89,0.45)] cursor-pointer"
                  >
                    <span className="truncate">{p.name}</span>
                    {!p.isActive && (
                      <span className="ml-1 shrink-0 text-[10px] text-[#B84A39]">
                        離脱中
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ホスト管理画面への導線 */}
          <div className="mt-5 border-t border-white/10 pt-3.5 text-center">
            <button
              type="button"
              onClick={() => router.push(`/r/${lookup.room.code}/admin`)}
              className="inline-flex items-center gap-1.5 text-xs text-[#9AAFA4] hover:text-[#C5A059] cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
              ホスト管理画面へログイン
            </button>
          </div>
        </Card>
      )}

      {/* 誤操作防止の復帰確認モーダル */}
      <Modal
        open={Boolean(takeoverTarget)}
        onClose={() => !submitting && setTakeoverTarget(null)}
        title="プレイヤー復帰の確認"
      >
        <p className="text-sm leading-relaxed text-[#F2EFE9]">
          <span className="font-semibold text-[#C5A059]">
            {takeoverTarget?.name}
          </span>{" "}
          としてこの端末から再接続します。
        </p>
        <div className="mt-3 rounded-[6px] border border-[#C25140]/60 bg-[#C25140]/12 px-3 py-2 text-xs font-medium leading-relaxed text-[#C25140]">
          ※他人の名前を選ぶと、本人の端末が強制ログアウトされます。ご自身の名前であることを必ずご確認ください。
        </div>
        <div className="mt-5 flex gap-2.5">
          <Button
            variant="ghost"
            fullWidth
            disabled={submitting}
            onClick={() => setTakeoverTarget(null)}
          >
            キャンセル
          </Button>
          <Button
            variant="primary"
            fullWidth
            disabled={submitting}
            onClick={handleConfirmTakeover}
          >
            {submitting ? "復帰中..." : "このプレイヤーで復帰"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
