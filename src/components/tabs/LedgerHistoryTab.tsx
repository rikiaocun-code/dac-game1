"use client";

import React from "react";
import { AlertTriangle } from "lucide-react";
import type { RoomStatePayload } from "@/lib/game/types";
import { entryTypeLabel } from "@/lib/game/format";
import { Card, CurrencyAmount, SectionHeading } from "@/components/ui/Primitives";

export function LedgerHistoryTab({ state }: { state: RoomStatePayload }) {
  const me = state.players.find((p) => p.playerId === state.viewer.playerId);
  const myEntries = state.ledgerEntries.filter(
    (e) => e.playerId === state.viewer.playerId
  );

  return (
    <div className="space-y-4">
      <Card accent>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs text-[#9AAFA4]">いま持っている残高</div>
            <div
              className={`mt-1 font-display text-2xl sm:text-3xl font-semibold ${
                (me?.balance ?? 0) < 0 ? "text-[#B84A39]" : "text-[#C5A059]"
              }`}
            >
              <CurrencyAmount
                amount={me?.balance ?? 0}
                className="justify-start"
                unitClassName="text-xs"
              />
            </div>
            {(me?.balance ?? 0) < 0 && (
              <div className="mt-1 inline-flex items-center gap-1 text-xs text-[#B84A39]">
                <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
                ホストの修正により残高がマイナスです
              </div>
            )}
          </div>
          <div className="shrink-0 text-right">
            <div className="text-xs text-[#9AAFA4]">持ち込みカード</div>
            <div className="mt-1 text-xl font-semibold tabular-nums text-[#EFECE6]">
              {me?.cardCount ?? 0} <span className="text-xs font-normal text-[#9AAFA4]">枚</span>
            </div>
          </div>
        </div>
      </Card>

      <Card>
        <SectionHeading
          title="お金の履歴（明細）"
          subtitle="落札の支払いや獲得した賞金が自動で記録されます"
        />

        {myEntries.length === 0 ? (
          <p className="mt-4 py-6 text-center text-xs text-[#9AAFA4]">
            まだお金のやり取りはありません。
          </p>
        ) : (
          <ul className="mt-2 divide-y divide-white/10">
            {myEntries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded-[4px] border border-white/15 px-1.5 py-0.5 text-[10px] text-[#9AAFA4]">
                      {entryTypeLabel(entry.entryType)}
                    </span>
                    {entry.roundNumber > 0 && (
                      <span className="text-[11px] tabular-nums text-[#9AAFA4]">
                        R{entry.roundNumber}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-xs text-[#EFECE6]">
                    {entry.note || entryTypeLabel(entry.entryType)}
                  </div>
                </div>
                <div
                  className={`shrink-0 text-sm font-medium ${
                    entry.amount > 0
                      ? "text-[#C5A059]"
                      : entry.amount < 0
                        ? "text-[#B84A39]"
                        : "text-[#9AAFA4]"
                  }`}
                >
                  <CurrencyAmount amount={entry.amount} signed stacked />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
