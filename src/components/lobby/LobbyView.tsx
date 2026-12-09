"use client";

import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, Users } from "lucide-react";
import type { RoomStatePayload } from "@/lib/game/types";
import { Button, Card, CurrencyAmount, SectionHeading } from "@/components/ui/Primitives";

interface LobbyViewProps {
  state: RoomStatePayload;
}

export function LobbyView({ state }: LobbyViewProps) {
  const [copied, setCopied] = useState(false);

  const inviteUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/r/${state.room.code}`
      : `/r/${state.room.code}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const activePlayers = state.players.filter((p) => p.isActive);

  return (
    <div className="space-y-4">
      <Card accent>
        <div className="flex flex-col items-center text-center">
          <span className="text-[11px] uppercase tracking-[0.22em] text-[#9AAFA4]">
            ROOM CODE
          </span>
          <div className="mt-1 font-mono text-4xl font-semibold tracking-[0.3em] text-[#C5A059] tabular-nums">
            {state.room.code}
          </div>

          <div className="mt-4 rounded-[6px] bg-[#EFECE6] p-3">
            <QRCodeSVG
              value={inviteUrl}
              size={148}
              bgColor="#EFECE6"
              fgColor="#0D241B"
              level="M"
            />
          </div>

          <div className="mt-3 w-full">
            <Button size="sm" variant="secondary" fullWidth onClick={handleCopy}>
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#C5A059]" strokeWidth={1.5} />
                  招待URLをコピーしました
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                  招待URLをコピー
                </>
              )}
            </Button>
          </div>
          <p className="mt-2.5 text-xs text-[#9AAFA4]">
            ホストがゲームを開始するまでこの画面でお待ちください
          </p>
        </div>
      </Card>

      <Card>
        <SectionHeading
          title="参加プレイヤー"
          subtitle="全員揃ったらホストが開始します"
          right={
            <span className="inline-flex items-center gap-1 text-xs tabular-nums text-[#C5A059]">
              <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
              {activePlayers.length}名
            </span>
          }
        />

        {state.players.length === 0 ? (
          <p className="mt-4 text-center text-xs text-[#9AAFA4]">
            参加者を待っています...
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-white/10">
            {state.players.map((p, idx) => {
              const isMe = p.playerId === state.viewer.playerId;
              return (
                <li
                  key={p.playerId}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-5 text-right text-xs tabular-nums text-[#9AAFA4]">
                      {idx + 1}.
                    </span>
                    <span
                      className={
                        isMe ? "font-semibold text-[#C5A059]" : "text-[#EFECE6]"
                      }
                    >
                      {p.name}
                    </span>
                    {isMe && (
                      <span className="rounded-[4px] border border-[rgba(197,160,89,0.4)] px-1.5 py-0.5 text-[10px] text-[#C5A059]">
                        あなた
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-[#9AAFA4]">
                    {p.isActive ? "待機中" : "非アクティブ"}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <SectionHeading title="この部屋のルール（概要）" />
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
          <div>
            <dt className="text-[#9AAFA4]">ラウンド数 / 卓数</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-[#EFECE6]">
              全{state.room.settings.totalRounds}R /{" "}
              {state.room.settings.tableCount}卓
            </dd>
          </div>
          <div>
            <dt className="text-[#9AAFA4]">最初の所持金</dt>
            <dd className="mt-0.5 font-medium text-[#EFECE6]">
              <CurrencyAmount
                amount={state.room.settings.initialBalance}
                className="justify-start"
              />
            </dd>
          </div>
          <div>
            <dt className="text-[#9AAFA4]">オークション方式</dt>
            <dd className="mt-0.5 font-medium text-[#EFECE6]">
              {state.room.settings.auctionMode === "FLIPBOARD"
                ? "対面フリップボード"
                : "一斉封印入札"}
            </dd>
          </div>
          <div>
            <dt className="text-[#9AAFA4]">持ち込み枚数公開</dt>
            <dd className="mt-0.5 font-medium text-[#EFECE6]">
              {state.room.settings.cardVisibility === "COUNT_ONLY"
                ? "枚数のみ公開"
                : "完全非公開"}
            </dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
