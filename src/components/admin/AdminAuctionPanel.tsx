"use client";

import React, { useState } from "react";
import { Eye, Lock, PencilLine } from "lucide-react";
import type { AuctionSlot, RoomStatePayload } from "@/lib/game/types";
import { auctionTableLabel } from "@/lib/game/format";
import { SlotScribeModal } from "@/components/auction/SlotScribeModal";
import {
  Button,
  Card,
  CurrencyAmount,
  SectionHeading,
} from "@/components/ui/Primitives";

interface AdminAuctionPanelProps {
  state: RoomStatePayload;
  actionBusy: boolean;
  onForceReveal: (slotId: string) => Promise<void>;
  onUpdated: () => Promise<void>;
}

export function AdminAuctionPanel({
  state,
  actionBusy,
  onForceReveal,
  onUpdated,
}: AdminAuctionPanelProps) {
  const [selectedRound, setSelectedRound] = useState<number>(
    Math.max(1, state.room.currentRound)
  );
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);

  if (state.room.currentRound === 0) return null;

  const effectiveRound = Math.min(selectedRound, state.room.currentRound);
  const playerMap = new Map(state.players.map((p) => [p.playerId, p]));

  const roundSlots = state.slots.filter(
    (s) => s.roundNumber === effectiveRound
  );
  const tableIndices = Array.from(
    new Set(roundSlots.map((s) => s.auctionTableIndex))
  ).sort((a, b) => a - b);

  const editingSlot: AuctionSlot | null =
    state.slots.find((s) => s.id === editingSlotId) ?? null;

  const editingTableMembers = editingSlot
    ? state.assignments
        .filter(
          (a) =>
            a.roundNumber === editingSlot.roundNumber &&
            a.auctionTableIndex === editingSlot.auctionTableIndex
        )
        .map((a) => playerMap.get(a.playerId))
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
    : [];

  const isSealedMode = state.room.settings.auctionMode === "SEALED_BID";

  return (
    <>
      <Card>
        <SectionHeading
          title="全卓オークション監視・修正"
          subtitle="スロットをタップするとホスト権限で確定・修正・取り消し（赤字許容／精算後は自動再精算）ができます"
          right={
            state.room.currentRound > 1 ? (
              <div className="flex gap-1">
                {Array.from(
                  { length: state.room.currentRound },
                  (_, i) => i + 1
                ).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSelectedRound(r)}
                    className={`rounded-[4px] border px-2 py-1 text-xs tabular-nums cursor-pointer ${
                      effectiveRound === r
                        ? "border-[#C5A059] bg-[#C5A059]/18 text-[#C5A059]"
                        : "border-white/10 text-[#9AAFA4]"
                    }`}
                  >
                    R{r}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-xs tabular-nums text-[#C5A059]">
                Round {effectiveRound}
              </span>
            )
          }
        />

        <div className="mt-4 space-y-4">
          {tableIndices.map((tableIdx) => {
            const slots = roundSlots
              .filter((s) => s.auctionTableIndex === tableIdx)
              .sort((a, b) => a.slotIndex - b.slotIndex);
            const membersCount = state.assignments.filter(
              (a) =>
                a.roundNumber === effectiveRound &&
                a.auctionTableIndex === tableIdx
            ).length;
            const lockedCount = slots.filter(
              (s) => s.status === "LOCKED"
            ).length;
            const firstNonLockedId =
              slots.find((s) => s.status !== "LOCKED")?.id ?? null;

            return (
              <div
                key={tableIdx}
                className="rounded-[6px] border border-white/10 bg-[#0D241B] p-3"
              >
                <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-1.5">
                  <span className="font-display text-sm font-semibold text-[#EFECE6]">
                    {auctionTableLabel(tableIdx)}
                    <span className="ml-2 text-xs font-normal text-[#9AAFA4]">
                      ({membersCount}名)
                    </span>
                  </span>
                  <span className="text-xs tabular-nums text-[#C5A059]">
                    確定 {lockedCount}/{slots.length}
                  </span>
                </div>

                <ul className="divide-y divide-white/10">
                  {slots.map((slot) => {
                    const winner = slot.winnerPlayerId
                      ? playerMap.get(slot.winnerPlayerId)
                      : null;
                    const receiptsCount =
                      state.sealedBidReceipts[slot.id]?.length ?? 0;

                    return (
                      <li
                        key={slot.id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <button
                          type="button"
                          onClick={() => setEditingSlotId(slot.id)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left hover:opacity-90 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-semibold tabular-nums text-[#C5A059]">
                                #{slot.slotIndex}
                              </span>
                              {slot.status === "LOCKED" ? (
                                <span className="inline-flex items-center gap-1 text-[#EFECE6]">
                                  <Lock
                                    className="h-3 w-3 text-[#C5A059]"
                                    strokeWidth={1.5}
                                  />
                                  <span className="truncate">
                                    {winner?.name ?? "不明"}
                                  </span>
                                </span>
                              ) : slot.status === "REVEALED" ? (
                                <span className="text-[#C5A059]">
                                  開票済み（確定待ち）
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[#9AAFA4]">
                                  <PencilLine
                                    className="h-3 w-3"
                                    strokeWidth={1.5}
                                  />
                                  未確定
                                  {isSealedMode && (
                                    <span className="tabular-nums">
                                      （提出 {receiptsCount}/{membersCount}）
                                    </span>
                                  )}
                                </span>
                              )}
                            </div>
                          </div>

                          {slot.status === "LOCKED" && (
                            <span className="shrink-0 text-xs font-medium text-[#C5A059]">
                              <CurrencyAmount amount={slot.winningBid} />
                            </span>
                          )}
                        </button>

                        {isSealedMode &&
                          slot.status === "OPEN" &&
                          slot.id === firstNonLockedId &&
                          state.room.status === "AUCTION" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={actionBusy}
                              onClick={() => void onForceReveal(slot.id)}
                            >
                              <Eye className="h-3 w-3" strokeWidth={1.5} />
                              強制開票
                            </Button>
                          )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </Card>

      <SlotScribeModal
        open={Boolean(editingSlot)}
        onClose={() => setEditingSlotId(null)}
        roomCode={state.room.code}
        sessionToken={null}
        isAdmin={true}
        slot={editingSlot}
        tableMembers={editingTableMembers}
        onUpdated={onUpdated}
      />
    </>
  );
}
