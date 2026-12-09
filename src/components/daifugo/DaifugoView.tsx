"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  EyeOff,
  Pencil,
  Save,
  Spade,
  Users,
} from "lucide-react";
import type { RoomStatePayload } from "@/lib/game/types";
import { auctionTableLabel, daifugoTableLabel } from "@/lib/game/format";
import {
  Button,
  Card,
  ErrorBanner,
  SectionHeading,
} from "@/components/ui/Primitives";

interface DaifugoViewProps {
  state: RoomStatePayload;
  sessionToken: string;
  onUpdated: () => Promise<void>;
}

export function DaifugoView({
  state,
  sessionToken,
  onUpdated,
}: DaifugoViewProps) {
  const currentRound = state.room.currentRound;
  const myPlayerId = state.viewer.playerId;

  const roundAssignments = state.assignments.filter(
    (a) => a.roundNumber === currentRound
  );
  const myAssignment = roundAssignments.find((a) => a.playerId === myPlayerId);
  const playerMap = new Map(state.players.map((p) => [p.playerId, p]));

  const myDaifugoTable = myAssignment?.daifugoTableIndex ?? null;

  // 要件修正 #5: is_active=false の途中離脱者も含め、卓に割り当てられた全員を対象とする
  const tableAssignments = myDaifugoTable
    ? roundAssignments.filter((a) => a.daifugoTableIndex === myDaifugoTable)
    : [];

  const allRanksSaved =
    tableAssignments.length > 0 &&
    tableAssignments.every((a) => a.daifugoRank !== null);

  const [ranksMap, setRanksMap] = useState<Record<string, number | null>>({});
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const serverSignature = tableAssignments
    .map((a) => `${a.playerId}:${a.daifugoRank ?? ""}`)
    .join("|");

  useEffect(() => {
    const next: Record<string, number | null> = {};
    for (const a of tableAssignments) {
      next[a.playerId] = a.daifugoRank;
    }
    setRanksMap(next);
    setEditing(!allRanksSaved);
    setError(null);
  }, [serverSignature, currentRound, myDaifugoTable]);

  // 全卓の入力進捗一覧
  const allTableIndices = Array.from(
    new Set(
      roundAssignments
        .map((a) => a.daifugoTableIndex)
        .filter((v): v is number => v !== null)
    )
  ).sort((a, b) => a - b);

  if (!myPlayerId || !myAssignment || !myDaifugoTable) {
    return (
      <Card accent>
        <SectionHeading
          title={`Round ${currentRound} — 大富豪対局`}
          subtitle="卓移動案内"
        />
        <p className="mt-3 text-xs text-[#B0C0B8]">
          このラウンドの大富豪卓には割り当てられていません。
        </p>
      </Card>
    );
  }

  const tableSize = tableAssignments.length;
  const rankChoices = Array.from({ length: tableSize }, (_, i) => i + 1);

  const handleSelectRank = (playerId: string, rank: number) => {
    setSavedMsg(null);
    setError(null);
    setRanksMap((prev) => {
      const next = { ...prev };
      // 他のプレイヤーが既に同じ順位を持っていれば解除して重複を防止
      for (const pid of Object.keys(next)) {
        if (pid !== playerId && next[pid] === rank) {
          next[pid] = null;
        }
      }
      next[playerId] = prev[playerId] === rank ? null : rank;
      return next;
    });
  };

  const assignedRankValues = tableAssignments
    .map((a) => ranksMap[a.playerId])
    .filter((v): v is number => typeof v === "number");
  const isComplete =
    assignedRankValues.length === tableSize &&
    new Set(assignedRankValues).size === tableSize;

  const handleSaveRanks = async () => {
    if (!isComplete) {
      setError(
        `卓メンバー全員（${tableSize}名）に 1位〜${tableSize}位 を重複なく割り当ててください。`
      );
      return;
    }

    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const res = await fetch(`/api/rooms/${state.room.code}/daifugo/ranks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-player-token": sessionToken,
        },
        body: JSON.stringify({
          roundNumber: currentRound,
          daifugoTableIndex: myDaifugoTable,
          ranks: tableAssignments.map((a) => ({
            playerId: a.playerId,
            rank: ranksMap[a.playerId] as number,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "着順の保存に失敗しました。");
      }
      await onUpdated();
      setEditing(false);
      setSavedMsg("着順を確定しました。全卓が揃うとホストが精算を実行します。");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "着順の保存に失敗しました。"
      );
    } finally {
      setSaving(false);
    }
  };

  const sortedForDisplay = [...tableAssignments].sort((a, b) => {
    const ra = a.daifugoRank ?? 999;
    const rb = b.daifugoRank ?? 999;
    return ra - rb;
  });

  return (
    <div className="space-y-4">
      {/* 移動先の大富豪卓 特大案内 */}
      <Card accent>
        <div className="flex flex-col items-center py-2 text-center">
          <span className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] text-[#B0C0B8]">
            <Spade className="h-3.5 w-3.5 text-[#C5A059]" strokeWidth={1.5} />
            ROUND {currentRound} · 移動先の大富豪卓
          </span>
          <div className="mt-1.5 font-display text-4xl font-bold tracking-wider text-[#C5A059]">
            {daifugoTableLabel(myDaifugoTable)}
          </div>
          <p className="mt-2 text-xs text-[#B0C0B8]">
            同卓メンバーと席についてトランプ対局を行ってください
          </p>
        </div>

        <div className="mt-3 border-t border-white/15 pt-3">
          <div className="mb-2 flex items-center justify-between text-xs text-[#B0C0B8]">
            <span className="inline-flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-[#C5A059]" strokeWidth={1.5} />
              同卓メンバー
            </span>
            <span className="tabular-nums">{tableSize} 名</span>
          </div>

          <ul className="divide-y divide-white/10">
            {sortedForDisplay.map((a) => {
              const p = playerMap.get(a.playerId);
              if (!p) return null;
              const isMe = p.playerId === myPlayerId;
              return (
                <li
                  key={a.playerId}
                  className="flex items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          isMe
                            ? "font-semibold text-[#C5A059]"
                            : "font-medium text-[#F2EFE9]"
                        }
                      >
                        {p.name}
                      </span>
                      <span className="rounded-[4px] border border-white/15 px-1.5 py-0.5 text-[10px] text-[#B0C0B8]">
                        元 {auctionTableLabel(a.auctionTableIndex)}
                      </span>
                      {!p.isActive && (
                        <span className="rounded-[4px] border border-[#C25140]/50 px-1.5 py-0.5 text-[10px] text-[#C25140]">
                          離脱
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-xs text-[#B0C0B8]">
                    {p.cardCount === null ? (
                      <span className="inline-flex items-center gap-1">
                        <EyeOff className="h-3 w-3" strokeWidth={1.5} />
                        枚数非公開
                      </span>
                    ) : (
                      <span className="tabular-nums text-[#F2EFE9]">
                        持込 {p.cardCount} 枚
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </Card>

      {/* 卓内フリー書記：大富豪着順入力 */}
      <Card>
        <SectionHeading
          title={`${daifugoTableLabel(myDaifugoTable)} の着順入力`}
          subtitle="対局が終わったら卓内の誰でも着順（1位〜最下位）を記録できます"
          right={
            allRanksSaved ? (
              <span className="inline-flex items-center gap-1 text-xs text-[#C5A059]">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                確定済
              </span>
            ) : (
              <span className="text-xs text-[#B0C0B8]">未入力</span>
            )
          }
        />

        {allRanksSaved && !editing ? (
          <div className="mt-4 space-y-3">
            <ul className="divide-y divide-white/10 rounded-[6px] border border-[rgba(197,160,89,0.35)] bg-[#0A100E] px-3.5">
              {sortedForDisplay.map((a) => {
                const p = playerMap.get(a.playerId);
                return (
                  <li
                    key={a.playerId}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-9 font-semibold tabular-nums ${
                          a.daifugoRank === 1
                            ? "text-[#C5A059]"
                            : "text-[#B0C0B8]"
                        }`}
                      >
                        {a.daifugoRank}位
                      </span>
                      <span className="text-[#F2EFE9]">{p?.name ?? "不明"}</span>
                    </div>
                    {!p?.isActive && (
                      <span className="text-[10px] text-[#C25140]">離脱</span>
                    )}
                  </li>
                );
              })}
            </ul>

            {savedMsg && (
              <div className="rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#C5A059]/12 px-3 py-2 text-xs text-[#C5A059]">
                {savedMsg}
              </div>
            )}

            <Button
              variant="secondary"
              fullWidth
              onClick={() => setEditing(true)}
            >
              <Pencil className="h-4 w-4" strokeWidth={1.5} />
              順位を修正する
            </Button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="text-[11px] text-[#B0C0B8]">
              ※ 離脱中メンバーがいる場合は最下位等を含め、全員（{tableSize}名）に順位を設定してください。
            </p>

            <div className="space-y-2.5">
              {tableAssignments.map((a) => {
                const p = playerMap.get(a.playerId);
                if (!p) return null;
                const selectedRank = ranksMap[a.playerId] ?? null;

                return (
                  <div
                    key={a.playerId}
                    className="rounded-[6px] border border-white/15 bg-[#161E1B] p-3"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[#F2EFE9]">
                          {p.name}
                        </span>
                        {!p.isActive && (
                          <span className="text-[10px] text-[#C25140]">
                            離脱（順位必須）
                          </span>
                        )}
                      </div>
                      <span className="text-xs tabular-nums text-[#C5A059]">
                        {selectedRank ? `${selectedRank}位` : "未選択"}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5">
                      {rankChoices.map((r) => {
                        const active = selectedRank === r;
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() => handleSelectRank(a.playerId, r)}
                            className={`h-9 rounded-[6px] border text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                              active
                                ? "border-[#C5A059] bg-[#C5A059] text-[#0B1410] font-semibold"
                                : "border-white/15 bg-[#0A100E] text-[#B0C0B8] hover:border-white/30 hover:text-[#F2EFE9]"
                            }`}
                          >
                            {r}位
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <ErrorBanner message={error} />

            <div className="flex gap-2 pt-1">
              {allRanksSaved && (
                <Button
                  variant="ghost"
                  fullWidth
                  disabled={saving}
                  onClick={() => setEditing(false)}
                >
                  キャンセル
                </Button>
              )}
              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={saving || !isComplete}
                onClick={handleSaveRanks}
              >
                <Save className="h-4 w-4" strokeWidth={1.5} />
                {saving ? "保存中..." : "この卓の着順を確定"}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* 全卓の着順入力状況 */}
      <Card>
        <SectionHeading title="全卓の入力状況" />
        <div className="mt-3 grid grid-cols-3 gap-2">
          {allTableIndices.map((tIdx) => {
            const members = roundAssignments.filter(
              (a) => a.daifugoTableIndex === tIdx
            );
            const done =
              members.length > 0 && members.every((m) => m.daifugoRank !== null);
            return (
              <div
                key={tIdx}
                className={`rounded-[6px] border px-2.5 py-2 text-center text-xs ${
                  done
                    ? "border-[rgba(197,160,89,0.45)] bg-[#C5A059]/12 text-[#C5A059]"
                    : "border-white/15 bg-[#0A100E] text-[#B0C0B8]"
                }`}
              >
                <div className="font-medium">{daifugoTableLabel(tIdx)}</div>
                <div className="mt-0.5 text-[10px]">
                  {done ? "確定済み" : "対局中"}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
