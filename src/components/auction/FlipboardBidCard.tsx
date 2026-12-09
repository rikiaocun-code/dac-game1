"use client";

import React, { useEffect, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { CURRENCY_UNIT } from "@/lib/game/format";
import { FlipboardOverlay } from "@/components/auction/FlipboardOverlay";
import {
  Button,
  Card,
  CurrencyAmount,
  SectionHeading,
} from "@/components/ui/Primitives";

interface FlipboardBidCardProps {
  playerName: string;
  tableLabel: string;
  maxBalance: number;
}

export function FlipboardBidCard({
  playerName,
  tableLabel,
  maxBalance,
}: FlipboardBidCardProps) {
  const safeMax = Math.floor(Math.max(0, maxBalance) / 1000) * 1000;
  const [bidAmount, setBidAmount] = useState(0);
  const [overlayOpen, setOverlayOpen] = useState(false);

  // 残高減少時に自動で上限（1,000単位）へ丸める
  useEffect(() => {
    setBidAmount((prev) =>
      Math.floor(Math.min(prev, safeMax) / 1000) * 1000
    );
  }, [safeMax]);

  const setClamped = (val: number) => {
    const clamped = Math.max(0, Math.min(safeMax, Math.floor(val)));
    setBidAmount(clamped);
  };

  const snapToThousand = (val: number) => {
    const snapped = Math.floor(Math.max(0, Math.min(safeMax, val)) / 1000) * 1000;
    setBidAmount(snapped);
    return snapped;
  };

  return (
    <>
      <Card accent>
        <div className="mb-2">
          <span className="inline-block rounded-[4px] border border-[rgba(197,160,89,0.5)] bg-[#C5A059]/15 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[#C5A059]">
            STEP 1｜全員：金額を提示
          </span>
        </div>
        <SectionHeading
          title="入札フリップボード"
          subtitle="金額を決めて横画面で一斉提示します"
          right={
            <div className="text-right text-[11px] text-[#B0C0B8]">
              上限{" "}
              <span className="font-medium tabular-nums text-[#F2EFE9]">
                {safeMax.toLocaleString("ja-JP")}
              </span>
            </div>
          }
        />

        <div className="mt-4 space-y-3">
          {/* 金額直接入力 */}
          <div className="rounded-[6px] border border-[rgba(197,160,89,0.28)] bg-[#0D241B] px-3.5 py-2.5">
            <label
              htmlFor="flipboard-bid-input"
              className="block text-[11px] text-[#9AAFA4]"
            >
              提示する入札額（{CURRENCY_UNIT}）
            </label>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <input
                id="flipboard-bid-input"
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
                onBlur={() => snapToThousand(bidAmount)}
                className="w-full bg-transparent font-display text-3xl font-semibold tabular-nums text-[#C5A059] focus:outline-none"
              />
              <span className="shrink-0 text-xs text-[#9AAFA4]">
                {CURRENCY_UNIT}
              </span>
            </div>
          </div>

          {/* クイック増減ボタン */}
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => setClamped(0)}
              className="h-10 rounded-[6px] border border-white/15 bg-[#0D241B] text-xs font-medium text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              disabled={bidAmount <= 0}
              onClick={() => setClamped(bidAmount - 1000)}
              className="inline-flex h-10 items-center justify-center gap-0.5 rounded-[6px] border border-white/15 bg-[#0D241B] text-xs font-medium tabular-nums text-[#9AAFA4] hover:text-[#EFECE6] disabled:opacity-35 cursor-pointer"
            >
              <Minus className="h-3 w-3" strokeWidth={1.5} />
              1k
            </button>
            <button
              type="button"
              disabled={bidAmount >= safeMax}
              onClick={() => setClamped(bidAmount + 1000)}
              className="inline-flex h-10 items-center justify-center gap-0.5 rounded-[6px] border border-[rgba(197,160,89,0.3)] bg-[#18382B] text-xs font-medium tabular-nums text-[#EFECE6] hover:bg-[#1F4636] disabled:opacity-35 cursor-pointer"
            >
              <Plus className="h-3 w-3 text-[#C5A059]" strokeWidth={1.5} />
              1k
            </button>
            <button
              type="button"
              disabled={bidAmount >= safeMax}
              onClick={() => setClamped(bidAmount + 5000)}
              className="inline-flex h-10 items-center justify-center gap-0.5 rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#18382B] text-xs font-medium tabular-nums text-[#C5A059] hover:bg-[#1F4636] disabled:opacity-35 cursor-pointer"
            >
              <Plus className="h-3 w-3" strokeWidth={1.5} />
              5k
            </button>
            <button
              type="button"
              disabled={safeMax <= 0}
              onClick={() => setClamped(safeMax)}
              className="h-10 rounded-[6px] border border-[rgba(197,160,89,0.45)] bg-[#C5A059]/15 text-[11px] font-semibold text-[#C5A059] hover:bg-[#C5A059]/25 disabled:opacity-35 cursor-pointer"
            >
              ALL IN
            </button>
          </div>

          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => {
              snapToThousand(bidAmount);
              setOverlayOpen(true);
            }}
          >
            <Maximize2 className="h-4 w-4" strokeWidth={1.5} />
            決定して提示（横画面フリップ）
          </Button>

          <div className="flex items-center justify-between text-[11px] text-[#9AAFA4]">
            <span>現在の残高</span>
            <CurrencyAmount amount={maxBalance} />
          </div>
        </div>
      </Card>

      <FlipboardOverlay
        open={overlayOpen}
        onClose={() => setOverlayOpen(false)}
        playerName={playerName}
        tableLabel={tableLabel}
        amount={bidAmount}
        maxBalance={safeMax}
        onChangeAmount={setClamped}
      />
    </>
  );
}
