"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, RefreshCw, Wifi, WifiOff } from "lucide-react";
import {
  clearPlayerSession,
  loadPlayerSession,
  type StoredPlayerSession,
} from "@/lib/auth/storage";
import { useRoomRealtime } from "@/lib/hooks/useRoomRealtime";
import type { RoomStatus } from "@/lib/game/types";
import {
  auctionTableLabel,
  daifugoTableLabel,
  phaseLabel,
} from "@/lib/game/format";
import { FloatingNav, type PlayerNavTab } from "@/components/layout/FloatingNav";
import { JoinRoomPanel } from "@/components/lobby/JoinRoomPanel";
import { LobbyView } from "@/components/lobby/LobbyView";
import { AuctionView } from "@/components/auction/AuctionView";
import { PredictionView } from "@/components/prediction/PredictionView";
import { DaifugoView } from "@/components/daifugo/DaifugoView";
import { SettlementView } from "@/components/settlement/SettlementView";
import { FinishedView } from "@/components/settlement/FinishedView";
import { TablesOverviewTab } from "@/components/tabs/TablesOverviewTab";
import { LedgerHistoryTab } from "@/components/tabs/LedgerHistoryTab";
import { RulesAdminTab } from "@/components/tabs/RulesAdminTab";
import {
  Button,
  CurrencyAmount,
  ErrorBanner,
} from "@/components/ui/Primitives";

