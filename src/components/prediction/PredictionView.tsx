"use client";

import React, { useEffect, useState } from "react";
import { Check, Clock, EyeOff, Lock, Send, Slash } from "lucide-react";
import type { RoomStatePayload } from "@/lib/game/types";
import { getRoundPrizeConfig } from "@/lib/game/defaults";
import { auctionTableLabel } from "@/lib/game/format";
import {
  Button,
  Card,
  CurrencyAmount,
  ErrorBanner,
  SectionHeading,
} from "@/components/ui/Primitives";

interface PredictionViewProps {
  state: RoomStatePayload;
  sessionToken: string;
  onUpdated: () => Promise<void>;
}

export function PredictionView({
  state,
  sessionToken,
  onUpdated,
}: PredictionViewProps) {
  const currentRound = state.room.currentRound;
  const myPlayerId = state.viewer.playerId;
  const isLocked = state.room.isPredictionLocked;

  const [selectedTarget, setSelectedTarget] = useState<string | "NONE" | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // サーバー上の自分の投票状態を初期反映
  useEffect(() => {
    if (state.myPrediction) {
      setSelectedTarget(
        state.myPrediction.isNoneSelected
          ? "NONE"
          : (state.myPrediction.targetPlayerId ?? null)
      );
    }
  }, [
    state.myPrediction?.isNoneSelected,
    state.myPrediction?.targetPlayerId,
    currentRound,
  ]);

  const myAssignment = state.assignments.find(
    (a) => a.roundNumber === currentRound && a.playerId === myPlayerId
  );

  if (!myPlayerId || !myAssignment) {
    return (
      <Card accent>
        <SectionHeading
          title={`Round ${currentRound} — 1位予想・秘密投票`}
          subtitle="待機中"
        />
        <p className="mt-3 text-xs text-[#B0C0B8]">
          このラウンドの参加卓に割り当てられていないため、投票は不要です。
        </p>
      </Card>
    );
  }

  const playerMap = new Map(state.players.map((p) => [p.playerId, p]));
  const myAuctionTable = myAssignment.auctionTableIndex;
  const tableLabel = auctionTableLabel(myAuctionTable);

  // 同じ元オークション卓のメンバー（自分を除く）
  const candidates = state.assignments
    .filter(
      (a) =>
        a.roundNumber === currentRound &&
        a.auctionTableIndex === myAuctionTable &&
        a.playerId !== myPlayerId
    )
    .map((a) => playerMap.get(a.playerId))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  // 当ラウンド・自分の元オークション卓でのLOCKEDスロットから各候補者の購入実績を集計
  const roundPurchaseByPlayer = new Map<
    string,
    { count: number; totalBid: number }
  >();
  for (const s of state.slots) {
    if (
      s.roundNumber === currentRound &&
      s.auctionTableIndex === myAuctionTable &&
      s.status === "LOCKED" &&
      s.winnerPlayerId
    ) {
      const cur = roundPurchaseByPlayer.get(s.winnerPlayerId) ?? {
        count: 0,
        totalBid: 0,
      };
      cur.count += 1;
      cur.totalBid += s.winningBid;
      roundPurchaseByPlayer.set(s.winnerPlayerId, cur);
    }
  }

  const roundCfg = getRoundPrizeConfig(state.room.settings, currentRound);
  const activeRoundMembers = state.assignments
    .filter((a) => a.roundNumber === currentRound)
    .map((a) => playerMap.get(a.playerId))
    .filter((p): p is NonNullable<typeof p> => Boolean(p && p.isActive));

  const votedSet = new Set(state.predictionReceipts);
  const votedActiveCount = activeRoundMembers.filter((p) =>
    votedSet.has(p.playerId)
  ).length;
  const hasVoted = votedSet.has(myPlayerId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTarget) {
      setError("予想するプレイヤー、または「該当なし」を選択してください。");
      return;
    }

    setSubmitting(true);
    setError(null);
    setSavedToast(null);
    try {
      const res = await fetch(`/api/rooms/${state.room.code}/predictions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-token": sessionToken,
        },
        body: JSON.stringify(
          selectedTarget === "NONE"
            ? { isNoneSelected: true, targetPlayerId: null }
            : { isNoneSelected: false, targetPlayerId: selectedTarget }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "秘密投票の送信に失敗しました。");
      }
      setSavedToast("秘密投票を記録しました（精算まで他プレイヤーには非公開です）。");
      await onUpdated();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "秘密投票の送信に失敗しました。"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const mySavedLabel = state.myPrediction
    ? state.myPrediction.isNoneSelected
      ? "該当なし（元卓から1位なし）"
      : (playerMap.get(state.myPrediction.targetPlayerId ?? "")?.name ?? "不明")
    : null;

  return (
    <div className="space-y-4">
      <Card accent>
        <SectionHeading
          title={`Round ${currentRound} — 1位予想・秘密投票`}
          subtitle={`元オークション ${tableLabel} の中から大富豪1位を予想`}
          right={
            <span className="inline-flex items-center gap-1 rounded-[4px] border border-[rgba(197,160,89,0.45)] px-2 py-0.5 text-[11px] tabular-nums text-[#C5A059]">
              {isLocked ? (
                <>
                  <Lock className="h-3 w-3" strokeWidth={1.5} />
                  ロック済
                </>
              ) : (
                `${votedActiveCount}/${activeRoundMembers.length} 投票`
              )}
            </span>
          }
        />

        <div className="mt-3 flex items-center justify-between rounded-[6px] border border-white/15 bg-[#0A100E] px-3.5 py-2.5 text-xs">
          <span className="text-[#B0C0B8]">的中報酬（ノーリスク）</span>
          <span className="font-semibold text-[#C5A059]">
            <CurrencyAmount amount={roundCfg.predictionReward} />
          </span>
        </div>

        {isLocked && (
          <div className="mt-3 rounded-[6px] border border-[rgba(197,160,89,0.45)] bg-[#C5A059]/12 px-3.5 py-3 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-[#C5A059]">
              <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
              投票は締め切られました
            </div>
            <p className="mt-1 text-[#F2EFE9]">
              あなたの予想:{" "}
              <span className="font-semibold text-[#C5A059]">
                {mySavedLabel ?? "未投票"}
              </span>
            </p>
            <p className="mt-1 text-[11px] text-[#B0C0B8]">
              ホストが大富豪フェーズへ進めるまでお待ちください。
            </p>
          </div>
        )}

        {!isLocked && hasVoted && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-[6px] border border-[rgba(197,160,89,0.5)] bg-[#C5A059]/12 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-1.5 font-medium text-[#C5A059]">
              <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
              <span>
                記録済み（選択中：{mySavedLabel ?? "保存済み"}）
              </span>
            </div>
            <span className="shrink-0 text-[10px] text-[#B0C0B8]">
              ロック前なら変更可
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-2.5">
          <div className="text-xs font-medium text-[#B0C0B8]">
            元 {tableLabel} のメンバー（自分以外）から1名を選択
          </div>

          {candidates.map((member) => {
            const isSelected = selectedTarget === member.playerId;
            const purchase = roundPurchaseByPlayer.get(member.playerId) ?? {
              count: 0,
              totalBid: 0,
            };
            return (
              <button
                key={member.playerId}
                type="button"
                disabled={isLocked}
                onClick={() => {
                  setSelectedTarget(member.playerId);
                  setSavedToast(null);
                  setError(null);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-[6px] border px-3.5 py-3 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                  isSelected
                    ? "border-[#C5A059] bg-[#C5A059]/16"
                    : "border-white/15 bg-[#161E1B] hover:border-white/30"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`h-4 w-4 shrink-0 rounded-full border ${
                      isSelected
                        ? "border-[#C5A059] bg-[#C5A059]"
                        : "border-white/35"
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[#F2EFE9]">
                      {member.name}
                    </div>
                    <div className="mt-0.5 text-[11px] tabular-nums text-[#C5A059]">
                      {purchase.count > 0
                        ? `今R：${purchase.count}枚獲得（計 ${purchase.totalBid.toLocaleString("ja-JP")}）`
                        : "今R：落札なし"}
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#B0C0B8]">
                      {member.cardCount === null ? (
                        <span className="inline-flex items-center gap-1">
                          <EyeOff className="h-2.5 w-2.5" strokeWidth={1.5} />
                          累計枚数 非公開
                        </span>
                      ) : (
                        <span className="tabular-nums">
                          累計持ち込み {member.cardCount} 枚
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right text-xs text-[#B0C0B8]">
                  <CurrencyAmount amount={member.balance} stacked />
                </div>
              </button>
            );
          })}

          {/* 「該当なし」選択肢 */}
          <button
            type="button"
            disabled={isLocked}
            onClick={() => {
              setSelectedTarget("NONE");
              setSavedToast(null);
              setError(null);
            }}
            className={`flex w-full items-start gap-2.5 rounded-[6px] border px-3.5 py-3 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
              selectedTarget === "NONE"
                ? "border-[#C5A059] bg-[#C5A059]/16"
                : "border-white/15 bg-[#161E1B] hover:border-white/30"
            }`}
          >
            <span
              className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border ${
                selectedTarget === "NONE"
                  ? "border-[#C5A059] bg-[#C5A059]"
                  : "border-white/35"
              }`}
            />
            <div>
              <div className="flex items-center gap-1.5 text-sm font-medium text-[#F2EFE9]">
                <Slash className="h-3.5 w-3.5 text-[#C5A059]" strokeWidth={1.5} />
                該当なし（誰も1位を取らない）
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-[#B0C0B8]">
                自分を含め、元 {tableLabel} のメンバー全員が大富豪で1位にならなかった場合のみ的中します。
              </p>
            </div>
          </button>

          <ErrorBanner message={error} />

          {savedToast && !isLocked && (
            <div className="rounded-[6px] border border-[rgba(197,160,89,0.45)] bg-[#C5A059]/12 px-3.5 py-2.5 text-xs text-[#C5A059]">
              {savedToast}
            </div>
          )}

          {!isLocked && (
            <div className="pt-1">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={submitting || !selectedTarget}
              >
                <Send className="h-4 w-4" strokeWidth={1.5} />
                {submitting
                  ? "送信中..."
                  : hasVoted
                    ? "この内容で予想を変更する"
                    : "秘密投票を確定する"}
              </Button>
            </div>
          )}
        </form>
      </Card>

      {/* 全体の投票完了状況（投票先は一切非公開） */}
      <Card>
        <SectionHeading
          title="みんなの投票状況"
          subtitle="投票の中身はラウンド精算まで完全非公開です"
          right={
            <span className="text-xs tabular-nums text-[#C5A059]">
              {votedActiveCount} / {activeRoundMembers.length} 名
            </span>
          }
        />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {activeRoundMembers.map((p) => {
            const done = votedSet.has(p.playerId);
            return (
              <span
                key={p.playerId}
                className={`inline-flex items-center gap-1 rounded-[6px] border px-2.5 py-1 text-xs ${
                  done
                    ? "border-[rgba(197,160,89,0.45)] bg-[#C5A059]/14 text-[#F2EFE9]"
                    : "border-white/15 bg-[#0A100E] text-[#B0C0B8]"
                }`}
              >
                {done ? (
                  <Check className="h-3 w-3 text-[#C5A059]" strokeWidth={2} />
                ) : (
                  <Clock className="h-3 w-3" strokeWidth={1.5} />
                )}
                {p.name}
              </span>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
