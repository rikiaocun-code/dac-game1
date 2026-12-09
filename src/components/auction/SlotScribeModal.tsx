"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Dices,
  Lock,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import type { AuctionSlot, PlayerSummary } from "@/lib/game/types";
import { auctionTableLabel, CURRENCY_UNIT } from "@/lib/game/format";
import {
  Button,
  CurrencyAmount,
  ErrorBanner,
  Modal,
} from "@/components/ui/Primitives";

interface SlotScribeModalProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  sessionToken: string | null;
  isAdmin?: boolean;
  slot: AuctionSlot | null;
  tableMembers: PlayerSummary[];
  onUpdated: () => Promise<void>;
}

export function SlotScribeModal({
  open,
  onClose,
  roomCode,
  sessionToken,
  isAdmin = false,
  slot,
  tableMembers,
  onUpdated,
}: SlotScribeModalProps) {
  const [modifyMode, setModifyMode] = useState(false);
  const [winnerId, setWinnerId] = useState<string>("");
  const [bidAmount, setBidAmount] = useState<number>(0);
  const [isRandomDrawn, setIsRandomDrawn] = useState<boolean>(false);
  const [drawCandidates, setDrawCandidates] = useState<string[]>([]);
  const [showDrawBox, setShowDrawBox] = useState<boolean>(false);
  const [confirmUnlock, setConfirmUnlock] = useState<boolean>(false);
  const [busy, setBusy] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastSyncedDrawAtRef = useRef<string | null>(null);

  // スロット切替・オープン時のみフォームを初期化（Realtime更新による入力途中リセットを防止）
  useEffect(() => {
    if (!open || !slot) {
      lastSyncedDrawAtRef.current = null;
      return;
    }
    setError(null);
    setConfirmUnlock(false);
    setModifyMode(slot.status !== "LOCKED");

    const initialWinner =
      slot.winnerPlayerId ?? slot.drawnWinnerId ?? "";
    setWinnerId(initialWinner);
    setBidAmount(slot.winningBid ?? 0);
    setIsRandomDrawn(
      slot.isRandomDrawn || Boolean(slot.drawnWinnerId && !slot.winnerPlayerId)
    );
    lastSyncedDrawAtRef.current = slot.drawnAt ?? null;

    if (slot.drawnCandidates && slot.drawnCandidates.length > 0) {
      setDrawCandidates(slot.drawnCandidates);
      setShowDrawBox(true);
    } else {
      setDrawCandidates(
        tableMembers.filter((m) => m.isActive).map((m) => m.playerId)
      );
      setShowDrawBox(false);
    }
  }, [open, slot?.id]);

  // モーダルを開いた後に同卓の誰かが新しくCOM抽選を実行した時だけ当選者を反映
  useEffect(() => {
    if (!open || !slot || !slot.drawnWinnerId || !slot.drawnAt) return;
    if (lastSyncedDrawAtRef.current === slot.drawnAt) return;
    lastSyncedDrawAtRef.current = slot.drawnAt;

    if (slot.status !== "LOCKED") {
      setWinnerId(slot.drawnWinnerId);
      setIsRandomDrawn(true);
      if (slot.drawnCandidates && slot.drawnCandidates.length > 0) {
        setDrawCandidates(slot.drawnCandidates);
      }
    }
  }, [open, slot?.drawnAt, slot?.drawnWinnerId]);

  if (!open || !slot) return null;

  const memberMap = new Map(tableMembers.map((m) => [m.playerId, m]));
  const currentWinnerMember = slot.winnerPlayerId
    ? memberMap.get(slot.winnerPlayerId)
    : null;
  const drawnWinnerMember = slot.drawnWinnerId
    ? memberMap.get(slot.drawnWinnerId)
    : null;

  // 既存ロック済みスロットを修正する場合、元落札者の利用可能残高に旧落札額を戻して表示
  const getAvailableBalance = (member: PlayerSummary) => {
    if (slot.status === "LOCKED" && slot.winnerPlayerId === member.playerId) {
      return member.balance + slot.winningBid;
    }
    return member.balance;
  };

  const selectedMember = winnerId ? memberMap.get(winnerId) : null;
  const selectedAvailable = selectedMember
    ? getAvailableBalance(selectedMember)
    : 0;
  const isOverBalance =
    Boolean(selectedMember) && bidAmount > selectedAvailable;

  const buildHeaders = (): HeadersInit => {
    const headers: HeadersInit = { "Content-Type": "application/json" };
    if (sessionToken) {
      headers["x-player-token"] = sessionToken;
    }
    return headers;
  };

  const handleToggleCandidate = (pid: string) => {
    setDrawCandidates((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const handleRunDraw = async () => {
    if (drawCandidates.length === 0) {
      setError("抽選対象のメンバーを1名以上選択してください。");
      return;
    }
    setDrawing(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/slots/${slot.id}/draw`,
        {
          method: "POST",
          headers: buildHeaders(),
          body: JSON.stringify({ candidatePlayerIds: drawCandidates }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "COM抽選に失敗しました。");
      }
      setWinnerId(data.winnerPlayerId);
      setIsRandomDrawn(true);
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "COM抽選に失敗しました。");
    } finally {
      setDrawing(false);
    }
  };

  const handleLock = async () => {
    if (!winnerId) {
      setError("落札者を選択してください。");
      return;
    }
    if (bidAmount % 1000 !== 0) {
      setError("落札額は 1,000 単位で入力してください。");
      return;
    }
    if (!isAdmin && isOverBalance) {
      setError("選択されたプレイヤーの所持残高を超えています。");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/slots/${slot.id}/lock`,
        {
          method: "POST",
          headers: buildHeaders(),
          body: JSON.stringify({
            winnerPlayerId: winnerId,
            winningBid: bidAmount,
            isRandomDrawn,
            allowModify: modifyMode && slot.status === "LOCKED",
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "落札確定に失敗しました。");
      }
      await onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "落札確定に失敗しました。");
    } finally {
      setBusy(false);
    }
  };

  const handleUnlock = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/rooms/${roomCode}/slots/${slot.id}/unlock`,
        {
          method: "POST",
          headers: buildHeaders(),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "確定取り消しに失敗しました。");
      }
      await onUpdated();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "確定取り消しに失敗しました。"
      );
    } finally {
      setBusy(false);
    }
  };

  const title = `R${slot.roundNumber} ${auctionTableLabel(
    slot.auctionTableIndex
  )} — スロット ${slot.slotIndex}`;

  return (
    <Modal open={open} onClose={() => !busy && onClose()} title={title}>
      <div className="max-h-[75dvh] space-y-4 overflow-y-auto pr-0.5">
        {/* ロック済み閲覧モード（誤上書き防止） */}
        {slot.status === "LOCKED" && !modifyMode ? (
          <div className="space-y-4">
            <div className="rounded-[6px] border border-[rgba(197,160,89,0.3)] bg-[#0D241B] p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs text-[#C5A059]">
                  <Lock className="h-3.5 w-3.5" strokeWidth={1.5} />
                  確定済み（ロック中）
                </span>
                {slot.isRandomDrawn && (
                  <span className="rounded-[4px] border border-white/15 px-1.5 py-0.5 text-[10px] text-[#9AAFA4]">
                    COM抽選
                  </span>
                )}
              </div>

              <div className="mt-3 flex items-baseline justify-between gap-2">
                <div className="text-base font-semibold text-[#EFECE6]">
                  {currentWinnerMember?.name ?? "不明"}
                </div>
                <div className="text-lg font-semibold text-[#C5A059]">
                  <CurrencyAmount amount={slot.winningBid} />
                </div>
              </div>
            </div>

            <ErrorBanner message={error} />

            {!confirmUnlock ? (
              <div className="space-y-2">
                <Button
                  variant="secondary"
                  fullWidth
                  onClick={() => setModifyMode(true)}
                >
                  <Pencil className="h-4 w-4" strokeWidth={1.5} />
                  修正モードで内容を書き換える
                </Button>
                <Button
                  variant="ghost"
                  fullWidth
                  onClick={() => setConfirmUnlock(true)}
                >
                  <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
                  確定を取り消して未確定に戻す
                </Button>
              </div>
            ) : (
              <div className="space-y-2.5 rounded-[6px] border border-[#B84A39] bg-[#B84A39]/10 p-3">
                <p className="text-xs text-[#EFECE6]">
                  このスロットの落札記録を取り消しますか？（支払い残高と持ち込み枚数が元に戻ります）
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    fullWidth
                    disabled={busy}
                    onClick={() => setConfirmUnlock(false)}
                  >
                    やめる
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    fullWidth
                    disabled={busy}
                    onClick={handleUnlock}
                  >
                    {busy ? "取り消し中..." : "取り消す"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* 入力・修正フォーム */
          <div className="space-y-4">
            {slot.status === "LOCKED" && (
              <div className="rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#C5A059]/10 px-3 py-2 text-xs text-[#C5A059]">
                修正モード：確定すると元の支払いが差し替えられ、全端末の残高が自動再計算されます。
              </div>
            )}

            {/* COMランダム抽選セクション */}
            <div className="rounded-[6px] border border-white/10 bg-[#0D241B] p-3">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowDrawBox((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C5A059] cursor-pointer"
                >
                  <Dices className="h-4 w-4" strokeWidth={1.5} />
                  COMランダム抽選（同額決着・0強制押し付け用）
                </button>
                <button
                  type="button"
                  onClick={() => setShowDrawBox((v) => !v)}
                  className="text-[11px] text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
                >
                  {showDrawBox ? "閉じる" : "開く"}
                </button>
              </div>

              {drawnWinnerMember && (
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#C5A059]/12 px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#9AAFA4]">
                      同卓共有・COM抽選結果
                    </div>
                    <div className="truncate text-sm font-semibold text-[#C5A059]">
                      当選: {drawnWinnerMember.name}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setWinnerId(drawnWinnerMember.playerId);
                      setIsRandomDrawn(true);
                    }}
                  >
                    落札者にセット
                  </Button>
                </div>
              )}

              {showDrawBox && (
                <div className="mt-3 space-y-2.5 border-t border-white/10 pt-2.5">
                  <div className="flex items-center justify-between text-[11px] text-[#9AAFA4]">
                    <span>抽選対象メンバーを選択（{drawCandidates.length}名）</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDrawCandidates(tableMembers.map((m) => m.playerId))
                        }
                        className="text-[#C5A059] hover:underline cursor-pointer"
                      >
                        全員選択
                      </button>
                      <button
                        type="button"
                        onClick={() => setDrawCandidates([])}
                        className="text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
                      >
                        解除
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {tableMembers.map((m) => {
                      const checked = drawCandidates.includes(m.playerId);
                      return (
                        <button
                          key={m.playerId}
                          type="button"
                          onClick={() => handleToggleCandidate(m.playerId)}
                          className={`inline-flex items-center gap-1 rounded-[6px] border px-2.5 py-1.5 text-xs transition-colors cursor-pointer ${
                            checked
                              ? "border-[#C5A059] bg-[#C5A059]/18 text-[#EFECE6]"
                              : "border-white/10 bg-[#132E23] text-[#9AAFA4]"
                          }`}
                        >
                          {checked && (
                            <Check
                              className="h-3 w-3 text-[#C5A059]"
                              strokeWidth={2}
                            />
                          )}
                          {m.name}
                        </button>
                      );
                    })}
                  </div>

                  <Button
                    size="sm"
                    variant="secondary"
                    fullWidth
                    disabled={drawing || drawCandidates.length === 0}
                    onClick={handleRunDraw}
                  >
                    <Dices className="h-3.5 w-3.5 text-[#C5A059]" strokeWidth={1.5} />
                    {drawing
                      ? "抽選中..."
                      : `選択した ${drawCandidates.length} 名でCOM抽選を実行`}
                  </Button>
                </div>
              )}
            </div>

            {/* 落札者選択 */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#9AAFA4]">
                落札者を選択
              </span>
              <div className="space-y-1.5">
                {tableMembers.map((m) => {
                  const selected = winnerId === m.playerId;
                  const avail = getAvailableBalance(m);
                  return (
                    <button
                      key={m.playerId}
                      type="button"
                      onClick={() => {
                        setWinnerId(m.playerId);
                        setIsRandomDrawn(slot.drawnWinnerId === m.playerId);
                      }}
                      className={`flex w-full items-center justify-between rounded-[6px] border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? "border-[#C5A059] bg-[#C5A059]/14"
                          : "border-white/10 bg-[#0D241B] hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`h-3.5 w-3.5 shrink-0 rounded-full border ${
                            selected
                              ? "border-[#C5A059] bg-[#C5A059]"
                              : "border-white/30"
                          }`}
                        />
                        <span className="truncate text-sm font-medium text-[#EFECE6]">
                          {m.name}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 text-xs ${
                          avail < 0 ? "text-[#B84A39]" : "text-[#9AAFA4]"
                        }`}
                      >
                        残高{" "}
                        <span className="tabular-nums text-[#EFECE6]">
                          {avail.toLocaleString("ja-JP")}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 落札額入力 */}
            <div className="space-y-2">
              <label
                htmlFor="scribe-bid-input"
                className="block text-xs font-medium text-[#9AAFA4]"
              >
                落札額（{CURRENCY_UNIT}）
              </label>
              <input
                id="scribe-bid-input"
                type="number"
                inputMode="numeric"
                step={1000}
                min={0}
                value={bidAmount}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9]/g, "");
                  setBidAmount(cleaned ? parseInt(cleaned, 10) : 0);
                }}
                onBlur={() =>
                  setBidAmount((v) => Math.floor(Math.max(0, v) / 1000) * 1000)
                }
                className="h-11 w-full rounded-[6px] border border-white/20 bg-[#0A100E] px-3.5 text-right font-display text-xl font-semibold tabular-nums text-[#C5A059] focus:border-[#C5A059] focus:outline-none"
              />
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => setBidAmount(0)}
                  className="h-9 rounded-[6px] border border-white/15 bg-[#0D241B] text-xs text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={() => setBidAmount((v) => Math.max(0, v - 1000))}
                  className="inline-flex h-9 items-center justify-center gap-0.5 rounded-[6px] border border-white/15 bg-[#0D241B] text-xs tabular-nums text-[#9AAFA4] hover:text-[#EFECE6] cursor-pointer"
                >
                  <Minus className="h-3 w-3" strokeWidth={1.5} />
                  1,000
                </button>
                <button
                  type="button"
                  onClick={() => setBidAmount((v) => v + 1000)}
                  className="inline-flex h-9 items-center justify-center gap-0.5 rounded-[6px] border border-[rgba(197,160,89,0.3)] bg-[#18382B] text-xs tabular-nums text-[#EFECE6] cursor-pointer"
                >
                  <Plus className="h-3 w-3 text-[#C5A059]" strokeWidth={1.5} />
                  1,000
                </button>
                <button
                  type="button"
                  onClick={() => setBidAmount((v) => v + 5000)}
                  className="inline-flex h-9 items-center justify-center gap-0.5 rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#18382B] text-xs tabular-nums text-[#C5A059] cursor-pointer"
                >
                  <Plus className="h-3 w-3" strokeWidth={1.5} />
                  5,000
                </button>
              </div>
              {bidAmount === 0 && (
                <p className="text-[11px] text-[#9AAFA4]">
                  ※ 0 {CURRENCY_UNIT} で確定すると、持ち込みカード +1 枚として記録されます。
                </p>
              )}
              {isOverBalance && (
                <div className="flex items-center gap-1.5 rounded-[6px] border border-[#B84A39] bg-[#B84A39]/15 px-3 py-2 text-xs text-[#EFECE6]">
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 text-[#B84A39]"
                    strokeWidth={1.5}
                  />
                  <span>
                    {isAdmin
                      ? "残高を超過していますが、管理者権限により赤字で確定できます。"
                      : "選択されたプレイヤーの所持残高を超えています。"}
                  </span>
                </div>
              )}
            </div>

            <ErrorBanner message={error} />

            <div className="flex gap-2 pt-1">
              <Button
                variant="ghost"
                fullWidth
                disabled={busy}
                onClick={onClose}
              >
                キャンセル
              </Button>
              <Button
                variant="primary"
                fullWidth
                disabled={busy || !winnerId || (!isAdmin && isOverBalance)}
                onClick={handleLock}
              >
                {busy
                  ? "確定中..."
                  : slot.status === "LOCKED"
                    ? "修正を確定"
                    : "この内容で確定"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
