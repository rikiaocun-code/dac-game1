"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  UserX,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useRoomRealtime } from "@/lib/hooks/useRoomRealtime";
import { daifugoTableLabel, phaseLabel } from "@/lib/game/format";
import type { RoomSettings } from "@/lib/game/types";
import { RoomSettingsEditor } from "@/components/admin/RoomSettingsEditor";
import { AdminAuctionPanel } from "@/components/admin/AdminAuctionPanel";
import { AdminDaifugoPanel } from "@/components/admin/AdminDaifugoPanel";
import { AdminGmBankPanel } from "@/components/admin/AdminGmBankPanel";
import {
  Button,
  Card,
  CurrencyAmount,
  ErrorBanner,
  Modal,
  SectionHeading,
  TextInput,
} from "@/components/ui/Primitives";

export function AdminClient({ roomCode }: { roomCode: string }) {
  const router = useRouter();
  const normalizedCode = roomCode.toUpperCase();

  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [draftSettings, setDraftSettings] = useState<RoomSettings | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    playerId: string;
    name: string;
  } | null>(null);

  const checkAuth = useCallback(async () => {
    try {
      const res = await fetch(`/api/rooms/${normalizedCode}/admin/auth`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setAuthError(data?.error || "ルームが見つかりません。");
        setAuthenticated(false);
        return;
      }
      const data = (await res.json()) as { authenticated: boolean };
      setAuthenticated(Boolean(data.authenticated));
    } catch {
      setAuthError("認証状態の確認に失敗しました。");
    } finally {
      setAuthChecked(true);
    }
  }, [normalizedCode]);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const { state, loading, error, connected, refetch } = useRoomRealtime({
    roomCode: normalizedCode,
    sessionToken: null,
    enabled: authChecked && authenticated,
  });

  // サーバー設定とドラフト設定の同期（編集中は上書きしない）
  useEffect(() => {
    if (state && !settingsDirty) {
      setDraftSettings(state.room.settings);
    }
  }, [state, settingsDirty]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setAuthError(null);
    try {
      const res = await fetch(`/api/rooms/${normalizedCode}/admin/auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "認証に失敗しました。");
      }
      setPassword("");
      setAuthenticated(true);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "認証に失敗しました。");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch(`/api/rooms/${normalizedCode}/admin/auth`, {
      method: "DELETE",
    });
    setAuthenticated(false);
  };

  const handleSaveSettings = async () => {
    if (!draftSettings) return;
    setSavingSettings(true);
    setSettingsError(null);
    setSettingsMessage(null);
    try {
      const res = await fetch(`/api/rooms/${normalizedCode}/admin/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: draftSettings }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "設定の保存に失敗しました。");
      }
      setSettingsDirty(false);
      setSettingsMessage("ルール設定を保存しました。全プレイヤー端末へ同期されます。");
      await refetch();
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : "設定の保存に失敗しました。"
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const runPhaseAction = async (
    action:
      | "START_GAME"
      | "TO_PREDICTION"
      | "TO_DAIFUGO"
      | "SETTLE_ROUND"
      | "NEXT_ROUND"
      | "FINISH_GAME"
  ) => {
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/rooms/${normalizedCode}/admin/phase`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "フェーズ遷移に失敗しました。");
      }
      await refetch();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "フェーズ遷移に失敗しました。"
      );
    } finally {
      setActionBusy(false);
    }
  };

  const runForceAction = async (
    payload:
      | { action: "LOCK_PREDICTION" }
      | { action: "UNLOCK_PREDICTION" }
      | { action: "FORCE_REVEAL_SLOT"; slotId: string }
  ) => {
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch(
        `/api/rooms/${normalizedCode}/admin/force-action`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "操作に失敗しました。");
      }
      await refetch();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "操作に失敗しました。"
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleTogglePlayerActive = async (
    playerId: string,
    nextActive: boolean
  ) => {
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/rooms/${normalizedCode}/admin/players`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, isActive: nextActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "プレイヤー状態の更新に失敗しました。");
      }
      await refetch();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "プレイヤー状態の更新に失敗しました。"
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleSeedDummyPlayers = async (count: number) => {
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/rooms/${normalizedCode}/admin/players`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "ダミー参加者の追加に失敗しました。");
      }
      await refetch();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : "ダミー参加者の追加に失敗しました。"
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeletePlayer = async () => {
    if (!deleteTarget) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/rooms/${normalizedCode}/admin/players`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: deleteTarget.playerId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "プレイヤー削除に失敗しました。");
      }
      setDeleteTarget(null);
      await refetch();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "プレイヤー削除に失敗しました。"
      );
    } finally {
      setActionBusy(false);
    }
  };

  if (!authChecked) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center px-4">
        <p className="text-xs text-[#9AAFA4]">認証状態を確認しています...</p>
      </main>
    );
  }

  // 未認証時はPIN入力ゲートを表示
  if (!authenticated) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
        <Card accent>
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-[6px] border border-[rgba(197,160,89,0.35)] bg-[#0D241B] text-[#C5A059]">
              <KeyRound className="h-4 w-4" strokeWidth={1.5} />
            </div>
            <div>
              <h1 className="font-display text-lg font-semibold text-[#EFECE6]">
                ホスト管理画面ログイン
              </h1>
              <p className="text-xs text-[#9AAFA4]">
                ルームコード:{" "}
                <span className="font-mono tracking-[0.2em] text-[#C5A059]">
                  {normalizedCode}
                </span>
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <TextInput
              id="admin-pin"
              type="password"
              label="管理者パスワード／PIN"
              placeholder="ルーム作成時に設定したパスワード"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
            />

            <ErrorBanner message={authError} />

            <Button
              type="submit"
              variant="primary"
              fullWidth
              disabled={loggingIn || !password}
            >
              {loggingIn ? "検証中..." : "管理画面へ入る"}
            </Button>

            <div className="flex justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => router.push(`/r/${normalizedCode}`)}
                className="text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
              >
                プレイヤー画面へ戻る
              </button>
              <button
                type="button"
                onClick={() => router.push("/")}
                className="text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
              >
                トップへ
              </button>
            </div>
          </form>
        </Card>
      </main>
    );
  }

  if (loading && !state) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-4xl items-center justify-center px-4">
        <p className="text-xs text-[#9AAFA4]">管理データを読み込み中...</p>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4">
        <ErrorBanner message={error || "ルーム状態の取得に失敗しました。"} />
        <Button variant="primary" onClick={() => void refetch()}>
          再試行
        </Button>
      </main>
    );
  }

  const inviteUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/r/${state.room.code}`
      : `/r/${state.room.code}`;

  const canEditSettings =
    state.room.status === "LOBBY" || state.room.status === "SETTLEMENT";

  const activePlayers = state.players.filter((p) => p.isActive);
  const openSlotsCount = state.slots.filter(
    (s) => s.roundNumber === state.room.currentRound && s.status !== "LOCKED"
  ).length;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="min-h-dvh pb-28"
      style={{
        paddingBottom: "calc(7rem + env(safe-area-inset-bottom, 0px))",
      }}
    >
      {/* 管理画面ヘッダー */}
      <header className="sticky top-0 z-30 border-b border-[rgba(197,160,89,0.22)] bg-[#0D241B]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <ShieldCheck
              className="h-5 w-5 text-[#C5A059]"
              strokeWidth={1.5}
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-semibold text-[#EFECE6]">
                  ホスト管理卓
                </span>
                <span className="font-mono text-sm font-semibold tracking-[0.22em] text-[#C5A059] tabular-nums">
                  {state.room.code}
                </span>
                <span className={connected ? "text-[#9AAFA4]" : "text-[#B84A39]"}>
                  {connected ? (
                    <Wifi className="h-3.5 w-3.5" strokeWidth={1.5} />
                  ) : (
                    <WifiOff className="h-3.5 w-3.5" strokeWidth={1.5} />
                  )}
                </span>
              </div>
              <div className="text-xs text-[#9AAFA4]">
                {state.room.currentRound > 0
                  ? `Round ${state.room.currentRound} / ${state.room.settings.totalRounds} · `
                  : ""}
                {phaseLabel(state.room.status)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void refetch()}
              title="最新状態を取得"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => router.push(`/r/${state.room.code}`)}
            >
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
              プレイヤー画面
            </Button>
            <Button size="sm" variant="ghost" onClick={handleLogout}>
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
              ログアウト
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-5 px-4 pt-5 lg:grid-cols-12">
        {/* 左カラム: 進行管理・招待・参加者管理 */}
        <div className="space-y-5 lg:col-span-5">
          {/* フェーズ進行コントロール */}
          <Card accent>
            <SectionHeading
              title="フェーズ進行管理"
              subtitle={`現在: ${phaseLabel(state.room.status)}`}
            />

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2.5 rounded-[6px] border border-white/10 bg-[#0D241B] p-3 text-xs">
                <div>
                  <span className="text-[#9AAFA4]">アクティブ参加者</span>
                  <div className="mt-0.5 text-base font-semibold tabular-nums text-[#EFECE6]">
                    {activePlayers.length} 名
                  </div>
                </div>
                <div>
                  <span className="text-[#9AAFA4]">現在ラウンド</span>
                  <div className="mt-0.5 text-base font-semibold tabular-nums text-[#C5A059]">
                    {state.room.currentRound} / {state.room.settings.totalRounds}
                  </div>
                </div>
              </div>

              <ErrorBanner message={actionError} />

              {state.room.status === "LOBBY" && (
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={
                    actionBusy || activePlayers.length < 2 || settingsDirty
                  }
                  onClick={() => void runPhaseAction("START_GAME")}
                >
                  <Play className="h-4 w-4" strokeWidth={1.5} />
                  ゲーム開始（R1 オークションへ）
                </Button>
              )}

              {state.room.status === "LOBBY" && settingsDirty && (
                <p className="text-[11px] text-[#C5A059]">
                  ※ 未保存のルール変更があります。設定を保存してから開始してください。
                </p>
              )}

              {state.room.status === "AUCTION" && (
                <div className="space-y-2">
                  {openSlotsCount > 0 && (
                    <p className="text-xs text-[#9AAFA4]">
                      未確定スロット残り{" "}
                      <span className="tabular-nums text-[#C5A059]">
                        {openSlotsCount}
                      </span>{" "}
                      枠（強制進行も可能）
                    </p>
                  )}
                  <Button
                    variant="primary"
                    fullWidth
                    disabled={actionBusy}
                    onClick={() => void runPhaseAction("TO_PREDICTION")}
                  >
                    1位予想フェーズへ進む
                    <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                  </Button>
                </div>
              )}

              {state.room.status === "PREDICTION" && (() => {
                const playerMap = new Map(
                  state.players.map((p) => [p.playerId, p])
                );
                const activeRoundMembers = state.assignments
                  .filter((a) => a.roundNumber === state.room.currentRound)
                  .map((a) => playerMap.get(a.playerId))
                  .filter((p): p is NonNullable<typeof p> =>
                    Boolean(p && p.isActive)
                  );
                const votedSet = new Set(state.predictionReceipts);
                const votedCount = activeRoundMembers.filter((p) =>
                  votedSet.has(p.playerId)
                ).length;
                const unvotedMembers = activeRoundMembers.filter(
                  (p) => !votedSet.has(p.playerId)
                );

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#B0C0B8]">秘密投票の進捗</span>
                      <span className="tabular-nums text-[#F2EFE9]">
                        {votedCount} / {activeRoundMembers.length} 名 投票済み
                      </span>
                    </div>

                    {unvotedMembers.length > 0 ? (
                      <div className="rounded-[6px] border border-[#C25140]/45 bg-[#C25140]/10 px-3 py-2 text-xs">
                        <div className="font-medium text-[#C25140]">
                          未投票（{unvotedMembers.length}名）
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {unvotedMembers.map((p) => (
                            <span
                              key={p.playerId}
                              className="rounded-[4px] border border-[#C25140]/45 bg-[#0A100E] px-2 py-0.5 text-[11px] text-[#F2EFE9]"
                            >
                              {p.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-[6px] border border-[rgba(197,160,89,0.45)] bg-[#C5A059]/12 px-3 py-2 text-xs text-[#C5A059]">
                        当ラウンドのアクティブ参加者全員が投票済みです
                      </div>
                    )}

                    {/* 誤タップ訂正用の投票ロック解除／手動ロック */}
                    <div className="flex gap-2">
                      {state.room.isPredictionLocked ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          fullWidth
                          disabled={actionBusy}
                          onClick={() =>
                            void runForceAction({ action: "UNLOCK_PREDICTION" })
                          }
                        >
                          <Unlock className="h-3.5 w-3.5" strokeWidth={1.5} />
                          投票ロック解除（誤タップ訂正）
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          fullWidth
                          disabled={actionBusy}
                          onClick={() =>
                            void runForceAction({ action: "LOCK_PREDICTION" })
                          }
                        >
                          <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                          投票を即時ロック
                        </Button>
                      )}
                    </div>

                    <Button
                      variant="primary"
                      fullWidth
                      disabled={actionBusy}
                      onClick={() => void runPhaseAction("TO_DAIFUGO")}
                    >
                      投票を締め切り大富豪へ（卓シャッフル）
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                  </div>
                );
              })()}

              {state.room.status === "DAIFUGO" && (() => {
                const roundAssigns = state.assignments.filter(
                  (a) => a.roundNumber === state.room.currentRound
                );
                const missingRanksCount = roundAssigns.filter(
                  (a) => a.daifugoRank === null
                ).length;
                const tableIndices = Array.from(
                  new Set(
                    roundAssigns
                      .map((a) => a.daifugoTableIndex)
                      .filter((v): v is number => v !== null)
                  )
                ).sort((a, b) => a - b);
                const unconfirmedTables = tableIndices.filter((tIdx) =>
                  roundAssigns.some(
                    (a) => a.daifugoTableIndex === tIdx && a.daifugoRank === null
                  )
                );

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#B0C0B8]">大富豪の着順入力</span>
                      <span className="tabular-nums text-[#C5A059]">
                        {missingRanksCount === 0
                          ? "全卓 入力完了"
                          : `未確定 ${unconfirmedTables.length} 卓（残り ${missingRanksCount} 名）`}
                      </span>
                    </div>

                    {unconfirmedTables.length > 0 && (
                      <div className="rounded-[6px] border border-[#C25140]/45 bg-[#C25140]/10 px-3 py-2 text-xs">
                        <span className="font-medium text-[#C25140]">
                          未確定:{" "}
                        </span>
                        <span className="text-[#F2EFE9]">
                          {unconfirmedTables
                            .map((t) => daifugoTableLabel(t))
                            .join(" / ")}
                        </span>
                      </div>
                    )}

                    <Button
                      variant="primary"
                      fullWidth
                      disabled={actionBusy || missingRanksCount > 0}
                      onClick={() => void runPhaseAction("SETTLE_ROUND")}
                    >
                      ラウンド精算を実行
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                  </div>
                );
              })()}

              {state.room.status === "SETTLEMENT" && (
                <div className="space-y-2">
                  {state.room.currentRound < state.room.settings.totalRounds ? (
                    <Button
                      variant="primary"
                      fullWidth
                      disabled={actionBusy || settingsDirty}
                      onClick={() => void runPhaseAction("NEXT_ROUND")}
                    >
                      Round {state.room.currentRound + 1} へ進む
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      fullWidth
                      disabled={actionBusy}
                      onClick={() => void runPhaseAction("FINISH_GAME")}
                    >
                      最終結果発表へ進む
                      <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    fullWidth
                    disabled={actionBusy}
                    onClick={() => void runPhaseAction("SETTLE_ROUND")}
                  >
                    このラウンドを再精算する
                  </Button>
                </div>
              )}
            </div>
          </Card>

          {/* 招待QRカード */}
          <Card>
            <SectionHeading
              title="参加者招待"
              subtitle="QRコードまたは4桁コードを共有"
            />
            <div className="mt-3 flex items-center gap-4">
              <div className="shrink-0 rounded-[6px] bg-[#EFECE6] p-2">
                <QRCodeSVG
                  value={inviteUrl}
                  size={88}
                  bgColor="#EFECE6"
                  fgColor="#0D241B"
                  level="M"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="font-mono text-2xl font-semibold tracking-[0.25em] text-[#C5A059] tabular-nums">
                  {state.room.code}
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  fullWidth
                  onClick={handleCopyInvite}
                >
                  {copied ? (
                    <>
                      <Check
                        className="h-3.5 w-3.5 text-[#C5A059]"
                        strokeWidth={1.5}
                      />
                      コピー済み
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      招待URLをコピー
                    </>
                  )}
                </Button>
              </div>
            </div>
          </Card>

          {/* プレイヤー管理パネル */}
          <Card>
            <SectionHeading
              title="プレイヤー管理"
              subtitle={
                state.room.status === "LOBBY"
                  ? "待機中は不要な参加者の削除が可能です"
                  : "進行中の途中離脱は「非アクティブ化」で対応します"
              }
              right={
                <span className="text-xs tabular-nums text-[#9AAFA4]">
                  全{state.players.length}名
                </span>
              }
            />

            {process.env.NEXT_PUBLIC_ENABLE_DEV_TOOLS === "true" &&
              state.room.status === "LOBBY" && (
                <div className="mt-3 rounded-[6px] border border-[rgba(197,160,89,0.28)] bg-[#0D241B] p-3">
                  <div className="text-[11px] font-medium text-[#C5A059]">
                    DEV TOOLS（検証用ダミー参加者）
                  </div>
                  <div className="mt-2 flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      fullWidth
                      disabled={actionBusy}
                      onClick={() => void handleSeedDummyPlayers(14)}
                    >
                      <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                      ダミー一括追加（+14人）
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={actionBusy}
                      onClick={() => void handleSeedDummyPlayers(5)}
                    >
                      +5人
                    </Button>
                  </div>
                </div>
              )}

            {state.players.length === 0 ? (
              <p className="mt-4 py-4 text-center text-xs text-[#9AAFA4]">
                まだ参加者がいません。
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-white/10">
                {state.players.map((p) => (
                  <li
                    key={p.playerId}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`truncate text-sm font-medium ${
                            p.isActive
                              ? "text-[#EFECE6]"
                              : "text-[#9AAFA4] line-through"
                          }`}
                        >
                          {p.name}
                        </span>
                        {!p.isActive && (
                          <span className="rounded-[4px] border border-[#B84A39]/50 px-1.5 py-0.5 text-[10px] text-[#B84A39]">
                            非アクティブ
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums">
                        <span
                          className={
                            p.balance < 0 ? "text-[#B84A39]" : "text-[#EFECE6]"
                          }
                        >
                          <CurrencyAmount
                            amount={p.balance}
                            className="justify-start"
                          />
                        </span>
                        <span className="text-[#9AAFA4]">
                          持込 {p.cardCount ?? 0}枚
                        </span>
                        {p.balance < 0 && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-[#B84A39]">
                            <AlertTriangle
                              className="h-3 w-3"
                              strokeWidth={1.5}
                            />
                            赤字
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          void handleTogglePlayerActive(p.playerId, !p.isActive)
                        }
                        title={p.isActive ? "非アクティブ化" : "アクティブ復帰"}
                        className="rounded-[6px] border border-white/10 p-1.5 text-[#9AAFA4] hover:border-white/25 hover:text-[#EFECE6] cursor-pointer disabled:opacity-40"
                      >
                        {p.isActive ? (
                          <UserX className="h-3.5 w-3.5" strokeWidth={1.5} />
                        ) : (
                          <UserCheck
                            className="h-3.5 w-3.5 text-[#C5A059]"
                            strokeWidth={1.5}
                          />
                        )}
                      </button>
                      {state.room.status === "LOBBY" && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            setDeleteTarget({
                              playerId: p.playerId,
                              name: p.name,
                            })
                          }
                          title="待機中プレイヤーを削除"
                          className="rounded-[6px] border border-[#B84A39]/40 p-1.5 text-[#B84A39] hover:bg-[#B84A39]/15 cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* 右カラム: GM銀行 + 大富豪着順管理 + オークション監視・修正 + ルール設定 */}
        <div className="space-y-5 lg:col-span-7">
          {state.room.currentRound > 0 && <AdminGmBankPanel state={state} />}

          {state.room.currentRound > 0 && (
            <AdminDaifugoPanel state={state} onUpdated={refetch} />
          )}

          {state.room.currentRound > 0 && (
            <AdminAuctionPanel
              state={state}
              actionBusy={actionBusy}
              onForceReveal={(slotId) =>
                runForceAction({ action: "FORCE_REVEAL_SLOT", slotId })
              }
              onUpdated={refetch}
            />
          )}

          <Card>
            <SectionHeading
              title="ルーム可変ルール設定"
              subtitle={
                canEditSettings
                  ? "待機中およびラウンド間に変更・保存できます"
                  : "ラウンド進行中は閲覧のみ可能です（ラウンド間に変更可）"
              }
              right={
                settingsDirty ? (
                  <span className="text-xs text-[#C5A059]">未保存の変更あり</span>
                ) : undefined
              }
            />

            <div className="mt-4">
              {draftSettings && (
                <RoomSettingsEditor
                  value={draftSettings}
                  onChange={(next) => {
                    setDraftSettings(next);
                    setSettingsDirty(true);
                    setSettingsMessage(null);
                    setSettingsError(null);
                  }}
                  disabled={!canEditSettings}
                  minRounds={Math.max(1, state.room.currentRound)}
                  onSave={canEditSettings ? handleSaveSettings : undefined}
                  saving={savingSettings}
                  saveMessage={settingsMessage}
                  error={settingsError}
                />
              )}
            </div>
          </Card>
        </div>
      </main>

      {/* プレイヤー削除確認モーダル（LOBBY専用） */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !actionBusy && setDeleteTarget(null)}
        title="プレイヤーの削除"
      >
        <p className="text-sm text-[#EFECE6]">
          <span className="font-semibold text-[#C5A059]">
            {deleteTarget?.name}
          </span>{" "}
          をルームから削除しますか？
        </p>
        <div className="mt-5 flex gap-2.5">
          <Button
            variant="ghost"
            fullWidth
            disabled={actionBusy}
            onClick={() => setDeleteTarget(null)}
          >
            キャンセル
          </Button>
          <Button
            variant="danger"
            fullWidth
            disabled={actionBusy}
            onClick={handleDeletePlayer}
          >
            {actionBusy ? "削除中..." : "削除する"}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
