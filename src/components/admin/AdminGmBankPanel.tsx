"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Check,
  RotateCcw,
} from "lucide-react";
import type { RoomStatePayload } from "@/lib/game/types";
import { getRoundPrizeConfig } from "@/lib/game/defaults";
import { auctionTableLabel, CURRENCY_UNIT } from "@/lib/game/format";
import { Card, SectionHeading } from "@/components/ui/Primitives";

type BankTab = "grant" | "collect" | "payout";

interface CheckRecord {
  checked: boolean;
  amount: number;
}

type CheckStore = Record<string, CheckRecord>;

function storageKey(roomCode: string, round: number, tab: BankTab): string {
  return `dac_gm_bank_${roomCode.toUpperCase()}_R${round}_${tab}`;
}

function loadCheckStore(roomCode: string, round: number, tab: BankTab): CheckStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey(roomCode, round, tab));
    if (!raw) return {};
    return JSON.parse(raw) as CheckStore;
  } catch {
    return {};
  }
}

function saveCheckStore(
  roomCode: string,
  round: number,
  tab: BankTab,
  store: CheckStore
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storageKey(roomCode, round, tab),
      JSON.stringify(store)
    );
  } catch {
    // ignore
  }
}

export function AdminGmBankPanel({ state }: { state: RoomStatePayload }) {
  const currentRound = state.room.currentRound;
  const [selectedRound, setSelectedRound] = useState<number>(
    Math.max(1, currentRound)
  );
  const [activeTab, setActiveTab] = useState<BankTab>("collect");
  const [checks, setChecks] = useState<CheckStore>({});

  // フェーズ遷移に合わせて最も使う銀行タブへ自動フォーカス
  useEffect(() => {
    if (currentRound > 0) {
      setSelectedRound(currentRound);
    }
    if (state.room.status === "SETTLEMENT" || state.room.status === "FINISHED") {
      setActiveTab("payout");
    } else if (state.room.status === "AUCTION") {
      setActiveTab("collect");
    }
  }, [state.room.status, currentRound]);

  const effectiveRound = Math.max(
    1,
    Math.min(selectedRound, Math.max(1, currentRound))
  );

  useEffect(() => {
    setChecks(loadCheckStore(state.room.code, effectiveRound, activeTab));
  }, [state.room.code, effectiveRound, activeTab]);

  if (currentRound === 0) return null;

  const playerMap = new Map(state.players.map((p) => [p.playerId, p]));
  const roundAssignments = state.assignments.filter(
    (a) => a.roundNumber === effectiveRound
  );
  const roundPlayerIds = roundAssignments.map((a) => a.playerId);

  const roundCfg = getRoundPrizeConfig(state.room.settings, effectiveRound);
  const grantAmount =
    effectiveRound === 1
      ? state.room.settings.initialBalance
      : roundCfg.roundGrant;

  // 1. 開始支給リスト
  const grantRows = roundPlayerIds
    .map((pid) => {
      const p = playerMap.get(pid);
      return p
        ? {
            playerId: pid,
            name: p.name,
            amount: grantAmount,
            detail:
              effectiveRound === 1
                ? "初期資金（R1開始）"
                : `R${effectiveRound} 追加支給`,
          }
        : null;
    })
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  // 2. オークション回収リスト（確定済みスロットのプレイヤー別合計）
  const lockedRoundSlots = state.slots.filter(
    (s) =>
      s.roundNumber === effectiveRound &&
      s.status === "LOCKED" &&
      s.winnerPlayerId !== null
  );
  const collectByPlayer = new Map<
    string,
    { total: number; items: string[] }
  >();
  for (const s of lockedRoundSlots) {
    const pid = s.winnerPlayerId!;
    const entry = collectByPlayer.get(pid) ?? { total: 0, items: [] };
    entry.total += s.winningBid;
    entry.items.push(
      `${auctionTableLabel(s.auctionTableIndex)}#${s.slotIndex}: ${s.winningBid.toLocaleString("ja-JP")}`
    );
    collectByPlayer.set(pid, entry);
  }

  const collectRows = roundPlayerIds
    .map((pid) => {
      const p = playerMap.get(pid);
      if (!p) return null;
      const data = collectByPlayer.get(pid) ?? { total: 0, items: [] };
      return {
        playerId: pid,
        name: p.name,
        amount: data.total,
        detail:
          data.items.length > 0 ? data.items.join(" / ") : "落札支払なし",
      };
    })
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .sort((a, b) => b.amount - a.amount);

  // 3. 精算・賞金配布リスト（順位賞金＋還流ボーナス＋予想的中）
  const payoutRows = roundPlayerIds
    .map((pid) => {
      const p = playerMap.get(pid);
      if (!p) return null;
      const entries = state.ledgerEntries.filter(
        (e) => e.roundNumber === effectiveRound && e.playerId === pid
      );
      const rank = entries
        .filter((e) => e.entryType === "RANK_PRIZE")
        .reduce((s, e) => s + e.amount, 0);
      const pool = entries
        .filter((e) => e.entryType === "POOL_BONUS")
        .reduce((s, e) => s + e.amount, 0);
      const pred = entries
        .filter((e) => e.entryType === "PREDICTION_PRIZE")
        .reduce((s, e) => s + e.amount, 0);
      const total = rank + pool + pred;

      const parts: string[] = [];
      if (rank > 0) parts.push(`順位 ${rank.toLocaleString("ja-JP")}`);
      if (pool > 0) parts.push(`還流 ${pool.toLocaleString("ja-JP")}`);
      if (pred > 0) parts.push(`予想 ${pred.toLocaleString("ja-JP")}`);

      return {
        playerId: pid,
        name: p.name,
        amount: total,
        detail: parts.length > 0 ? parts.join(" ＋ ") : "受取なし",
      };
    })
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .sort((a, b) => b.amount - a.amount);

  const activeRows =
    activeTab === "grant"
      ? grantRows
      : activeTab === "collect"
        ? collectRows
        : payoutRows;

  const nonZeroRows = activeRows.filter((r) => r.amount > 0);
  const totalAmount = activeRows.reduce((sum, r) => sum + r.amount, 0);
  const completedCount = nonZeroRows.filter((r) => {
    const rec = checks[r.playerId];
    return Boolean(rec?.checked && rec.amount === r.amount);
  }).length;

  const toggleCheck = (playerId: string, amount: number) => {
    setChecks((prev) => {
      const existing = prev[playerId];
      const isCurrentlyValidChecked = Boolean(
        existing?.checked && existing.amount === amount
      );
      const next: CheckStore = {
        ...prev,
        [playerId]: {
          checked: !isCurrentlyValidChecked,
          amount,
        },
      };
      saveCheckStore(state.room.code, effectiveRound, activeTab, next);
      return next;
    });
  };

  const resetChecks = () => {
    saveCheckStore(state.room.code, effectiveRound, activeTab, {});
    setChecks({});
  };

  return (
    <Card accent>
      <SectionHeading
        title="GM銀行（物理札の回収・配布）"
        subtitle={`1,000 ${CURRENCY_UNIT}札のやり取り用チェックリスト（この端末に保存）`}
        right={
          <div className="flex items-center gap-1">
            {Array.from({ length: currentRound }, (_, i) => i + 1).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setSelectedRound(r)}
                className={`rounded-[4px] border px-2 py-1 text-xs tabular-nums cursor-pointer ${
                  effectiveRound === r
                    ? "border-[#C5A059] bg-[#C5A059]/20 text-[#C5A059]"
                    : "border-white/15 text-[#B0C0B8]"
                }`}
              >
                R{r}
              </button>
            ))}
          </div>
        }
      />

      {/* ラウンド開始時の追加支給リマインダー */}
      {effectiveRound >= 2 && roundCfg.roundGrant > 0 && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#C5A059]/12 px-3 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[#F2EFE9]">
            <Banknote
              className="h-4 w-4 shrink-0 text-[#C5A059]"
              strokeWidth={1.5}
            />
            R{effectiveRound} 開始追加支給：全員へ{" "}
            <strong className="tabular-nums text-[#C5A059]">
              {roundCfg.roundGrant.toLocaleString("ja-JP")}
            </strong>{" "}
            （1,000札 × {Math.floor(roundCfg.roundGrant / 1000)}枚）を配布
          </span>
          <button
            type="button"
            onClick={() => setActiveTab("grant")}
            className="shrink-0 text-[11px] font-medium text-[#C5A059] underline cursor-pointer"
          >
            配布リスト
          </button>
        </div>
      )}

      {/* タブ切替 */}
      <div className="mt-3 grid grid-cols-3 rounded-[6px] border border-white/15 bg-[#0A100E] p-1 text-xs">
        <button
          type="button"
          onClick={() => setActiveTab("grant")}
          className={`rounded-[4px] py-2 font-medium transition-colors cursor-pointer ${
            activeTab === "grant"
              ? "bg-[#C5A059] text-[#0B1410]"
              : "text-[#B0C0B8] hover:text-[#F2EFE9]"
          }`}
        >
          開始支給
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("collect")}
          className={`rounded-[4px] py-2 font-medium transition-colors cursor-pointer ${
            activeTab === "collect"
              ? "bg-[#C5A059] text-[#0B1410]"
              : "text-[#B0C0B8] hover:text-[#F2EFE9]"
          }`}
        >
          オークション回収
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("payout")}
          className={`rounded-[4px] py-2 font-medium transition-colors cursor-pointer ${
            activeTab === "payout"
              ? "bg-[#C5A059] text-[#0B1410]"
              : "text-[#B0C0B8] hover:text-[#F2EFE9]"
          }`}
        >
          精算・賞金配布
        </button>
      </div>

      {/* 合計サマリーバー */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-white/12 bg-[#0A100E] px-3 py-2 text-xs">
        <div>
          <span className="text-[#B0C0B8]">
            {activeTab === "collect" ? "回収完了: " : "配布完了: "}
          </span>
          <span className="font-semibold tabular-nums text-[#C5A059]">
            {completedCount} / {nonZeroRows.length} 名
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="tabular-nums text-[#F2EFE9]">
            合計{" "}
            <strong className="text-[#C5A059]">
              {totalAmount.toLocaleString("ja-JP")}
            </strong>{" "}
            <span className="text-[11px] text-[#B0C0B8]">
              （札 {Math.floor(totalAmount / 1000)}枚）
            </span>
          </span>
          <button
            type="button"
            onClick={resetChecks}
            title="チェックをリセット"
            className="inline-flex items-center gap-1 text-[11px] text-[#B0C0B8] hover:text-[#F2EFE9] cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
            リセット
          </button>
        </div>
      </div>

      {/* プレイヤー別チェックリスト */}
      <ul className="mt-2.5 divide-y divide-white/10">
        {activeRows.map((row) => {
          const rec = checks[row.playerId];
          const isChecked = Boolean(rec?.checked && rec.amount === row.amount);
          const amountChangedAfterCheck = Boolean(
            rec?.checked && rec.amount !== row.amount
          );
          const bills = Math.floor(row.amount / 1000);
          const isZero = row.amount === 0;

          return (
            <li key={row.playerId} className="py-2">
              <button
                type="button"
                disabled={isZero}
                onClick={() => toggleCheck(row.playerId, row.amount)}
                className={`flex w-full items-center justify-between gap-3 rounded-[6px] px-2.5 py-2 text-left transition-colors ${
                  isZero
                    ? "opacity-45 cursor-default"
                    : isChecked
                      ? "bg-[#C5A059]/10 opacity-65 cursor-pointer"
                      : "hover:bg-white/5 cursor-pointer"
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border ${
                      isChecked
                        ? "border-[#C5A059] bg-[#C5A059] text-[#0B1410]"
                        : "border-white/25 bg-[#0A100E]"
                    }`}
                  >
                    {isChecked && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`truncate text-sm font-medium ${
                        isChecked
                          ? "line-through text-[#B0C0B8]"
                          : "text-[#F2EFE9]"
                      }`}
                    >
                      {row.name}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#B0C0B8]">
                      {row.detail}
                    </div>
                    {amountChangedAfterCheck && (
                      <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-[#C25140]">
                        <AlertTriangle className="h-3 w-3" strokeWidth={1.5} />
                        金額変更あり（旧 {rec.amount.toLocaleString("ja-JP")} →
                        要再確認）
                      </div>
                    )}
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div
                    className={`text-sm font-semibold tabular-nums ${
                      isZero
                        ? "text-[#B0C0B8]"
                        : isChecked
                          ? "text-[#B0C0B8]"
                          : "text-[#C5A059]"
                    }`}
                  >
                    {row.amount.toLocaleString("ja-JP")}
                  </div>
                  {!isZero && (
                    <div className="text-[10px] tabular-nums text-[#B0C0B8]">
                      1,000札 × {bills}枚
                    </div>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
