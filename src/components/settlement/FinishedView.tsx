"use client";

import React from "react";
import { Award, Trophy } from "lucide-react";
import type { RoomStatePayload } from "@/lib/game/types";
import {
  Card,
  CurrencyAmount,
  SectionHeading,
} from "@/components/ui/Primitives";

export function FinishedView({ state }: { state: RoomStatePayload }) {
  const myPlayerId = state.viewer.playerId;

  const sorted = [...state.players].sort((a, b) => {
    if (b.balance !== a.balance) return b.balance - a.balance;
    return b.totalPrizeWon - a.totalPrizeWon;
  });

  let currentRank = 1;
  const ranked = sorted.map((p, idx) => {
    if (idx > 0 && p.balance < sorted[idx - 1].balance) {
      currentRank = idx + 1;
    }
    return { player: p, rank: currentRank };
  });

  const champions = ranked.filter((r) => r.rank === 1).map((r) => r.player);

  return (
    <div className="space-y-4">
      {/* 優勝者ハイライト */}
      <Card accent>
        <div className="flex flex-col items-center py-3 text-center">
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-[6px] border border-[rgba(197,160,89,0.55)] bg-[#0A100E] text-[#C5A059]">
            <Trophy className="h-5 w-5" strokeWidth={1.5} />
          </div>
          <span className="text-[11px] uppercase tracking-[0.24em] text-[#B0C0B8]">
            FINAL CHAMPION
          </span>
          <div className="mt-1.5 font-display text-2xl font-bold text-[#F2EFE9]">
            {champions.map((c) => c.name).join(" / ") || "—"}
          </div>
          {champions[0] && (
            <div className="mt-2 font-display text-3xl font-bold text-[#C5A059]">
              <CurrencyAmount
                amount={champions[0].balance}
                unitClassName="text-xs"
              />
            </div>
          )}
          <p className="mt-2 text-xs text-[#B0C0B8]">
            全 {state.room.settings.totalRounds} ラウンド 対局終了
          </p>
        </div>
      </Card>

      {/* 最終ランキング & 個人戦績 */}
      <Card>
        <SectionHeading
          title="最終順位・戦績一覧"
          subtitle="最終所持残高・累計賞金・総投資額・予想的中・獲得カード枚数"
          right={<Award className="h-4 w-4 text-[#C5A059]" strokeWidth={1.5} />}
        />

        <ul className="mt-3 space-y-2.5">
          {ranked.map(({ player, rank }) => {
            const isMe = player.playerId === myPlayerId;
            return (
              <li
                key={player.playerId}
                className={`rounded-[6px] border p-3.5 ${
                  rank === 1
                    ? "border-[rgba(197,160,89,0.55)] bg-[#C5A059]/10"
                    : isMe
                      ? "border-[rgba(197,160,89,0.35)] bg-[#161E1B]"
                      : "border-white/12 bg-[#0A100E]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-baseline gap-2.5">
                    <span
                      className={`font-display text-lg font-bold tabular-nums ${
                        rank === 1 ? "text-[#C5A059]" : "text-[#B0C0B8]"
                      }`}
                    >
                      {rank}位
                    </span>
                    <span className="truncate text-base font-semibold text-[#F2EFE9]">
                      {player.name}
                    </span>
                    {isMe && (
                      <span className="rounded-[4px] border border-[rgba(197,160,89,0.45)] px-1.5 py-0.5 text-[10px] text-[#C5A059]">
                        あなた
                      </span>
                    )}
                  </div>
                  <div
                    className={`shrink-0 text-right text-base font-semibold ${
                      player.balance < 0
                        ? "text-[#C25140]"
                        : rank === 1
                          ? "text-[#C5A059]"
                          : "text-[#F2EFE9]"
                    }`}
                  >
                    <CurrencyAmount amount={player.balance} stacked />
                  </div>
                </div>

                <dl className="mt-3 grid grid-cols-4 gap-2 border-t border-white/10 pt-2.5 text-center text-[11px]">
                  <div>
                    <dt className="text-[#B0C0B8]">累計賞金</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-[#C5A059]">
                      {player.totalPrizeWon.toLocaleString("ja-JP")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#B0C0B8]">総投資額</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-[#F2EFE9]">
                      {player.totalBidSpent.toLocaleString("ja-JP")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#B0C0B8]">予想的中</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-[#F2EFE9]">
                      {player.predictionHits} 回
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#B0C0B8]">獲得札</dt>
                    <dd className="mt-0.5 font-medium tabular-nums text-[#F2EFE9]">
                      {player.cardCount ?? 0} 枚
                    </dd>
                  </div>
                </dl>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
