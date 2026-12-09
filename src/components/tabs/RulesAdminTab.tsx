"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { LogOut, ShieldCheck } from "lucide-react";
import type { RoomStatePayload } from "@/lib/game/types";
import { getRoundPrizeConfig } from "@/lib/game/defaults";
import { Button, Card, CurrencyAmount, SectionHeading } from "@/components/ui/Primitives";

interface RulesAdminTabProps {
  state: RoomStatePayload;
  onSwitchPlayer: () => void;
}

export function RulesAdminTab({ state, onSwitchPlayer }: RulesAdminTabProps) {
  const router = useRouter();
  const { settings } = state.room;
  const activeRound = Math.max(1, state.room.currentRound);
  const prizeCfg = getRoundPrizeConfig(settings, activeRound);

  return (
    <div className="space-y-4">
      <Card>
        <SectionHeading
          title="この部屋のルール"
          subtitle={`ルームコード: ${state.room.code}`}
        />
        <dl className="mt-3 divide-y divide-white/10 text-xs">
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[#9AAFA4]">総ラウンド数</dt>
            <dd className="tabular-nums text-[#EFECE6]">
              全 {settings.totalRounds} ラウンド
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[#9AAFA4]">卓数 / 出品枚数</dt>
            <dd className="tabular-nums text-[#EFECE6]">
              {settings.tableCount} 卓 / 各卓 {settings.slotsPerTable} スロット
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[#9AAFA4]">最初の所持金</dt>
            <dd className="text-[#EFECE6]">
              <CurrencyAmount amount={settings.initialBalance} />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[#9AAFA4]">R2以降の追加支給</dt>
            <dd className="text-[#EFECE6]">
              <CurrencyAmount amount={prizeCfg.roundGrant} />
            </dd>
          </div>
          <div className="flex items-start justify-between gap-3 py-2.5">
            <dt className="shrink-0 text-[#9AAFA4]">順位賞金（1〜5位）</dt>
            <dd className="text-right tabular-nums text-[#EFECE6]">
              {prizeCfg.rankPrizes
                .map((v) => v.toLocaleString("ja-JP"))
                .join(" / ")}
              <span className="block text-[10px] text-[#9AAFA4]">
                単位: でんたトーくん
              </span>
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[#9AAFA4]">1位予想の的中報酬</dt>
            <dd className="text-[#EFECE6]">
              <CurrencyAmount amount={prizeCfg.predictionReward} />
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[#9AAFA4]">落札額の賞金プール還流率</dt>
            <dd className="tabular-nums text-[#C5A059]">
              {settings.poolReturnRate}%
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[#9AAFA4]">オークション方式</dt>
            <dd className="text-[#EFECE6]">
              {settings.auctionMode === "FLIPBOARD"
                ? "対面フリップボード式"
                : "アプリ内一斉封印入札式"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2 py-2.5">
            <dt className="text-[#9AAFA4]">持ち込みカード枚数</dt>
            <dd className="text-[#EFECE6]">
              {settings.cardVisibility === "COUNT_ONLY"
                ? "枚数のみ公開"
                : "完全非公開"}
            </dd>
          </div>
        </dl>
      </Card>

      <Card>
        <SectionHeading
          title="プレイヤー切替・退出"
          subtitle="別プレイヤーとして入り直す場合はこちら"
        />
        <div className="mt-3">
          <Button variant="ghost" fullWidth onClick={onSwitchPlayer}>
            <LogOut className="h-4 w-4" strokeWidth={1.5} />
            この端末の接続を解除する
          </Button>
        </div>
      </Card>

      {/* ホスト管理画面への導線は一般プレイヤーの誤タップ防止のため最下部に控えめに配置 */}
      <div className="pt-4 pb-2 text-center">
        <button
          type="button"
          onClick={() => router.push(`/r/${state.room.code}/admin`)}
          className="inline-flex items-center gap-1.5 rounded-[6px] border border-white/10 px-3.5 py-2 text-xs text-[#9AAFA4] hover:border-[rgba(197,160,89,0.35)] hover:text-[#EFECE6] cursor-pointer"
        >
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
          進行ホスト用：管理画面へログイン
        </button>
      </div>
    </div>
  );
}
