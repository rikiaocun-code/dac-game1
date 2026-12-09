"use client";

import React from "react";
import { Compass, LayoutGrid, ReceiptText, SlidersHorizontal } from "lucide-react";

export type PlayerNavTab = "progress" | "tables" | "ledger" | "rules";

interface FloatingNavProps {
  activeTab: PlayerNavTab;
  onSelect: (tab: PlayerNavTab) => void;
}

const NAV_ITEMS: Array<{
  id: PlayerNavTab;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}> = [
  { id: "progress", label: "進行", Icon: Compass },
  { id: "tables", label: "卓状況", Icon: LayoutGrid },
  { id: "ledger", label: "残高履歴", Icon: ReceiptText },
  { id: "rules", label: "ルール・管理", Icon: SlidersHorizontal },
];

export function FloatingNav({ activeTab, onSelect }: FloatingNavProps) {
  return (
    <nav
      aria-label="メインナビゲーション"
      className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-32px)] max-w-[420px] -translate-x-1/2"
      style={{
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      <div className="floating-nav-pill grid grid-cols-4 rounded-full p-1.5">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-full py-2 text-[11px] font-medium transition-colors cursor-pointer ${
                isActive
                  ? "bg-[#C5A059]/18 text-[#C5A059]"
                  : "text-[#9AAFA4] hover:text-[#EFECE6]"
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={1.5} />
              <span className="leading-none">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
