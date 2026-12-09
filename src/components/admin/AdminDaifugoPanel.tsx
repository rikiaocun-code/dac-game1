"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Save } from "lucide-react";
import type { RoomStatePayload, RoundAssignment } from "@/lib/game/types";
import { daifugoTableLabel } from "@/lib/game/format";
import {
  Button,
  Card,
  ErrorBanner,
  SectionHeading,
} from "@/components/ui/Primitives";

interface AdminDaifugoPanelProps {
  state: RoomStatePayload;
  onUpdated: () => Promise<void>;
}

function TableRankEditorCard({
  roomCode,
  roundNumber,
  tableIndex,
  members,
  playerMap,
  onUpdated,
}: {
  roomCode: string;
  roundNumber: number;
  tableIndex: number;
  members: RoundAssignment[];
  playerMap: Map<string, { name: string; isActive: boolean }>;
  onUpdated: () => Promise<void>;
}) {
  const [ranksMap, setRanksMap] = useState<Record<string, number | null>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const signature = members
    .map((m) => `${m.playerId}:${m.daifugoRank ?? ""}`)
    .join("|");

  useEffect(() => {
    const init: Record<string, number | null> = {};
    for (const m of members) {
      init[m.playerId] = m.daifugoRank;
    }
    setRanksMap(init);
    setError(null);
  }, [signature, roundNumber, tableIndex]);

  const tableSize = members.length;
  const choices = Array.from({ length: tableSize }, (_, i) => i + 1);
  const allSaved = members.every((m) => m.daifugoRank !== null);

  const selectedVals = members
    .map((m) => ranksMap[m.playerId])
    .filter((v): v is number => typeof v === "number");
  const isComplete =
    selectedVals.length === tableSize && new Set(selectedVals).size === tableSize;

  const selectRank = (playerId: string, rank: number) => {
    setSavedNotice(false);
    setError(null);
    setRanksMap((prev) => {
      const next = { ...prev };
      for (const pid of Object.keys(next)) {
        if (pid !== playerId && next[pid] === rank) {
          next[pid] = null;
        }
      }
      next[playerId] = prev[playerId] === rank ? null : rank;
      return next;
    });
  };

  const handleSave = async () => {
    if (!isComplete) {
      setError(`全員（${tableSize}名）に 1位〜${tableSize}位 を設定してください。`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${roomCode}/daifugo/ranks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roundNumber,
          daifugoTableIndex: tableIndex,
          ranks: members.map((m) => ({
            playerId: m.playerId,
            rank: ranksMap[m.playerId] as number,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "着順の保存に失敗しました。");
      }
      setSavedNotice(true);
      await onUpdated();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "着順の保存に失敗しました。"
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-[6px] border border-white/12 bg-[#0A100E] p-3">
      <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-1.5">
        <span className="font-display text-sm font-semibold text-[#F2EFE9]">
          {daifugoTableLabel(tableIndex)}
          <span className="ml-2 text-xs font-normal text-[#B0C0B8]">
            ({tableSize}名)
          </span>
        </span>
        <span
          className={`inline-flex items-center gap-1 text-xs ${
            allSaved ? "text-[#C5A059]" : "text-[#B0C0B8]"
          }`}
        >
          {allSaved && <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />}
          {allSaved ? "確定済" : "未確定"}
        </span>
      </div>

      <div className="space-y-2">
        {members.map((m) => {
          const p = playerMap.get(m.playerId);
          const current = ranksMap[m.playerId] ?? null;
          return (
            <div
              key={m.playerId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-white/10 bg-[#111715] px-2.5 py-2"
            >
              <div className="flex min-w-0 items-center gap-1.5 text-xs">
                <span className="truncate font-medium text-[#F2EFE9]">
                  {p?.name ?? "不明"}
                </span>
                {p && !p.isActive && (
                  <span className="text-[10px] text-[#C25140]">離脱</span>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {choices.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => selectRank(m.playerId, r)}
                    className={`h-7 min-w-[32px] rounded-[4px] border px-1.5 text-[11px] tabular-nums cursor-pointer ${
                      current === r
                        ? "border-[#C5A059] bg-[#C5A059] font-semibold text-[#0B1410]"
                        : "border-white/15 bg-[#0A100E] text-[#B0C0B8] hover:text-[#F2EFE9]"
                    }`}
                  >
                    {r}位
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <div className="mt-2">
          <ErrorBanner message={error} />
        </div>
      )}
      {savedNotice && (
        <div className="mt-2 text-[11px] text-[#C5A059]">
          着順を保存しました（精算済みラウンドは自動再精算済み）。
        </div>
      )}

      <div className="mt-2.5">
        <Button
          size="sm"
          variant="secondary"
          fullWidth
          disabled={saving || !isComplete}
          onClick={handleSave}
        >
          <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
          {saving ? "保存中..." : `${daifugoTableLabel(tableIndex)}の着順を保存`}
        </Button>
      </div>
    </div>
  );
}

export function AdminDaifugoPanel({
  state,
  onUpdated,
}: AdminDaifugoPanelProps) {
  const [selectedRound, setSelectedRound] = useState<number>(
    Math.max(1, state.room.currentRound)
  );

  useEffect(() => {
    if (state.room.currentRound > 0) {
      setSelectedRound(state.room.currentRound);
    }
  }, [state.room.currentRound]);

  const effectiveRound = Math.max(
    1,
    Math.min(selectedRound, Math.max(1, state.room.currentRound))
  );

  const roundAssignments = state.assignments.filter(
    (a) => a.roundNumber === effectiveRound && a.daifugoTableIndex !== null
  );

  if (roundAssignments.length === 0) return null;

  const tableIndices = Array.from(
    new Set(
      roundAssignments
        .map((a) => a.daifugoTableIndex)
        .filter((v): v is number => v !== null)
    )
  ).sort((a, b) => a - b);

  const playerMap = new Map(
    state.players.map((p) => [
      p.playerId,
      { name: p.name, isActive: p.isActive },
    ])
  );

  return (
    <Card>
      <SectionHeading
        title="全卓 大富豪着順管理・修正"
        subtitle="途中離脱者も含め全員分（1〜N位）を入力可能。精算後の修正時は自動で再精算されます。"
        right={
          state.room.currentRound > 1 ? (
            <div className="flex gap-1">
              {Array.from(
                { length: state.room.currentRound },
                (_, i) => i + 1
              ).map((r) => (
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
          ) : (
            <span className="text-xs tabular-nums text-[#C5A059]">
              Round {effectiveRound}
            </span>
          )
        }
      />

      <div className="mt-4 space-y-3">
        {tableIndices.map((tIdx) => (
          <TableRankEditorCard
            key={`${effectiveRound}-${tIdx}`}
            roomCode={state.room.code}
            roundNumber={effectiveRound}
            tableIndex={tIdx}
            members={roundAssignments.filter(
              (a) => a.daifugoTableIndex === tIdx
            )}
            playerMap={playerMap}
            onUpdated={onUpdated}
          />
        ))}
      </div>
    </Card>
  );
}
