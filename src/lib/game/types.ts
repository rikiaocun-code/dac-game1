export type RoomStatus =
  | "LOBBY"
  | "AUCTION"
  | "PREDICTION"
  | "DAIFUGO"
  | "SETTLEMENT"
  | "FINISHED";

export type SlotStatus = "OPEN" | "REVEALED" | "LOCKED";

export type LedgerEntryType =
  | "INITIAL"
  | "ROUND_GRANT"
  | "AUCTION_BID"
  | "RANK_PRIZE"
  | "POOL_BONUS"
  | "PREDICTION_PRIZE";

export type AuctionMode = "FLIPBOARD" | "SEALED_BID";

export type CardVisibility = "COUNT_ONLY" | "PRIVATE";

export type PrizeConfigMode = "SHARED" | "PER_ROUND";

export interface RoundPrizeConfig {
  /** R2以降の開始時追加支給額（偽円） */
  roundGrant: number;
  /** 1位〜5位の順位賞金 [1位, 2位, 3位, 4位, 5位] */
  rankPrizes: [number, number, number, number, number];
  /** 1位予想的中報酬（偽円） */
  predictionReward: number;
}

export interface RoomSettings {
  totalRounds: number;
  tableCount: number; // 1..26
  slotsPerTable: number;
  initialBalance: number;
  poolReturnRate: number; // 0..100 (%)
  auctionMode: AuctionMode;
  cardVisibility: CardVisibility;
  prizeConfigMode: PrizeConfigMode;
  sharedRoundConfig: RoundPrizeConfig;
  perRoundConfigs: Record<string, RoundPrizeConfig>;
}

export interface RoomInfo {
  id: string;
  code: string;
  status: RoomStatus;
  currentRound: number;
  isPredictionLocked: boolean;
  settings: RoomSettings;
  createdAt: string;
  updatedAt: string;
}

export interface PlayerSummary {
  playerId: string;
  name: string;
  isActive: boolean;
  balance: number;
  /** cardVisibility === 'PRIVATE' の場合、自分以外かつ非管理者は null */
  cardCount: number | null;
  totalBidSpent: number;
  totalPrizeWon: number;
  predictionHits: number;
  createdAt: string;
}

export interface RoundAssignment {
  id: string;
  roundNumber: number;
  playerId: string;
  auctionTableIndex: number;
  daifugoTableIndex: number | null;
  daifugoRank: number | null;
}

export interface AuctionSlot {
  id: string;
  roundNumber: number;
  auctionTableIndex: number;
  slotIndex: number;
  winnerPlayerId: string | null;
  winningBid: number;
  status: SlotStatus;
  isRandomDrawn: boolean;
  drawnCandidates: string[] | null;
  drawnWinnerId: string | null;
  drawnAt: string | null;
  updatedAt: string;
}

export interface LedgerEntry {
  id: string;
  roundNumber: number;
  playerId: string;
  entryType: LedgerEntryType;
  amount: number;
  refId: string | null;
  note: string;
  createdAt: string;
}

export interface RevealedPrediction {
  id: string;
  roundNumber: number;
  voterPlayerId: string;
  targetPlayerId: string | null;
  isNoneSelected: boolean;
}

export interface RoomStatePayload {
  room: RoomInfo;
  viewer: {
    playerId: string | null;
    playerName: string | null;
    isAdmin: boolean;
  };
  players: PlayerSummary[];
  assignments: RoundAssignment[];
  slots: AuctionSlot[];
  /** slotId -> 提出済み playerId[] */
  sealedBidReceipts: Record<string, string[]>;
  /** 当該ラウンドで投票済みの playerId[] */
  predictionReceipts: string[];
  /** 自分自身の当該ラウンド投票（未投票なら null） */
  myPrediction: {
    targetPlayerId: string | null;
    isNoneSelected: boolean;
  } | null;
  /** SETTLEMENT / FINISHED でのみ返却される公開予想一覧 */
  revealedPredictions: RevealedPrediction[];
  /** ラウンドごとの全卓総落札額と還流プール集計（公開用・個人内訳は含まない） */
  roundPoolSummaries: Record<
    number,
    {
      totalBids: number;
      totalReturnPool: number;
    }
  >;
  /** 自分自身の元帳履歴（管理者は全件 or 対象分） */
  ledgerEntries: LedgerEntry[];
}
