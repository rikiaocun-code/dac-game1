"use client";

import React from "react";
import { AlertTriangle, EyeOff } from "lucide-react";
import type { RoomStatePayload } from "@/lib/game/types";
import {
  auctionTableLabel,
  daifugoTableLabel,
} from "@/lib/game/format";
import { Card, CurrencyAmount, SectionHeading } from "@/components/ui/Primitives";

export function TablesOverviewTab({ state }: { state: RoomStatePayload }) {
  const currentRound = state.room.currentRound;
  const currentAssignments = state.assignments.filter(
    (a) => a.roundNumber === currentRound
  );
  const playerMap = new Map(state.players.map((p) => [p.playerId, p]));

  const useDaifugoGrouping =
    currentAssignments.length > 0 &&
    currentAssignments.some((a) => a.daifugoTableIndex !== null);

  const groups = new Map<number, typeof currentAssignments>();
  for (const a of currentAssignments) {
    const key = useDaifugoGrouping
      ? (a.daifugoTableIndex ?? a.auctionTableIndex)
      : a.auctionTableIndex;
    const list = groups.get(key) ?? [];
    list.push(a);
    groups.set(key, list);
  }
  const sortedKeys = Array.from(groups.keys()).sort((a, b) => a - b);

  return (
    <div className="space-y-4">
      {sortedKeys.length > 0 ? (
        sortedKeys.map((tableIdx) => {
          const members = groups.get(tableIdx) ?? [];
          const label = useDaifugoGrouping
            ? daifugoTableLabel(tableIdx)
            : `オークション ${auctionTableLabel(tableIdx)}`;

          return (
            <Card key={tableIdx}>
              <SectionHeading
                title={label}
                right={
                  <span className="text-xs tabular-nums text-[#9AAFA4]">
                    {members.length}名
                  </span>
                }
              />
              <ul className="mt-2.5 divide-y divide-white/10">
                {members.map((m) => {
                  const p = playerMap.get(m.playerId);
                  if (!p) return null;
                  const isMe = p.playerId === state.viewer.playerId;
                  return (
                    <li
                      key={m.playerId}
                      className="flex items-center justify-between py-2.5 text-sm"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={
                              isMe
                                ? "font-semibold text-[#C5A059]"
                                : "text-[#EFECE6]"
                            }
                          >
                            {p.name}
                          </span>
                          {!p.isActive && (
                            <span className="text-[10px] text-[#B84A39]">
                              離脱
                            </span>
                          )}
                          {m.daifugoRank !== null && (
                            <span className="rounded-[4px] border border-[rgba(197,160,89,0.35)] px-1.5 py-0.5 text-[11px] tabular-nums text-[#C5A059]">
                              {m.daifugoRank}位
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#9AAFA4]">
                          {p.cardCount === null ? (
                            <span className="inline-flex items-center gap-1">
                              <EyeOff className="h-3 w-3" strokeWidth={1.5} />
                              持ち込み枚数 非公開
                            </span>
                          ) : (
                            <span className="tabular-nums">
                              持ち込み {p.cardCount} 枚
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span
                          className={`text-sm font-medium ${
                            p.balance < 0 ? "text-[#B84A39]" : "text-[#EFECE6]"
                          }`}
                        >
                          <CurrencyAmount amount={p.balance} stacked />
                        </span>
                        {p.balance < 0 && (
                          <div className="flex items-center justify-end gap-1 text-[10px] text-[#B84A39]">
                            <AlertTriangle
                              className="h-3 w-3"
                              strokeWidth={1.5}
                            />
                            赤字警告
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })
      ) : (
        <Card>
          <SectionHeading
            title="全プレイヤー残高・状況"
            subtitle="卓配分はラウンド開始時に確定します"
          />
          <ul className="mt-2.5 divide-y divide-white/10">
            {state.players.map((p) => (
              <li
                key={p.playerId}
                className="flex items-center justify-between py-2.5 text-sm"
              >
                <span
                  className={
                    p.playerId === state.viewer.playerId
                      ? "font-semibold text-[#C5A059]"
                      : "text-[#EFECE6]"
                  }
                >
                  {p.name}
                </span>
                <span className="shrink-0 text-[#EFECE6]">
                  <CurrencyAmount amount={p.balance} stacked />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
