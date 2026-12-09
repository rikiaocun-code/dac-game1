import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { normalizeRoomSettings } from "@/lib/game/defaults";
import type {
  AuctionSlot,
  LedgerEntry,
  PlayerSummary,
  RevealedPrediction,
  RoomInfo,
  RoomStatePayload,
  RoomStatus,
  RoundAssignment,
  SlotStatus,
  LedgerEntryType,
} from "@/lib/game/types";

export async function findRoomByCode(code: string): Promise<RoomInfo | null> {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(normalized)) return null;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("rooms")
    .select(
      "id, code, status, current_round, is_prediction_locked, settings, created_at, updated_at"
    )
    .eq("code", normalized)
    .maybeSingle();

  if (error || !data) return null;

  return {
    id: data.id as string,
    code: data.code as string,
    status: data.status as RoomStatus,
    currentRound: data.current_round as number,
    isPredictionLocked: Boolean(data.is_prediction_locked),
    settings: normalizeRoomSettings(data.settings),
    createdAt: data.created_at as string,
    updatedAt: data.updated_at as string,
  };
}

export async function buildRoomStatePayload(
  room: RoomInfo,
  viewerPlayerId: string | null,
  viewerPlayerName: string | null,
  isAdmin: boolean
): Promise<RoomStatePayload> {
  const supabase = getSupabaseAdmin();
  const currentRound = room.currentRound;

  const [
    playersRes,
    assignmentsRes,
    slotsRes,
    sealedReceiptsRes,
    predictionReceiptsRes,
    myPredRes,
    revealedPredsRes,
    ledgerRes,
  ] = await Promise.all([
    supabase
      .from("player_summaries")
      .select(
        "player_id, name, is_active, balance, card_count, total_bid_spent, total_prize_won, prediction_hits, created_at"
      )
      .eq("room_id", room.id)
      .order("created_at", { ascending: true }),

    currentRound > 0
      ? supabase
          .from("round_assignments")
          .select(
            "id, round_number, player_id, auction_table_index, daifugo_table_index, daifugo_rank"
          )
          .eq("room_id", room.id)
          .order("round_number", { ascending: true })
      : Promise.resolve({ data: [], error: null }),

    currentRound > 0
      ? supabase
          .from("auction_slots")
          .select(
            "id, round_number, auction_table_index, slot_index, winner_player_id, winning_bid, status, is_random_drawn, drawn_candidates, drawn_winner_id, drawn_at, updated_at"
          )
          .eq("room_id", room.id)
          .order("round_number", { ascending: true })
          .order("auction_table_index", { ascending: true })
          .order("slot_index", { ascending: true })
      : Promise.resolve({ data: [], error: null }),

    currentRound > 0
      ? supabase
          .from("sealed_bid_receipts")
          .select("slot_id, player_id")
          .eq("room_id", room.id)
      : Promise.resolve({ data: [], error: null }),

    currentRound > 0
      ? supabase
          .from("prediction_receipts")
          .select("voter_player_id")
          .eq("room_id", room.id)
          .eq("round_number", currentRound)
      : Promise.resolve({ data: [], error: null }),

    currentRound > 0 && viewerPlayerId
      ? supabase
          .from("predictions")
          .select("target_player_id, is_none_selected")
          .eq("room_id", room.id)
          .eq("round_number", currentRound)
          .eq("voter_player_id", viewerPlayerId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),

    room.status === "SETTLEMENT" || room.status === "FINISHED"
      ? supabase
          .from("predictions")
          .select(
            "id, round_number, voter_player_id, target_player_id, is_none_selected"
          )
          .eq("room_id", room.id)
          .order("round_number", { ascending: true })
      : Promise.resolve({ data: [], error: null }),

    isAdmin
      ? supabase
          .from("ledger_entries")
          .select(
            "id, round_number, player_id, entry_type, amount, ref_id, note, created_at"
          )
          .eq("room_id", room.id)
          .order("created_at", { ascending: false })
      : viewerPlayerId
        ? supabase
            .from("ledger_entries")
            .select(
              "id, round_number, player_id, entry_type, amount, ref_id, note, created_at"
            )
            .eq("room_id", room.id)
            .eq("player_id", viewerPlayerId)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [], error: null }),
  ]);

  const hideOtherCardCounts =
    room.settings.cardVisibility === "PRIVATE" &&
    !isAdmin &&
    room.status !== "FINISHED";

  const players: PlayerSummary[] = (playersRes.data ?? []).map((row) => ({
    playerId: row.player_id as string,
    name: row.name as string,
    isActive: Boolean(row.is_active),
    balance: Number(row.balance ?? 0),
    cardCount:
      hideOtherCardCounts && row.player_id !== viewerPlayerId
        ? null
        : Number(row.card_count ?? 0),
    totalBidSpent: Number(row.total_bid_spent ?? 0),
    totalPrizeWon: Number(row.total_prize_won ?? 0),
    predictionHits: Number(row.prediction_hits ?? 0),
    createdAt: row.created_at as string,
  }));

  const assignments: RoundAssignment[] = (assignmentsRes.data ?? []).map(
    (row) => ({
      id: row.id as string,
      roundNumber: row.round_number as number,
      playerId: row.player_id as string,
      auctionTableIndex: row.auction_table_index as number,
      daifugoTableIndex: (row.daifugo_table_index as number | null) ?? null,
      daifugoRank: (row.daifugo_rank as number | null) ?? null,
    })
  );

  // PRIVATE モード時は自分の現在オークション卓以外のスロット詳細を非表示にする（管理者は全件）
  const viewerAuctionTable =
    viewerPlayerId && currentRound > 0
      ? (assignments.find(
          (a) =>
            a.roundNumber === currentRound && a.playerId === viewerPlayerId
        )?.auctionTableIndex ?? null)
      : null;

  const slots: AuctionSlot[] = (slotsRes.data ?? [])
    .filter((row) => {
      if (!hideOtherCardCounts) return true;
      if (room.status === "FINISHED") return true;
      return (
        row.round_number === currentRound &&
        viewerAuctionTable !== null &&
        row.auction_table_index === viewerAuctionTable
      );
    })
    .map((row) => ({
      id: row.id as string,
      roundNumber: row.round_number as number,
      auctionTableIndex: row.auction_table_index as number,
      slotIndex: row.slot_index as number,
      winnerPlayerId: (row.winner_player_id as string | null) ?? null,
      winningBid: Number(row.winning_bid ?? 0),
      status: row.status as SlotStatus,
      isRandomDrawn: Boolean(row.is_random_drawn),
      drawnCandidates: (row.drawn_candidates as string[] | null) ?? null,
      drawnWinnerId: (row.drawn_winner_id as string | null) ?? null,
      drawnAt: (row.drawn_at as string | null) ?? null,
      updatedAt: row.updated_at as string,
    }));

  const sealedBidReceipts: Record<string, string[]> = {};
  for (const row of sealedReceiptsRes.data ?? []) {
    const slotId = row.slot_id as string;
    const playerId = row.player_id as string;
    if (!sealedBidReceipts[slotId]) {
      sealedBidReceipts[slotId] = [];
    }
    sealedBidReceipts[slotId].push(playerId);
  }

  const predictionReceipts = (predictionReceiptsRes.data ?? []).map(
    (r) => r.voter_player_id as string
  );

  const myPrediction = myPredRes.data
    ? {
        targetPlayerId:
          (myPredRes.data.target_player_id as string | null) ?? null,
        isNoneSelected: Boolean(myPredRes.data.is_none_selected),
      }
    : null;

  const revealedPredictions: RevealedPrediction[] = (
    revealedPredsRes.data ?? []
  ).map((row) => ({
    id: row.id as string,
    roundNumber: row.round_number as number,
    voterPlayerId: row.voter_player_id as string,
    targetPlayerId: (row.target_player_id as string | null) ?? null,
    isNoneSelected: Boolean(row.is_none_selected),
  }));

  const roundPoolSummaries: Record<
    number,
    { totalBids: number; totalReturnPool: number }
  > = {};
  for (const row of slotsRes.data ?? []) {
    if (row.status !== "LOCKED") continue;
    const rn = row.round_number as number;
    if (!roundPoolSummaries[rn]) {
      roundPoolSummaries[rn] = { totalBids: 0, totalReturnPool: 0 };
    }
    roundPoolSummaries[rn].totalBids += Number(row.winning_bid ?? 0);
  }
  for (const rnKey of Object.keys(roundPoolSummaries)) {
    const rn = Number(rnKey);
    const totalBids = roundPoolSummaries[rn].totalBids;
    roundPoolSummaries[rn].totalReturnPool = Math.floor(
      (totalBids * room.settings.poolReturnRate) / 100
    );
  }

  const ledgerEntries: LedgerEntry[] = (ledgerRes.data ?? []).map((row) => ({
    id: row.id as string,
    roundNumber: row.round_number as number,
    playerId: row.player_id as string,
    entryType: row.entry_type as LedgerEntryType,
    amount: Number(row.amount ?? 0),
    refId: (row.ref_id as string | null) ?? null,
    note: (row.note as string) ?? "",
    createdAt: row.created_at as string,
  }));

  return {
    room,
    viewer: {
      playerId: viewerPlayerId,
      playerName: viewerPlayerName,
      isAdmin,
    },
    players,
    assignments,
    slots,
    sealedBidReceipts,
    predictionReceipts,
    myPrediction,
    revealedPredictions,
    roundPoolSummaries,
    ledgerEntries,
  };
}
