"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Dices,
  Eye,
  Lock,
  Minus,
  Plus,
  Send,
} from "lucide-react";
import type { AuctionSlot, PlayerSummary } from "@/lib/game/types";
import { CURRENCY_UNIT } from "@/lib/game/format";
import {
  Button,
  Card,
  CurrencyAmount,
  ErrorBanner,
  Modal,
  SectionHeading,
} from "@/components/ui/Primitives";

interface RevealedBidRow {
  playerId: string;
  playerName: string;
  isActive: boolean;
  bidAmount: number;
  submitted: boolean;
}

interface SealedBidPanelProps {
  roomCode: string;
  sessionToken: string;
  myPlayerId: string;
  myBalance: number;
  activeSlot: AuctionSlot | null;
  tableMembers: PlayerSummary[];
  submittedPlayerIds: string[];
  onUpdated: () => Promise<void>;
}

export function SealedBidPanel({
  roomCode,
  sessionToken,
  myPlayerId,
  myBalance,
  activeSlot,
  tableMembers,
  submittedPlayerIds,
  onUpdated,
}: SealedBidPanelProps) {
  const safeMax = Math.floor(Math.max(0, myBalance) / 1000) * 1000;
  const [bidAmount, setBidAmount] = useState(0);
  const [mySubmittedBid, setMySubmittedBid] = useState<number | null>(null);
  const [revealedBids, setRevealedBids] = useState<RevealedBidRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [locking, setLocking] = useState(false);
  const [confirmRevealOpen, setConfirmRevealOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const slotId = activeSlot?.id ?? null;
  const slotStatus = activeSlot?.status ?? null;

  const fetchBidInfo = useCallback(async () => {
    if (!slotId) return;
    try {
      const res = await fetch(`/api/rooms/${roomCode}/slots/${slotId}/bids`, {
        headers: { "x-player-token": sessionToken },
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        status: string;
        myBid: number | null;
        bids: RevealedBidRow[];
      };
      setMySubmittedBid(data.myBid);
      if (data.myBid !== null && data.status === "OPEN") {
        setBidAmount(data.myBid);
      }
      setRevealedBids(data.bids ?? []);
    } catch {
      // ignore transient network errors
    }
  }, [roomCode, sessionToken, slotId]);

  useEffect(() => {
    setError(null);
    setBidAmount(0);
    setMySubmittedBid(null);
    setRevealedBids([]);
    if (slotId) {
      void fetchBidInfo();
    }
  }, [slotId, slotStatus, fetchBidInfo]);

  useEffect(() => {
    setBidAmount((prev) => Math.min(prev, safeMax));
  }, [safeMax]);

  if (!activeSlot) {
    return (
      <Card accent>
        <div className="flex items-center gap-2 text-sm font-medium text-[#C5A059]">
          <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
          この卓の出品スロットはすべて確定しました
        </div>
        <p className="mt-1.5 text-xs text-[#9AAFA4]">
          他卓の進行が終わるまでお待ちください。修正が必要な場合は下のスロット一覧から開けます。
        </p>
      </Card>
    );
  }

  const submittedSet = new Set(submittedPlayerIds);
  const activeMembers = tableMembers.filter((m) => m.isActive);
  const submittedActiveCount = activeMembers.filter((m) =>
    submittedSet.has(m.playerId)
  ).length;

  const setClamped = (val: number) => {
    setBidAmount(Math.max(0, Math.min(safeMax, Math.floor(val))));
  };

  const handleSubmitBid = async (e: React.FormEvent) => {
    e.preventDefault();
    const snapped = Math.floor(Math.max(0, Math.min(safeMax, bidAmount)) / 1000) * 1000;
    if (snapped !== bidAmount) {
      setBidAmount(snapped);
      setError("入札額は 1,000 単位で入力してください（自動丸めしました）。もう一度送信してください。");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/slots/${activeSlot.id}/bids`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-player-token": sessionToken,
          },
          body: JSON.stringify({ bidAmount: snapped }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "入札の提出に失敗しました。");
      }
      setMySubmittedBid(bidAmount);
      await onUpdated();
      await fetchBidInfo();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "入札の提出に失敗しました。"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualReveal = async () => {
    setRevealing(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/slots/${activeSlot.id}/bids`,
        {
          method: "PATCH",
          headers: { "x-player-token": sessionToken },
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "開票に失敗しました。");
      }
      setConfirmRevealOpen(false);
      await onUpdated();
      await fetchBidInfo();
    } catch (err) {
      setError(err instanceof Error ? err.message : "開票に失敗しました。");
    } finally {
      setRevealing(false);
    }
  };

  const handleTieDraw = async () => {
    const candidates =
      activeSlot.drawnCandidates && activeSlot.drawnCandidates.length > 0
        ? activeSlot.drawnCandidates
        : activeMembers.map((m) => m.playerId);

    setDrawing(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/slots/${activeSlot.id}/draw`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-player-token": sessionToken,
          },
          body: JSON.stringify({ candidatePlayerIds: candidates }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "COM抽選に失敗しました。");
      }
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "COM抽選に失敗しました。");
    } finally {
      setDrawing(false);
    }
  };

  const handleConfirmRevealedWinner = async (
    winnerPlayerId: string,
    winningBid: number,
    isRandomDrawn: boolean
  ) => {
    setLocking(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/slots/${activeSlot.id}/lock`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-player-token": sessionToken,
          },
          body: JSON.stringify({
            winnerPlayerId,
            winningBid,
            isRandomDrawn,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "落札確定に失敗しました。");
      }
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "落札確定に失敗しました。");
    } finally {
      setLocking(false);
    }
  };

  const memberMap = new Map(tableMembers.map((m) => [m.playerId, m]));
  const isTie =
    activeSlot.status === "REVEALED" && !activeSlot.winnerPlayerId;
  const tieCandidates = activeSlot.drawnCandidates ?? [];
  const drawnWinner = activeSlot.drawnWinnerId
    ? memberMap.get(activeSlot.drawnWinnerId)
    : null;
  const soleWinner = activeSlot.winnerPlayerId
    ? memberMap.get(activeSlot.winnerPlayerId)
    : null;

  return (
    <>
      <Card accent>
        <SectionHeading
          title={`封印入札 — スロット ${activeSlot.slotIndex}`}
          subtitle={
            activeSlot.status === "OPEN"
              ? "全員提出で自動的に一斉開票されます（金額は開票まで非公開）"
              : "一斉開票の結果を確認して落札を確定してください"
          }
          right={
            <span className="rounded-[4px] border border-[rgba(197,160,89,0.4)] px-2 py-0.5 text-[11px] tabular-nums text-[#C5A059]">
              {activeSlot.status === "OPEN"
                ? `${submittedActiveCount}/${activeMembers.length} 提出`
                : "開票済み"}
            </span>
          }
        />

        {activeSlot.status === "OPEN" ? (
          <div className="mt-4 space-y-4">
            {/* 提出状況バッジ一覧（金額は一切表示しない） */}
            <div className="flex flex-wrap gap-1.5">
              {activeMembers.map((m) => {
                const done = submittedSet.has(m.playerId);
                return (
                  <span
                    key={m.playerId}
                    className={`inline-flex items-center gap-1 rounded-[6px] border px-2.5 py-1 text-xs ${
                      done
                        ? "border-[rgba(197,160,89,0.45)] bg-[#C5A059]/14 text-[#EFECE6]"
                        : "border-white/10 bg-[#0D241B] text-[#9AAFA4]"
                    }`}
                  >
                    {done ? (
                      <Check
                        className="h-3 w-3 text-[#C5A059]"
                        strokeWidth={2}
                      />
                    ) : (
                      <Clock className="h-3 w-3" strokeWidth={1.5} />
                    )}
                    {m.name}
                  </span>
                );
              })}
            </div>

            {mySubmittedBid !== null && (
              <div className="rounded-[6px] border border-[rgba(197,160,89,0.35)] bg-[#C5A059]/10 px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9AAFA4]">あなたの提出済み入札額</span>
                  <span className="font-semibold text-[#C5A059]">
                    <CurrencyAmount amount={mySubmittedBid} />
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#9AAFA4]">
                  ※ 開票されるまでは金額を変更して再提出できます。
                </p>
              </div>
            )}

            <form onSubmit={handleSubmitBid} className="space-y-3">
              <div className="rounded-[6px] border border-white/15 bg-[#0D241B] px-3.5 py-2.5">
                <label
                  htmlFor="sealed-bid-input"
                  className="block text-[11px] text-[#9AAFA4]"
                >
                  入札額（上限 {safeMax.toLocaleString("ja-JP")} {CURRENCY_UNIT}）
                </label>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <input
                    id="sealed-bid-input"
                    type="number"
                    inputMode="numeric"
                    step={1000}
                    min={0}
                    max={safeMax}
                    value={bidAmount}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/[^0-9]/g, "");
                      setClamped(cleaned ? parseInt(cleaned, 10) : 0);
                    }}
                    onBlur={() =>
                      setBidAmount((v) =>
                        Math.floor(Math.max(0, Math.min(safeMax, v)) / 1000) * 1000
                      )
                    }
                    className="w-full bg-transparent font-display text-3xl font-semibold tabular-nums text-[#C5A059] focus:outline-none"
                  />
                  <span className="shrink-0 text-xs text-[#9AAFA4]">
                    {CURRENCY_UNIT}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                <button
                  type="button"
                  onClick={() => setClamped(0)}
                  className="h-10 rounded-[6px] border border-white/15 bg-[#0D241B] text-xs text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  disabled={bidAmount <= 0}
                  onClick={() => setClamped(bidAmount - 1000)}
                  className="inline-flex h-10 items-center justify-center gap-0.5 rounded-[6px] border border-white/15 bg-[#0D241B] text-xs tabular-nums text-[#9AAFA4] hover:text-[#EFECE6] disabled:opacity-35 cursor-pointer"
                >
                  <Minus className="h-3 w-3" strokeWidth={1.5} />
                  1k
                </button>
                <button
                  type="button"
                  disabled={bidAmount >= safeMax}
                  onClick={() => setClamped(bidAmount + 1000)}
                  className="inline-flex h-10 items-center justify-center gap-0.5 rounded-[6px] border border-[rgba(197,160,89,0.3)] bg-[#18382B] text-xs tabular-nums text-[#EFECE6] disabled:opacity-35 cursor-pointer"
                >
                  <Plus className="h-3 w-3 text-[#C5A059]" strokeWidth={1.5} />
                  1k
                </button>
                <button
                  type="button"
                  disabled={bidAmount >= safeMax}
                  onClick={() => setClamped(bidAmount + 5000)}
                  className="inline-flex h-10 items-center justify-center gap-0.5 rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#18382B] text-xs tabular-nums text-[#C5A059] disabled:opacity-35 cursor-pointer"
                >
                  <Plus className="h-3 w-3" strokeWidth={1.5} />
                  5k
                </button>
                <button
                  type="button"
                  disabled={safeMax <= 0}
                  onClick={() => setClamped(safeMax)}
                  className="h-10 rounded-[6px] border border-[rgba(197,160,89,0.45)] bg-[#C5A059]/15 text-[11px] font-semibold text-[#C5A059] disabled:opacity-35 cursor-pointer"
                >
                  ALL IN
                </button>
              </div>

              <ErrorBanner message={error} />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={submitting}
              >
                <Send className="h-4 w-4" strokeWidth={1.5} />
                {submitting
                  ? "送信中..."
                  : mySubmittedBid !== null
                    ? "この金額で入札を更新"
                    : "封印入札を提出する"}
              </Button>
            </form>

            <div className="border-t border-white/10 pt-3">
              <Button
                size="sm"
                variant="ghost"
                fullWidth
                onClick={() => setConfirmRevealOpen(true)}
              >
                <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                未提出者を0として今すぐ開票する
              </Button>
            </div>
          </div>
        ) : (
          /* 開票済み（REVEALED）状態 */
          <div className="mt-4 space-y-4">
            {/* 開票結果一覧 */}
            <div className="rounded-[6px] border border-white/10 bg-[#0D241B] p-3">
              <div className="mb-2 text-xs font-medium text-[#9AAFA4]">
                一斉開票結果
              </div>
              <ul className="divide-y divide-white/10">
                {revealedBids.map((row) => {
                  const isTop = row.bidAmount === activeSlot.winningBid;
                  const isMe = row.playerId === myPlayerId;
                  return (
                    <li
                      key={row.playerId}
                      className="flex items-center justify-between gap-2 py-2 text-sm"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`truncate ${
                            isTop
                              ? "font-semibold text-[#C5A059]"
                              : isMe
                                ? "font-medium text-[#EFECE6]"
                                : "text-[#EFECE6]"
                          }`}
                        >
                          {row.playerName}
                        </span>
                        {!row.submitted && (
                          <span className="text-[10px] text-[#9AAFA4]">
                            未提出
                          </span>
                        )}
                      </div>
                      <span
                        className={`shrink-0 font-medium ${
                          isTop ? "text-[#C5A059]" : "text-[#9AAFA4]"
                        }`}
                      >
                        <CurrencyAmount amount={row.bidAmount} stacked />
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <ErrorBanner message={error} />

            {/* 単独最高額 vs 同額決着 */}
            {!isTie && soleWinner ? (
              <div className="space-y-3 rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#C5A059]/10 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] text-[#9AAFA4]">単独最高額</div>
                    <div className="text-base font-semibold text-[#EFECE6]">
                      {soleWinner.name}
                    </div>
                  </div>
                  <div className="text-right font-semibold text-[#C5A059]">
                    <CurrencyAmount amount={activeSlot.winningBid} stacked />
                  </div>
                </div>
                <Button
                  variant="primary"
                  fullWidth
                  disabled={locking}
                  onClick={() =>
                    void handleConfirmRevealedWinner(
                      soleWinner.playerId,
                      activeSlot.winningBid,
                      false
                    )
                  }
                >
                  <Lock className="h-4 w-4" strokeWidth={1.5} />
                  {locking ? "確定中..." : "この結果で落札を確定する"}
                </Button>
              </div>
            ) : (
              <div className="space-y-3 rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#18382B]/50 p-3.5">
                <div>
                  <div className="text-xs font-medium text-[#C5A059]">
                    最高額が同額のため COMランダム抽選が必要です
                  </div>
                  <div className="mt-1 text-xs text-[#9AAFA4]">
                    同額メンバー（{tieCandidates.length}名）:{" "}
                    {tieCandidates
                      .map((id) => memberMap.get(id)?.name ?? "")
                      .filter(Boolean)
                      .join("・")}
                  </div>
                </div>

                {!drawnWinner ? (
                  <Button
                    variant="primary"
                    fullWidth
                    disabled={drawing}
                    onClick={handleTieDraw}
                  >
                    <Dices className="h-4 w-4" strokeWidth={1.5} />
                    {drawing
                      ? "抽選中..."
                      : `同額の ${tieCandidates.length} 名でCOMランダム抽選`}
                  </Button>
                ) : (
                  <div className="space-y-2.5">
                    <div className="rounded-[6px] border border-[rgba(197,160,89,0.5)] bg-[#0D241B] px-3.5 py-2.5">
                      <div className="text-[11px] text-[#9AAFA4]">
                        COM抽選当選者
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between">
                        <span className="text-base font-semibold text-[#C5A059]">
                          {drawnWinner.name}
                        </span>
                        <span className="text-sm font-medium text-[#EFECE6]">
                          <CurrencyAmount amount={activeSlot.winningBid} />
                        </span>
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      fullWidth
                      disabled={locking}
                      onClick={() =>
                        void handleConfirmRevealedWinner(
                          drawnWinner.playerId,
                          activeSlot.winningBid,
                          true
                        )
                      }
                    >
                      <Lock className="h-4 w-4" strokeWidth={1.5} />
                      {locking ? "確定中..." : "当選者で落札を確定する"}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Card>

      <Modal
        open={confirmRevealOpen}
        onClose={() => !revealing && setConfirmRevealOpen(false)}
        title="手動開票の確認"
      >
        <p className="text-sm text-[#EFECE6]">
          スロット {activeSlot.slotIndex} を今すぐ開票しますか？
        </p>
        <p className="mt-2 text-xs text-[#9AAFA4]">
          未提出のメンバーは 0 {CURRENCY_UNIT} として集計されます。
        </p>
        <div className="mt-5 flex gap-2">
          <Button
            variant="ghost"
            fullWidth
            disabled={revealing}
            onClick={() => setConfirmRevealOpen(false)}
          >
            キャンセル
          </Button>
          <Button
            variant="primary"
            fullWidth
            disabled={revealing}
            onClick={handleManualReveal}
          >
            {revealing ? "開票中..." : "開票する"}
          </Button>
        </div>
      </Modal>
    </>
  );
}