export function PlayerRoomClient({ roomCode }: { roomCode: string }) {
  const router = useRouter();
  const normalizedCode = roomCode.toUpperCase();

  const [session, setSession] = useState<StoredPlayerSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PlayerNavTab>("progress");

  useEffect(() => {
    const stored = loadPlayerSession(normalizedCode);
    setSession(stored);
    setSessionChecked(true);
  }, [normalizedCode]);

  const { state, loading, error, connected, refetch } = useRoomRealtime({
    roomCode: normalizedCode,
    sessionToken: session?.sessionToken ?? null,
    enabled: sessionChecked && Boolean(session),
  });

  const prevPhaseRef = useRef<{ status: RoomStatus; round: number } | null>(
    null
  );

  // サーバー側でセッションが無効（別端末復帰・LOBBY削除）になっていたら再接続ゲートへ戻す
  // loading 中や古い state では絶対に誤削除しない
  useEffect(() => {
    if (!loading && session && state && !state.viewer.playerId) {
      clearPlayerSession(normalizedCode);
      setSession(null);
      setSessionNotice(
        "この端末のセッションが無効になりました（別端末からの復帰、またはホストによる削除）。再度プレイヤーを選択してください。"
      );
    }
  }, [loading, normalizedCode, session, state]);

  // フェーズまたはラウンドが切り替わったら自動で「進行」タブへ復帰（初回表示時は除く）
  useEffect(() => {
    if (!state) {
      prevPhaseRef.current = null;
      return;
    }
    const nextPhase = {
      status: state.room.status,
      round: state.room.currentRound,
    };
    if (prevPhaseRef.current === null) {
      prevPhaseRef.current = nextPhase;
      return;
    }
    if (
      prevPhaseRef.current.status !== nextPhase.status ||
      prevPhaseRef.current.round !== nextPhase.round
    ) {
      prevPhaseRef.current = nextPhase;
      setActiveTab("progress");
    }
  }, [state?.room.status, state?.room.currentRound]);

  if (!sessionChecked) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg items-center justify-center px-4">
        <p className="text-xs text-[#9AAFA4]">接続情報を確認しています...</p>
      </main>
    );
  }

  // セッション未保持時はこのURLのまま即入室・復帰可能（QR読み取り対応）
  if (!session) {
    return (
      <main className="mx-auto min-h-dvh w-full max-w-lg px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase tracking-[0.22em] text-[#9AAFA4]">
              ROOM
            </span>
            <h1 className="font-mono text-2xl font-semibold tracking-[0.25em] text-[#C5A059] tabular-nums">
              {normalizedCode}
            </h1>
          </div>
          <Button size="sm" variant="ghost" onClick={() => router.push("/")}>
            トップへ
          </Button>
        </div>

        {sessionNotice && (
          <div className="mb-4">
            <ErrorBanner message={sessionNotice} />
          </div>
        )}

        <JoinRoomPanel
          initialCode={normalizedCode}
          lockCode
          onJoined={(joined) => {
            setSessionNotice(null);
            setSession(joined);
          }}
        />
      </main>
    );
  }

  if (loading && !state) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg items-center justify-center px-4">
        <p className="text-xs text-[#9AAFA4]">ルームデータを読み込み中...</p>
      </main>
    );
  }

  if (error && !state) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-4">
        <ErrorBanner message={error} />
        <div className="flex gap-2">
          <Button variant="primary" fullWidth onClick={() => void refetch()}>
            再読み込み
          </Button>
          <Button variant="ghost" fullWidth onClick={() => router.push("/")}>
            トップへ戻る
          </Button>
        </div>
      </main>
    );
  }

  if (!state) return null;

  const me = state.players.find((p) => p.playerId === state.viewer.playerId);
  const myAssignment = state.assignments.find(
    (a) =>
      a.roundNumber === state.room.currentRound &&
      a.playerId === state.viewer.playerId
  );

  const handleSwitchPlayer = () => {
    clearPlayerSession(normalizedCode);
    setSession(null);
  };

  return (
    <div
      className="min-h-dvh pb-36"
      style={{
        paddingBottom: "calc(9rem + env(safe-area-inset-bottom, 0px))",
      }}
    >
      {/* コンパクト上部ステータスバー */}
      <header className="sticky top-0 z-30 border-b border-[rgba(197,160,89,0.22)] bg-[#0D241B]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-semibold tracking-[0.2em] text-[#C5A059] tabular-nums">
                {state.room.code}
              </span>
              <span className="truncate text-[11px] text-[#9AAFA4]">
                {state.room.currentRound > 0
                  ? `R${state.room.currentRound}/${state.room.settings.totalRounds} · ${phaseLabel(state.room.status)}`
                  : phaseLabel(state.room.status)}
              </span>
              <span
                title={connected ? "Realtime接続中" : "再接続待機中"}
                className={connected ? "text-[#9AAFA4]" : "text-[#B84A39]"}
              >
                {connected ? (
                  <Wifi className="h-3 w-3" strokeWidth={1.5} />
                ) : (
                  <WifiOff className="h-3 w-3" strokeWidth={1.5} />
                )}
              </span>
            </div>
            <div className="mt-0.5 truncate text-sm font-medium text-[#EFECE6]">
              {me?.name ?? session.playerName}
              {myAssignment && (
                <span className="ml-2 text-xs text-[#9AAFA4]">
                  {myAssignment.daifugoTableIndex
                    ? daifugoTableLabel(myAssignment.daifugoTableIndex)
                    : `オークション ${auctionTableLabel(myAssignment.auctionTableIndex)}`}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right">
              <div
                className={`text-sm font-semibold ${
                  (me?.balance ?? 0) < 0 ? "text-[#B84A39]" : "text-[#C5A059]"
                }`}
              >
                <CurrencyAmount amount={me?.balance ?? 0} stacked />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              aria-label="最新状態を取得"
              className="rounded-[6px] border border-white/10 p-2 text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="mx-auto max-w-lg px-4 pt-4">
        {me && me.balance < 0 && (
          <div className="mb-4 flex items-center gap-2 rounded-[6px] border border-[#B84A39] bg-[#B84A39]/15 px-3 py-2 text-xs text-[#EFECE6]">
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-[#B84A39]"
              strokeWidth={1.5}
            />
            <span>
              残高がマイナスになっています（ホスト修正）。ホストにご確認ください。
            </span>
          </div>
        )}

        {activeTab === "progress" && (
          <>
            {state.room.status === "LOBBY" && <LobbyView state={state} />}
            {state.room.status === "AUCTION" && (
              <AuctionView
                state={state}
                sessionToken={session.sessionToken}
                onUpdated={refetch}
              />
            )}
            {state.room.status === "PREDICTION" && (
              <PredictionView
                state={state}
                sessionToken={session.sessionToken}
                onUpdated={refetch}
              />
            )}
            {state.room.status === "DAIFUGO" && (
              <DaifugoView
                state={state}
                sessionToken={session.sessionToken}
                onUpdated={refetch}
              />
            )}
            {state.room.status === "SETTLEMENT" && (
              <SettlementView state={state} />
            )}
            {state.room.status === "FINISHED" && (
              <FinishedView state={state} />
            )}
          </>
        )}

        {activeTab === "tables" && <TablesOverviewTab state={state} />}
        {activeTab === "ledger" && <LedgerHistoryTab state={state} />}
        {activeTab === "rules" && (
          <RulesAdminTab state={state} onSwitchPlayer={handleSwitchPlayer} />
        )}
      </main>

      {/* 下部16px浮遊すりガラスピルナビゲーション */}
      <FloatingNav activeTab={activeTab} onSelect={setActiveTab} />
    </div>
  );
}
