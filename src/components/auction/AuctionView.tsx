"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronRight,
  Dices,
  EyeOff,
  Lock,
  PencilLine,
} from "lucide-react";
import type { AuctionSlot, RoomStatePayload } from "@/lib/game/types";
import { auctionTableLabel } from "@/lib/game/format";
import { FlipboardBidCard } from "@/components/auction/FlipboardBidCard";
import { SealedBidPanel } from "@/components/auction/SealedBidPanel";
import { SlotScribeModal } from "@/components/auction/SlotScribeModal";
import { Card, CurrencyAmount, SectionHeading } from "@/components/ui/Primitives";

interface AuctionViewProps {
  state: RoomStatePayload;
  sessionToken: string;
  onUpdated: () => Promise<void>;
}

export function AuctionView({
  state,
  sessionToken,
  onUpdated,
}: AuctionViewProps) {
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);

  const currentRound = state.room.currentRound;
  const myPlayerId = state.viewer.playerId;
  const me = state.players.find((p) => p.playerId === myPlayerId);

  const myAssignment = state.assignments.find(
    (a) => a.roundNumber === currentRound && a.playerId === myPlayerId
  );

  if (!me || !myAssignment) {
    return (
      <Card accent>
        <SectionHeading
          title={`Round ${currentRound} — オークション`}
          subtitle="卓割当の確認"
        />
        <p className="mt-3 text-xs text-[#9AAFA4]">
          このラウンドのオークション卓には割り当てられていません（途中参加または非アクティブ状態）。
        </p>
      </Card>
    );
  }

  const myTableIndex = myAssignment.auctionTableIndex;
  const tableLabel = auctionTableLabel(myTableIndex);

  const playerMap = new Map(state.players.map((p) => [p.playerId, p]));
  const tableMemberIds = state.assignments
    .filter(
      (a) =>
        a.roundNumber === currentRound && a.auctionTableIndex === myTableIndex
    )
    .map((a) => a.playerId);

  const tableMembers = tableMemberIds
    .map((id) => playerMap.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const tableSlots = state.slots
    .filter(
      (s) =>
        s.roundNumber === currentRound && s.auctionTableIndex === myTableIndex
    )
    .sort((a, b) => a.slotIndex - b.slotIndex);

  const lockedCount = tableSlots.filter((s) => s.status === "LOCKED").length;
  const activeSealedSlot =
    tableSlots.find((s) => s.status !== "LOCKED") ?? null;

  const selectedSlot: AuctionSlot | null =
    tableSlots.find((s) => s.id === selectedSlotId) ?? null;

  const isSealedMode = state.room.settings.auctionMode === "SEALED_BID";

  return (
    <div className="space-y-4">
      {/* 自分のオークション卓ヘッダー＆メンバー */}
      <Card>
        <SectionHeading
          title={`Round ${currentRound} · オークション ${tableLabel}`}
          subtitle={
            isSealedMode
              ? "一斉封印入札モード（1スロットずつ順次進行）"
              : "対面フリップボード式（卓内の誰でも書記できます）"
          }
          right={
            <span className="text-xs tabular-nums text-[#C5A059]">
              確定 {lockedCount}/{tableSlots.length}
            </span>
          }
        />

        <div className="mt-3 flex flex-wrap gap-1.5">
          {tableMembers.map((m) => {
            const isMe = m.playerId === myPlayerId;
            return (
              <div
                key={m.playerId}
                className={`rounded-[6px] border px-2.5 py-1.5 text-xs ${
                  isMe
                    ? "border-[rgba(197,160,89,0.5)] bg-[#C5A059]/12"
                    : "border-white/10 bg-[#0D241B]"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className={
                      isMe ? "font-semibold text-[#C5A059]" : "text-[#EFECE6]"
                    }
                  >
                    {m.name}
                  </span>
                  <span className="tabular-nums text-[11px] text-[#9AAFA4]">
                    {m.balance.toLocaleString("ja-JP")}
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] text-[#9AAFA4]">
                  {m.cardCount === null ? (
                    <span className="inline-flex items-center gap-0.5">
                      <EyeOff className="h-2.5 w-2.5" strokeWidth={1.5} />
                      枚数非公開
                    </span>
                  ) : (
                    <span className="tabular-nums">持込 {m.cardCount}枚</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* メイン操作：フリップボード OR 封印入札 */}
      {isSealedMode ? (
        <SealedBidPanel
          roomCode={state.room.code}
          sessionToken={sessionToken}
          myPlayerId={me.playerId}
          myBalance={me.balance}
          activeSlot={activeSealedSlot}
          tableMembers={tableMembers}
          submittedPlayerIds={
            activeSealedSlot
              ? (state.sealedBidReceipts[activeSealedSlot.id] ?? [])
              : []
          }
          onUpdated={onUpdated}
        />
      ) : (
        <FlipboardBidCard
          playerName={me.name}
          tableLabel={tableLabel}
          maxBalance={me.balance}
        />
      )}

      {/* 出品スロット一覧（卓内フリー書記・スロットロック） */}
      <Card>
        {!isSealedMode && (
          <div className="mb-2">
            <span className="inline-block rounded-[4px] border border-[rgba(197,160,89,0.5)] bg-[#C5A059]/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[#C5A059]">
              STEP 2｜卓の1名：決着後に落札を記録
            </span>
          </div>
        )}
        <SectionHeading
          title={`${tableLabel} の出品スロット一覧`}
          subtitle={
            isSealedMode
              ? "確定済みスロットをタップすると修正・取り消しができます"
              : "決着がついたら未確定スロットをタップして落札者・落札額を確定"
          }
        />

        <ul className="mt-3 space-y-2">
          {tableSlots.map((slot) => {
            const winner = slot.winnerPlayerId
              ? playerMap.get(slot.winnerPlayerId)
              : null;
            const drawnWinner = slot.drawnWinnerId
              ? playerMap.get(slot.drawnWinnerId)
              : null;
            const isLocked = slot.status === "LOCKED";
            const isRevealed = slot.status === "REVEALED";
            const isBlockedFutureSealed =
              isSealedMode &&
              !isLocked &&
              activeSealedSlot !== null &&
              slot.id !== activeSealedSlot.id;

            return (
              <li key={slot.id}>
                <button
                  type="button"
                  disabled={isBlockedFutureSealed}
                  onClick={() => setSelectedSlotId(slot.id)}
                  className={`flex w-full items-center justify-between gap-3 rounded-[6px] border px-3.5 py-3 text-left transition-colors ${
                    isBlockedFutureSealed
                      ? "border-white/5 bg-[#0D241B]/50 opacity-50 cursor-not-allowed"
                      : isLocked
                        ? "border-[rgba(197,160,89,0.28)] bg-[#0D241B] hover:border-[rgba(197,160,89,0.5)] cursor-pointer"
                        : "border-white/15 bg-[#18382B]/45 hover:border-[#C5A059] cursor-pointer"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold tabular-nums text-[#C5A059]">
                        Slot {slot.slotIndex}
                      </span>
                      {isLocked ? (
                        <span className="inline-flex items-center gap-1 rounded-[4px] border border-[rgba(197,160,89,0.35)] px-1.5 py-0.5 text-[10px] text-[#C5A059]">
                          <Lock className="h-2.5 w-2.5" strokeWidth={1.5} />
                          確定済
                        </span>
                      ) : isRevealed ? (
                        <span className="rounded-[4px] border border-[#C5A059]/40 bg-[#C5A059]/12 px-1.5 py-0.5 text-[10px] text-[#C5A059]">
                          開票済・確定待ち
                        </span>
                      ) : isBlockedFutureSealed ? (
                        <span className="text-[10px] text-[#9AAFA4]">
                          前のスロット確定待ち
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#9AAFA4]">
                          <PencilLine
                            className="h-2.5 w-2.5"
                            strokeWidth={1.5}
                          />
                          書記入力可
                        </span>
                      )}
                      {slot.isRandomDrawn && isLocked && (
                        <span className="inline-flex items-center gap-0.5 rounded-[4px] border border-white/15 px-1.5 py-0.5 text-[10px] text-[#9AAFA4]">
                          <Dices className="h-2.5 w-2.5" strokeWidth={1.5} />
                          COM
                        </span>
                      )}
                    </div>

                    {isLocked && winner ? (
                      <div className="mt-1 flex items-center gap-1.5 text-sm font-medium text-[#EFECE6]">
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-[#C5A059]"
                          strokeWidth={1.5}
                        />
                        <span className="truncate">{winner.name}</span>
                      </div>
                    ) : !isLocked && drawnWinner ? (
                      <div className="mt-1 flex items-center gap-1 text-xs text-[#C5A059]">
                        <Dices className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                        <span className="truncate">
                          COM抽選当選: {drawnWinner.name}（未確定）
                        </span>
                      </div>
                    ) : (
                      <div className="mt-1 text-xs text-[#9AAFA4]">
                        {isBlockedFutureSealed
                          ? "順番待ち"
                          : "タップして落札結果を記録"}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {isLocked && (
                      <div className="text-right text-sm font-semibold text-[#C5A059]">
                        <CurrencyAmount amount={slot.winningBid} stacked />
                      </div>
                    )}
                    {!isBlockedFutureSealed && (
                      <ChevronRight
                        className="h-4 w-4 text-[#9AAFA4]"
                        strokeWidth={1.5}
                      />
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      {/* 卓内フリー書記・修正・COM抽選モーダル */}
      <SlotScribeModal
        open={Boolean(selectedSlot)}
        onClose={() => setSelectedSlotId(null)}
        roomCode={state.room.code}
        sessionToken={sessionToken}
        isAdmin={false}
        slot={selectedSlot}
        tableMembers={tableMembers}
        onUpdated={onUpdated}
      />
    </div>
  );
}
