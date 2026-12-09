import crypto from "crypto";
import { z } from "zod";
import type { RoomSettings, RoundPrizeConfig } from "./types";

export const DEFAULT_ROUND_PRIZE_CONFIG: RoundPrizeConfig = {
  roundGrant: 5000,
  rankPrizes: [20000, 10000, 4000, 0, 0],
  predictionReward: 6000,
};

export const DEFAULT_ROOM_SETTINGS: RoomSettings = {
  totalRounds: 3,
  tableCount: 3,
  slotsPerTable: 5,
  initialBalance: 30000,
  poolReturnRate: 0,
  auctionMode: "FLIPBOARD",
  cardVisibility: "COUNT_ONLY",
  prizeConfigMode: "SHARED",
  sharedRoundConfig: { ...DEFAULT_ROUND_PRIZE_CONFIG },
  perRoundConfigs: {},
};

const nonNegativeThousand = z
  .number()
  .int("整数で入力してください")
  .min(0, "0以上で入力してください")
  .max(10_000_000, "値が大きすぎます")
  .refine((v) => v % 1000 === 0, "1,000単位で入力してください");

export const roundPrizeConfigSchema = z.object({
  roundGrant: nonNegativeThousand,
  rankPrizes: z.tuple([
    nonNegativeThousand,
    nonNegativeThousand,
    nonNegativeThousand,
    nonNegativeThousand,
    nonNegativeThousand,
  ]),
  predictionReward: nonNegativeThousand,
});

export const roomSettingsSchema = z.object({
  totalRounds: z.number().int().min(1, "1以上").max(20, "20以下"),
  /** chr(64 + index) の安全担保のため 1〜26 に制限 */
  tableCount: z.number().int().min(1, "1卓以上").max(26, "26卓以下"),
  slotsPerTable: z.number().int().min(1, "1スロット以上").max(20, "20スロット以下"),
  initialBalance: nonNegativeThousand,
  poolReturnRate: z.number().int().min(0, "0%以上").max(100, "100%以下"),
  auctionMode: z.enum(["FLIPBOARD", "SEALED_BID"]),
  cardVisibility: z.enum(["COUNT_ONLY", "PRIVATE"]),
  prizeConfigMode: z.enum(["SHARED", "PER_ROUND"]),
  sharedRoundConfig: roundPrizeConfigSchema,
  perRoundConfigs: z.record(z.string(), roundPrizeConfigSchema),
});

/**
 * DBのJSONBを安全に RoomSettings へ正規化する
 */
export function normalizeRoomSettings(raw: unknown): RoomSettings {
  const parsed = roomSettingsSchema.safeParse(raw);
  if (parsed.success) {
    return parsed.data;
  }
  return {
    ...DEFAULT_ROOM_SETTINGS,
    sharedRoundConfig: { ...DEFAULT_ROUND_PRIZE_CONFIG },
    perRoundConfigs: {},
  };
}

/**
 * 指定ラウンドの賞金・追加支給設定を取得する
 */
export function getRoundPrizeConfig(
  settings: RoomSettings,
  roundNumber: number
): RoundPrizeConfig {
  if (settings.prizeConfigMode === "PER_ROUND") {
    const custom = settings.perRoundConfigs[String(roundNumber)];
    if (custom) return custom;
  }
  return settings.sharedRoundConfig;
}

/**
 * 誤読しやすい文字（O/0/I/1）を除いた4桁英数字ルームコードを生成する
 */
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    const idx = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}
