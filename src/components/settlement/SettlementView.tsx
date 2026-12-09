"use client";

import React from "react";
import { Check, EyeOff, Trophy, X } from "lucide-react";
import type { RoomStatePayload } from "@/lib/game/types";
import { auctionTableLabel, daifugoTableLabel } from "@/lib/game/format";
import {
  Card,
  CurrencyAmount,
  SectionHeading,
} from "@/components/ui/Primitives";

export function SettlementView({ state }: { state: RoomStatePayload }) {
  const currentRound = state.room.currentRound;
  const myPlayerId = state.viewer.playerId;
  const playerMap = new Map(state.players.map((p) => [p.playerId, p]));
  const me = myPlayerId ? playerMap.get(myPlayerId) : null;

  const roundAssignments = state.assignments.filter(
    (a) => a.roundNumber === currentRound
  );
  const myAssignment = roundAssignments.find((a) => a.playerId === myPlayerId);

  const myRoundLedger = state.ledgerEntries.filter(
    (e) => e.playerId === myPlayerId && e.roundNumber === currentRound
  );
  const rankPrize = myRoundLedger
    .filter((e) => e.entryType === "RANK_PRIZE")
    .reduce((sum, e) => sum + e.amount, 0);
  const poolBonus = myRoundLedger
    .filter((e) => e.entryType === "POOL_BONUS")
    .reduce((sum, e) => sum + e.amount, 0);
  const predictionPrize = myRoundLedger
    .filter((e) => e.entryType === "PREDICTION_PRIZE")
    .reduce((sum, e) => sum + e.amount, 0);
  const auctionSpent = myRoundLedger
    .filter((e) => e.entryType === "AUCTION_BID")
    .reduce((sum, e) => sum + e.amount, 0); // 負数
  const roundGrant = myRoundLedger
    .filter((e) => e.entryType === "ROUND_GRANT")
    .reduce((sum, e) => sum + e.amount, 0);

  const roundPayoutTotal = rankPrize + poolBonus + predictionPrize;
  const roundNetDelta = roundPayoutTotal + auctionSpent + roundGrant;

  const poolSummary = state.roundPoolSummaries[currentRound] ?? {
    totalBids: 0,
    totalReturnPool: 0,
  };

  // 大富豪卓ごとの結果
  const daifugoTables = Array.from(
    new Set(
      roundAssignments
        .map((a) => a.daifugoTableIndex)
        .filter((v): v is number => v !== null)
    )
  ).sort((a, b) => a - b);

  // 1位になったプレイヤー集合 & 元オークション卓別の1位人数
  const winnerPlayerSet = new Set(
    roundAssignments.filter((a) => a.daifugoRank === 1).map((a) => a.playerId)
  );
  const auctionTableWinnerCounts = new Map<number, number>();
  for (const a of roundAssignments) {
    if (a.daifugoRank === 1) {
      auctionTableWinnerCounts.set(
        a.auctionTableIndex,
        (auctionTableWinnerCounts.get(a.auctionTableIndex) ?? 0) + 1
      );
    }
  }

  const assignmentByPlayer = new Map(
    roundAssignments.map((a) => [a.playerId, a])
  );

  const roundPredictions = state.revealedPredictions.filter(
    (p) => p.roundNumber === currentRound
  );

  // 暫定ランキング（同率順位対応）
  const sortedStandings = [...state.players].sort((a, b) => {
    if (b.balance !== a.balance) return b.balance - a.balance;
    return b.totalPrizeWon - a.totalPrizeWon;
  });

  let currentRank = 1;
  const rankedStandings = sortedStandings.map((p, idx) => {
    if (idx > 0 && p.balance < sortedStandings[idx - 1].balance) {
      currentRank = idx + 1;
    }
    return { player: p, rank: currentRank };
  });

  return (
    <div className="space-y-4">
      {/* 自分の今ラウンド精算サマリー */}
      {me && (
        <Card accent>
          <SectionHeading
            title={`Round ${currentRound} 精算結果`}
            subtitle={
              myAssignment?.daifugoTableIndex && myAssignment?.daifugoRank
                ? `${daifugoTableLabel(myAssignment.daifugoTableIndex)} · ${myAssignment.daifugoRank}位`
                : "ラウンド精算完了"
            }
            right={
              <span className="text-xs font-medium text-[#C5A059]">
                受取合計 <CurrencyAmount amount={roundPayoutTotal} />
              </span>
            }
          />

          <dl className="mt-3 divide-y divide-white/10 text-xs">
            {roundGrant > 0 && (
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#B0C0B8]">ラウンド開始支給</dt>
                <dd className="text-[#F2EFE9]">
                  <CurrencyAmount amount={roundGrant} signed />
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#B0C0B8]">オークション落札支払</dt>
              <dd
                className={
                  auctionSpent < 0 ? "text-[#C25140]" : "text-[#B0C0B8]"
                }
              >
                <CurrencyAmount amount={auctionSpent} signed />
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#B0C0B8]">大富豪 順位賞金</dt>
              <dd
                className={rankPrize > 0 ? "text-[#C5A059]" : "text-[#B0C0B8]"}
              >
                <CurrencyAmount amount={rankPrize} signed />
              </dd>
            </div>
            {state.room.settings.poolReturnRate > 0 && (
              <div className="flex items-center justify-between py-2">
                <dt className="text-[#B0C0B8]">
                  還流プールボーナス（{state.room.settings.poolReturnRate}%）
                </dt>
                <dd
                  className={
                    poolBonus > 0 ? "text-[#C5A059]" : "text-[#B0C0B8]"
                  }
                >
                  <CurrencyAmount amount={poolBonus} signed />
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between py-2">
              <dt className="text-[#B0C0B8]">1位予想 報酬</dt>
              <dd
                className={
                  predictionPrize > 0 ? "text-[#C5A059]" : "text-[#B0C0B8]"
                }
              >
                <CurrencyAmount amount={predictionPrize} signed />
              </dd>
            </div>
            <div className="flex items-center justify-between pt-3 text-sm font-semibold">
              <dt className="text-[#F2EFE9]">今ラウンド収支</dt>
              <dd
                className={
                  roundNetDelta > 0
                    ? "text-[#C5A059]"
                    : roundNetDelta < 0
                      ? "text-[#C25140]"
                      : "text-[#F2EFE9]"
                }
              >
                <CurrencyAmount amount={roundNetDelta} signed />
              </dd>
            </div>
          </dl>

          {state.room.settings.poolReturnRate > 0 && (
            <div className="mt-3 rounded-[6px] border border-white/10 bg-[#0A100E] px-3 py-2 text-[11px] text-[#B0C0B8]">
              全卓総落札額 {poolSummary.totalBids.toLocaleString("ja-JP")} ×{" "}
              {state.room.settings.poolReturnRate}% ＝ 総還流プール{" "}
              <span className="tabular-nums text-[#C5A059]">
                {poolSummary.totalReturnPool.toLocaleString("ja-JP")}
              </span>
              （各卓均等割・1,000単位切り捨て按分）
            </div>
          )}
        </Card>
      )}

      {/* 大富豪 全卓の着順結果 */}
      <Card>
        <SectionHeading title={`Round ${currentRound} 大富豪結果`} />
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {daifugoTables.map((tIdx) => {
            const members = roundAssignments
              .filter((a) => a.daifugoTableIndex === tIdx)
              .sort((a, b) => (a.daifugoRank ?? 99) - (b.daifugoRank ?? 99));
            return (
              <div
                key={tIdx}
                className="rounded-[6px] border border-white/10 bg-[#0A100E] p-3"
              >
                <div className="mb-2 border-b border-white/10 pb-1 font-display text-xs font-semibold text-[#C5A059]">
                  {daifugoTableLabel(tIdx)}
                </div>
                <ul className="space-y-1.5 text-xs">
                  {members.map((m) => {
                    const p = playerMap.get(m.playerId);
                    return (
                      <li
                        key={m.playerId}
                        className="flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-6 tabular-nums font-semibold ${
                              m.daifugoRank === 1
                                ? "text-[#C5A059]"
                                : "text-[#B0C0B8]"
                            }`}
                          >
                            {m.daifugoRank}位
                          </span>
                          <span className="truncate text-[#F2EFE9]">
                            {p?.name ?? "不明"}
                          </span>
                        </div>
                        <span className="shrink-0 text-[10px] text-[#B0C0B8]">
                          元{auctionTableLabel(m.auctionTableIndex)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 全員の1位予想 公開 */}
      <Card>
        <SectionHeading
          title="1位予想の開票結果"
          subtitle="全員の秘密投票と的中結果"
        />
        {roundPredictions.length === 0 ? (
          <p className="mt-3 text-xs text-[#B0C0B8]">
            このラウンドの投票記録はありません。
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-white/10">
            {roundPredictions.map((pred) => {
              const voter = playerMap.get(pred.voterPlayerId);
              const voterAssign = assignmentByPlayer.get(pred.voterPlayerId);
              const target = pred.targetPlayerId
                ? playerMap.get(pred.targetPlayerId)
                : null;

              const isHit = pred.isNoneSelected
                ? (auctionTableWinnerCounts.get(
                    voterAssign?.auctionTableIndex ?? -1
                  ) ?? 0) === 0
                : Boolean(
                    pred.targetPlayerId &&
                      winnerPlayerSet.has(pred.targetPlayerId)
                  );

              return (
                <li
                  key={pred.id}
                  className="flex items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-[#F2EFE9]">
                      {voter?.name ?? "不明"}
                    </span>
                    <span className="mx-1.5 text-[#B0C0B8]">→</span>
                    <span className="text-[#C5A059]">
                      {pred.isNoneSelected
                        ? "該当なし"
                        : (target?.name ?? "不明")}
                    </span>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${
                      isHit
                        ? "border-[#C5A059] bg-[#C5A059]/18 text-[#C5A059]"
                        : "border-white/15 text-[#B0C0B8]"
                    }`}
                  >
                    {isHit ? (
                      <>
                        <Check className="h-3 w-3" strokeWidth={2} />
                        的中
                      </>
                    ) : (
                      <>
                        <X className="h-3 w-3" strokeWidth={1.5} />
                        ハズレ
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* 暫定ランキング */}
      <Card>
        <SectionHeading
          title="暫定ランキング"
          subtitle={
            currentRound < state.room.settings.totalRounds
              ? "ホストが次ラウンドへ進めるまでお待ちください"
              : "全ラウンド終了・ホストが最終結果を発表します"
          }
          right={
            <Trophy className="h-4 w-4 text-[#C5A059]" strokeWidth={1.5} />
          }
        />
        <ul className="mt-2 divide-y divide-white/10">
          {rankedStandings.map(({ player, rank }) => {
            const isMe = player.playerId === myPlayerId;
            return (
              <li
                key={player.playerId}
                className="flex items-center justify-between gap-2 py-2.5 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`w-7 text-right font-semibold tabular-nums ${
                      rank === 1 ? "text-[#C5A059]" : "text-[#B0C0B8]"
                    }`}
                  >
                    {rank}位
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`truncate ${
                        isMe
                          ? "font-semibold text-[#C5A059]"
                          : "text-[#F2EFE9]"
                      }`}
                    >
                      {player.name}
                    </div>
                    <div className="text-[10px] text-[#B0C0B8]">
                      {player.cardCount === null ? (
                        <span className="inline-flex items-center gap-0.5">
                          <EyeOff className="h-2.5 w-2.5" strokeWidth={1.5} />
                          枚数非公開
                        </span>
                      ) : (
                        <span className="tabular-nums">
                          持込 {player.cardCount} 枚
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div
                  className={`shrink-0 font-semibold ${
                    player.balance < 0
                      ? "text-[#C25140]"
                      : rank === 1
                        ? "text-[#C5A059]"
                        : "text-[#F2EFE9]"
                  }`}
                >
                  <CurrencyAmount amount={player.balance} stacked />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
