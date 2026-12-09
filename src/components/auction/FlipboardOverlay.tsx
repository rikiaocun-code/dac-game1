"use client";

import React, { useEffect } from "react";
import { Minus, Plus, X } from "lucide-react";
import { CURRENCY_UNIT, formatNumber } from "@/lib/game/format";

interface FlipboardOverlayProps {
  open: boolean;
  onClose: () => void;
  playerName: string;
  tableLabel: string;
  amount: number;
  maxBalance: number;
  onChangeAmount: (next: number) => void;
}

/**
 * 対面フリップボード式 疑似横画面オーバーレイ
 * iOS Safari の画面回転ロックを回避するため CSS 90度回転 + safe-area パディングで構成。
 */
export function FlipboardOverlay({
  open,
  onClose,
  playerName,
  tableLabel,
  amount,
  maxBalance,
  onChangeAmount,
}: FlipboardOverlayProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  const safeMax = Math.max(0, maxBalance);

  const adjust = (delta: number) => {
    const next = Math.max(0, Math.min(safeMax, amount + delta));
    onChangeAmount(next);
  };

  return (
    <div
      className="flipboard-rotated-container"
      role="dialog"
      aria-modal="true"
      aria-label="入札金額フリップボード"
    >
      <div className="flex h-full w-full flex-col justify-between rounded-[8px] border border-[rgba(197,160,89,0.45)] bg-[#111715] px-5 py-3">
        {/* 上部バー：卓・プレイヤー名・閉じる */}
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-2">
          <div className="flex min-w-0 items-baseline gap-3">
            <span className="shrink-0 rounded-[4px] border border-[rgba(197,160,89,0.45)] px-2 py-0.5 text-xs font-medium text-[#C5A059]">
              {tableLabel}
            </span>
            <span className="truncate font-display text-lg font-semibold text-[#EFECE6]">
              {playerName}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <span className="text-xs tabular-nums text-[#9AAFA4]">
              上限 {formatNumber(safeMax)}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-white/20 bg-[#0D241B] px-3 text-xs font-medium text-[#EFECE6] hover:border-[#C5A059] cursor-pointer"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
              閉じる
            </button>
          </div>
        </div>

        {/* 中央特大表示：入札額 */}
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-2 text-center select-none">
          <div
            className={`font-display font-bold leading-none tabular-nums tracking-tight ${
              amount > 0 ? "text-[#C5A059]" : "text-[#EFECE6]"
            }`}
            style={{ fontSize: "clamp(3.2rem, 19vw, 6.75rem)" }}
          >
            {formatNumber(amount)}
          </div>
          <div className="mt-2 flex items-center gap-2 text-sm tracking-[0.2em] text-[#9AAFA4]">
            <span>{CURRENCY_UNIT}</span>
            {amount >= safeMax && safeMax > 0 && (
              <span className="rounded-[4px] border border-[rgba(197,160,89,0.45)] px-1.5 py-0.5 text-[10px] tracking-wider text-[#C5A059]">
                ALL IN
              </span>
            )}
          </div>
        </div>

        {/* 下部端：横持ちのまま即座に吊り上げできる控えめな増減ボタン */}
        <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
          <span className="text-[11px] text-[#9AAFA4]">
            横持ちのまま競り上げ調整
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={amount <= 0}
              onClick={() => adjust(-1000)}
              className="inline-flex h-10 items-center gap-1 rounded-[6px] border border-white/15 bg-[#0D241B]/90 px-3.5 text-xs font-medium tabular-nums text-[#9AAFA4] hover:border-white/30 hover:text-[#EFECE6] disabled:opacity-35 cursor-pointer"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
              1,000
            </button>
            <button
              type="button"
              disabled={amount >= safeMax}
              onClick={() => adjust(1000)}
              className="inline-flex h-10 items-center gap-1 rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#18382B] px-4 text-xs font-medium tabular-nums text-[#EFECE6] hover:bg-[#1F4636] disabled:opacity-35 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-[#C5A059]" strokeWidth={1.5} />
              1,000
            </button>
            <button
              type="button"
              disabled={amount >= safeMax}
              onClick={() => adjust(5000)}
              className="inline-flex h-10 items-center gap-1 rounded-[6px] border border-[rgba(197,160,89,0.55)] bg-[#18382B] px-4 text-xs font-medium tabular-nums text-[#C5A059] hover:bg-[#1F4636] disabled:opacity-35 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              5,000
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
