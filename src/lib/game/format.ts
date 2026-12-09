import type { LedgerEntryType, RoomStatus } from "./types";

export const CURRENCY_UNIT = "でんたトーくん";

const numberFormatter = new Intl.NumberFormat("ja-JP");

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

export function formatCurrency(amount: number): string {
  return `${numberFormatter.format(amount)} ${CURRENCY_UNIT}`;
}

export function formatSignedCurrency(amount: number): string {
  if (amount > 0) return `+${numberFormatter.format(amount)} ${CURRENCY_UNIT}`;
  if (amount < 0) {
    return `-${numberFormatter.format(Math.abs(amount))} ${CURRENCY_UNIT}`;
  }
  return `0 ${CURRENCY_UNIT}`;
}

export const formatGien = formatCurrency;
export const formatSignedGien = formatSignedCurrency;

export function auctionTableLabel(tableIndex: number): string {
  if (tableIndex >= 1 && tableIndex <= 26) {
    return `${String.fromCharCode(64 + tableIndex)}卓`;
  }
  return `第${tableIndex}卓`;
}

export function daifugoTableLabel(tableIndex: number): string {
  return `第${tableIndex}卓`;
}

export function phaseLabel(status: RoomStatus): string {
  switch (status) {
    case "LOBBY":
      return "参加待機";
    case "AUCTION":
      return "オークション";
    case "PREDICTION":
      return "1位予想・秘密投票";
    case "DAIFUGO":
      return "大富豪対局";
    case "SETTLEMENT":
      return "ラウンド精算";
    case "FINISHED":
      return "最終結果";
  }
}

export function entryTypeLabel(type: LedgerEntryType): string {
  switch (type) {
    case "INITIAL":
      return "初期資金";
    case "ROUND_GRANT":
      return "ラウンド支給";
    case "AUCTION_BID":
      return "落札支払";
    case "RANK_PRIZE":
      return "順位賞金";
    case "POOL_BONUS":
      return "還流ボーナス";
    case "PREDICTION_PRIZE":
      return "予想的中";
  }
}
