"use client";

import React from "react";
import { Copy, Save } from "lucide-react";
import type { RoomSettings, RoundPrizeConfig } from "@/lib/game/types";
import { DEFAULT_ROUND_PRIZE_CONFIG } from "@/lib/game/defaults";
import { Button, ErrorBanner } from "@/components/ui/Primitives";

interface RoomSettingsEditorProps {
  value: RoomSettings;
  onChange: (next: RoomSettings) => void;
  disabled?: boolean;
  onSave?: () => void;
  saving?: boolean;
  saveMessage?: string | null;
  error?: string | null;
  minRounds?: number;
}

function parseNonNegInt(raw: string): number {
  const cleaned = raw.replace(/[^0-9]/g, "");
  if (!cleaned) return 0;
  return Math.min(10_000_000, parseInt(cleaned, 10));
}

function roundToThousand(val: number): number {
  return Math.floor(Math.max(0, Math.min(10_000_000, val)) / 1000) * 1000;
}

function clampInt(raw: string, min: number, max: number): number {
  const n = parseInt(raw, 10);
  if (Number.isNaN(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function RoomSettingsEditor({
  value,
  onChange,
  disabled = false,
  onSave,
  saving = false,
  saveMessage = null,
  error = null,
  minRounds = 1,
}: RoomSettingsEditorProps) {
  const updateField = <K extends keyof RoomSettings>(
    key: K,
    nextVal: RoomSettings[K]
  ) => {
    onChange({ ...value, [key]: nextVal });
  };

  const getRoundConfig = (round: number): RoundPrizeConfig => {
    return (
      value.perRoundConfigs[String(round)] ?? {
        ...value.sharedRoundConfig,
        rankPrizes: [...value.sharedRoundConfig.rankPrizes] as [
          number,
          number,
          number,
          number,
          number,
        ],
      }
    );
  };

  const updateSharedConfig = (nextCfg: RoundPrizeConfig) => {
    onChange({ ...value, sharedRoundConfig: nextCfg });
  };

  const updatePerRoundConfig = (round: number, nextCfg: RoundPrizeConfig) => {
    onChange({
      ...value,
      perRoundConfigs: {
        ...value.perRoundConfigs,
        [String(round)]: nextCfg,
      },
    });
  };

  const handleModeSwitch = (mode: "SHARED" | "PER_ROUND") => {
    if (mode === "PER_ROUND") {
      const populated: Record<string, RoundPrizeConfig> = {
        ...value.perRoundConfigs,
      };
      for (let r = 1; r <= value.totalRounds; r++) {
        if (!populated[String(r)]) {
          populated[String(r)] = {
            ...value.sharedRoundConfig,
            rankPrizes: [...value.sharedRoundConfig.rankPrizes] as [
              number,
              number,
              number,
              number,
              number,
            ],
          };
        }
      }
      onChange({
        ...value,
        prizeConfigMode: "PER_ROUND",
        perRoundConfigs: populated,
      });
    } else {
      onChange({ ...value, prizeConfigMode: "SHARED" });
    }
  };

  const copyRound1ToAll = () => {
    const r1 = getRoundConfig(1) ?? DEFAULT_ROUND_PRIZE_CONFIG;
    const nextMap: Record<string, RoundPrizeConfig> = {};
    for (let r = 1; r <= value.totalRounds; r++) {
      nextMap[String(r)] = {
        roundGrant: r1.roundGrant,
        predictionReward: r1.predictionReward,
        rankPrizes: [...r1.rankPrizes] as [
          number,
          number,
          number,
          number,
          number,
        ],
      };
    }
    onChange({ ...value, perRoundConfigs: nextMap });
  };

  const renderPrizeFields = (
    cfg: RoundPrizeConfig,
    onCfgChange: (next: RoundPrizeConfig) => void,
    isRound1Only: boolean
  ) => (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-xs text-[#9AAFA4]">
            {isRound1Only
              ? "追加支給額（R1は初期資金が適用）"
              : "ラウンド開始時の追加支給額（でんたトーくん）"}
          </label>
          <input
            type="number"
            inputMode="numeric"
            step={1000}
            disabled={disabled || isRound1Only}
            value={isRound1Only ? 0 : cfg.roundGrant}
            onChange={(e) =>
              onCfgChange({
                ...cfg,
                roundGrant: parseNonNegInt(e.target.value),
              })
            }
            onBlur={() =>
              !isRound1Only &&
              onCfgChange({
                ...cfg,
                roundGrant: roundToThousand(cfg.roundGrant),
              })
            }
            className="mt-1 h-10 w-full rounded-[6px] border border-white/20 bg-[#0A100E] px-3 text-right text-sm tabular-nums text-[#EFECE6] focus:border-[#C5A059] focus:outline-none disabled:opacity-45"
          />
        </div>
        <div>
          <label className="block text-xs text-[#9AAFA4]">
            1位予想 的中報酬（でんたトーくん）
          </label>
          <input
            type="number"
            inputMode="numeric"
            step={1000}
            disabled={disabled}
            value={cfg.predictionReward}
            onChange={(e) =>
              onCfgChange({
                ...cfg,
                predictionReward: parseNonNegInt(e.target.value),
              })
            }
            onBlur={() =>
              onCfgChange({
                ...cfg,
                predictionReward: roundToThousand(cfg.predictionReward),
              })
            }
            className="mt-1 h-10 w-full rounded-[6px] border border-white/20 bg-[#0A100E] px-3 text-right text-sm tabular-nums text-[#EFECE6] focus:border-[#C5A059] focus:outline-none disabled:opacity-45"
          />
        </div>
      </div>

      <div>
        <span className="block text-xs text-[#9AAFA4]">
          大富豪 順位賞金（1位〜5位・でんたトーくん / 1,000単位）
        </span>
        <div className="mt-1.5 grid grid-cols-5 gap-1.5">
          {cfg.rankPrizes.map((prize, idx) => (
            <div key={idx}>
              <span className="block text-center text-[11px] text-[#9AAFA4]">
                {idx + 1}位
              </span>
              <input
                type="number"
                inputMode="numeric"
                step={1000}
                disabled={disabled}
                value={prize}
                onChange={(e) => {
                  const nextRanks = [...cfg.rankPrizes] as [
                    number,
                    number,
                    number,
                    number,
                    number,
                  ];
                  nextRanks[idx] = parseNonNegInt(e.target.value);
                  onCfgChange({ ...cfg, rankPrizes: nextRanks });
                }}
                onBlur={() => {
                  const nextRanks = [...cfg.rankPrizes] as [
                    number,
                    number,
                    number,
                    number,
                    number,
                  ];
                  nextRanks[idx] = roundToThousand(prize);
                  onCfgChange({ ...cfg, rankPrizes: nextRanks });
                }}
                className="mt-1 h-10 w-full rounded-[6px] border border-white/20 bg-[#0A100E] px-1.5 text-right text-xs tabular-nums text-[#EFECE6] focus:border-[#C5A059] focus:outline-none disabled:opacity-45"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* 1. 基本構成 */}
      <div className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-[#C5A059]">
          1. 基本構成
        </h3>
        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label className="block text-xs text-[#9AAFA4]">ラウンド数</label>
            <input
              type="number"
              inputMode="numeric"
              min={minRounds}
              max={20}
              disabled={disabled}
              value={value.totalRounds}
              onChange={(e) =>
                updateField(
                  "totalRounds",
                  clampInt(e.target.value, minRounds, 20)
                )
              }
              className="mt-1 h-10 w-full rounded-[6px] border border-white/15 bg-[#0D241B] px-3 text-right text-sm tabular-nums text-[#EFECE6] focus:border-[#C5A059] focus:outline-none disabled:opacity-45"
            />
          </div>
          <div>
            <label className="block text-xs text-[#9AAFA4]">
              卓数 (1〜26)
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={26}
              disabled={disabled}
              value={value.tableCount}
              onChange={(e) =>
                updateField("tableCount", clampInt(e.target.value, 1, 26))
              }
              className="mt-1 h-10 w-full rounded-[6px] border border-white/15 bg-[#0D241B] px-3 text-right text-sm tabular-nums text-[#EFECE6] focus:border-[#C5A059] focus:outline-none disabled:opacity-45"
            />
          </div>
          <div>
            <label className="block text-xs text-[#9AAFA4]">
              出品スロット数
            </label>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={20}
              disabled={disabled}
              value={value.slotsPerTable}
              onChange={(e) =>
                updateField("slotsPerTable", clampInt(e.target.value, 1, 20))
              }
              className="mt-1 h-10 w-full rounded-[6px] border border-white/15 bg-[#0D241B] px-3 text-right text-sm tabular-nums text-[#EFECE6] focus:border-[#C5A059] focus:outline-none disabled:opacity-45"
            />
          </div>
        </div>
      </div>

      {/* 2. 資金・賞金プール */}
      <div className="space-y-3 border-t border-white/10 pt-5">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-[#C5A059]">
          2. 資金・賞金設定
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs text-[#9AAFA4]">
              初期資金（R1開始時・でんたトーくん）
            </label>
            <input
              type="number"
              inputMode="numeric"
              step={1000}
              disabled={disabled}
              value={value.initialBalance}
              onChange={(e) =>
                updateField("initialBalance", parseNonNegInt(e.target.value))
              }
              onBlur={() =>
                updateField(
                  "initialBalance",
                  roundToThousand(value.initialBalance)
                )
              }
              className="mt-1 h-10 w-full rounded-[6px] border border-white/20 bg-[#0A100E] px-3 text-right text-sm tabular-nums text-[#EFECE6] focus:border-[#C5A059] focus:outline-none disabled:opacity-45"
            />
          </div>

          <div>
            <label className="block text-xs text-[#9AAFA4]">
              落札額の賞金プール還流率（%）
            </label>
            <div className="mt-1 flex items-center gap-1.5">
              {[0, 50, 100].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  disabled={disabled}
                  onClick={() => updateField("poolReturnRate", rate)}
                  className={`h-10 rounded-[6px] border px-2.5 text-xs tabular-nums transition-colors cursor-pointer disabled:opacity-45 ${
                    value.poolReturnRate === rate
                      ? "border-[#C5A059] bg-[#C5A059]/18 text-[#C5A059]"
                      : "border-white/15 bg-[#0D241B] text-[#9AAFA4] hover:text-[#EFECE6]"
                  }`}
                >
                  {rate}%
                </button>
              ))}
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                disabled={disabled}
                value={value.poolReturnRate}
                onChange={(e) =>
                  updateField(
                    "poolReturnRate",
                    clampInt(e.target.value, 0, 100)
                  )
                }
                className="h-10 w-20 rounded-[6px] border border-white/15 bg-[#0D241B] px-2.5 text-right text-sm tabular-nums text-[#EFECE6] focus:border-[#C5A059] focus:outline-none disabled:opacity-45"
              />
            </div>
          </div>
        </div>

        {/* 賞金モード切替 */}
        <div className="pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[#9AAFA4]">賞金・支給額の適用方式</span>
            <div className="inline-flex rounded-[6px] border border-white/15 bg-[#0D241B] p-0.5">
              <button
                type="button"
                disabled={disabled}
                onClick={() => handleModeSwitch("SHARED")}
                className={`rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 ${
                  value.prizeConfigMode === "SHARED"
                    ? "bg-[#C5A059] text-[#0D241B]"
                    : "text-[#9AAFA4] hover:text-[#EFECE6]"
                }`}
              >
                全ラウンド共通
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => handleModeSwitch("PER_ROUND")}
                className={`rounded-[4px] px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 ${
                  value.prizeConfigMode === "PER_ROUND"
                    ? "bg-[#C5A059] text-[#0D241B]"
                    : "text-[#9AAFA4] hover:text-[#EFECE6]"
                }`}
              >
                ラウンド別個別設定
              </button>
            </div>
          </div>

          {value.prizeConfigMode === "SHARED" ? (
            <div className="mt-3 rounded-[6px] border border-white/10 bg-[#18382B]/40 p-3.5">
              {renderPrizeFields(
                value.sharedRoundConfig,
                updateSharedConfig,
                false
              )}
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={disabled}
                  onClick={copyRound1ToAll}
                >
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                  R1の設定を他ラウンドへコピー
                </Button>
              </div>
              {Array.from({ length: value.totalRounds }, (_, i) => i + 1).map(
                (r) => (
                  <div
                    key={r}
                    className="rounded-[6px] border border-white/10 bg-[#18382B]/40 p-3.5"
                  >
                    <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-1.5">
                      <span className="font-display text-xs font-semibold text-[#C5A059]">
                        Round {r}
                      </span>
                      {r === 1 && (
                        <span className="text-[11px] text-[#9AAFA4]">
                          開始資金は初期資金を使用
                        </span>
                      )}
                    </div>
                    {renderPrizeFields(
                      getRoundConfig(r),
                      (next) => updatePerRoundConfig(r, next),
                      r === 1
                    )}
                  </div>
                )
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. ルールモード */}
      <div className="space-y-4 border-t border-white/10 pt-5">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-[#C5A059]">
          3. ルールモード
        </h3>

        <div className="space-y-2">
          <span className="block text-xs text-[#9AAFA4]">オークション方式</span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => updateField("auctionMode", "FLIPBOARD")}
              className={`rounded-[6px] border p-3 text-left transition-colors cursor-pointer disabled:opacity-45 ${
                value.auctionMode === "FLIPBOARD"
                  ? "border-[#C5A059] bg-[#C5A059]/12"
                  : "border-white/10 bg-[#0D241B] hover:border-white/20"
              }`}
            >
              <div className="text-sm font-medium text-[#EFECE6]">
                対面フリップボード式
              </div>
              <p className="mt-0.5 text-xs text-[#9AAFA4]">
                横画面フリップで金額提示・卓内書記で確定（推奨）
              </p>
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => updateField("auctionMode", "SEALED_BID")}
              className={`rounded-[6px] border p-3 text-left transition-colors cursor-pointer disabled:opacity-45 ${
                value.auctionMode === "SEALED_BID"
                  ? "border-[#C5A059] bg-[#C5A059]/12"
                  : "border-white/10 bg-[#0D241B] hover:border-white/20"
              }`}
            >
              <div className="text-sm font-medium text-[#EFECE6]">
                アプリ内一斉封印入札式
              </div>
              <p className="mt-0.5 text-xs text-[#9AAFA4]">
                端末から秘密入札し、全員提出後に一斉開票
              </p>
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-xs text-[#9AAFA4]">
            持ち込みカード情報の公開範囲
          </span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={disabled}
              onClick={() => updateField("cardVisibility", "COUNT_ONLY")}
              className={`rounded-[6px] border p-3 text-left transition-colors cursor-pointer disabled:opacity-45 ${
                value.cardVisibility === "COUNT_ONLY"
                  ? "border-[#C5A059] bg-[#C5A059]/12"
                  : "border-white/10 bg-[#0D241B] hover:border-white/20"
              }`}
            >
              <div className="text-sm font-medium text-[#EFECE6]">
                枚数のみ公開（標準）
              </div>
              <p className="mt-0.5 text-xs text-[#9AAFA4]">
                各プレイヤーの累計獲得枚数を全員に表示（中身は非公開）
              </p>
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => updateField("cardVisibility", "PRIVATE")}
              className={`rounded-[6px] border p-3 text-left transition-colors cursor-pointer disabled:opacity-45 ${
                value.cardVisibility === "PRIVATE"
                  ? "border-[#C5A059] bg-[#C5A059]/12"
                  : "border-white/10 bg-[#0D241B] hover:border-white/20"
              }`}
            >
              <div className="text-sm font-medium text-[#EFECE6]">
                完全非公開
              </div>
              <p className="mt-0.5 text-xs text-[#9AAFA4]">
                自分の保持枚数のみ確認可能（他プレイヤーの枚数は非表示）
              </p>
            </button>
          </div>
        </div>
      </div>

      <ErrorBanner message={error} />

      {saveMessage && (
        <div className="rounded-[6px] border border-[rgba(197,160,89,0.4)] bg-[#C5A059]/12 px-3.5 py-2 text-xs text-[#C5A059]">
          {saveMessage}
        </div>
      )}

      {onSave && (
        <Button
          variant="primary"
          fullWidth
          disabled={disabled || saving}
          onClick={onSave}
        >
          <Save className="h-4 w-4" strokeWidth={1.5} />
          {saving ? "設定を保存中..." : "ルール設定を保存"}
        </Button>
      )}
    </div>
  );
}
