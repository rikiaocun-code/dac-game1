import crypto from "crypto";

/**
 * 暗号学的に偏りのない Fisher-Yates シャッフル
 */
export function cryptoShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * アクティブ参加者を指定卓数へ均等ランダム配分する（端数差は最大1人）。
 */
export function assignAuctionTables(
  playerIds: readonly string[],
  requestedTableCount: number
): Array<{ player_id: string; auction_table_index: number }> {
  if (playerIds.length === 0) return [];

  const effectiveTableCount = Math.max(
    1,
    Math.min(26, requestedTableCount, playerIds.length)
  );
  const shuffled = cryptoShuffle(playerIds);

  return shuffled.map((playerId, idx) => ({
    player_id: playerId,
    auction_table_index: (idx % effectiveTableCount) + 1,
  }));
}

/**
 * ラウンドロビン卓シャッフルアルゴリズム（要件 6.D）
 * 1. 各オークション卓内のメンバー順をランダムシャッフル
 * 2. 連続カウンターで 1 → 2 → ... → T → 1 ... と順番に仮割当
 * 3. 大富豪卓の番号ラベル自体をランダムに振り直す
 */
export function assignDaifugoTablesRoundRobin(
  auctionAssignments: ReadonlyArray<{
    playerId: string;
    auctionTableIndex: number;
  }>,
  requestedTableCount: number
): Array<{ playerId: string; daifugoTableIndex: number }> {
  if (auctionAssignments.length === 0) return [];

  const effectiveTableCount = Math.max(
    1,
    Math.min(26, requestedTableCount, auctionAssignments.length)
  );

  // オークション卓ごとにグルーピングし、各卓内の順序をシャッフル
  const byAuctionTable = new Map<number, string[]>();
  for (const item of auctionAssignments) {
    const list = byAuctionTable.get(item.auctionTableIndex) ?? [];
    list.push(item.playerId);
    byAuctionTable.set(item.auctionTableIndex, list);
  }

  const auctionTableIndices = Array.from(byAuctionTable.keys()).sort(
    (a, b) => a - b
  );

  // 連続カウンターでラウンドロビン割当
  const tempAssigned: Array<{ playerId: string; tempTable: number }> = [];
  let counter = 0;

  for (const tableIdx of auctionTableIndices) {
    const members = cryptoShuffle(byAuctionTable.get(tableIdx) ?? []);
    for (const playerId of members) {
      tempAssigned.push({
        playerId,
        tempTable: (counter % effectiveTableCount) + 1,
      });
      counter++;
    }
  }

  // 大富豪卓番号ラベル自体をランダムに置換
  const labelPermutation = cryptoShuffle(
    Array.from({ length: effectiveTableCount }, (_, idx) => idx + 1)
  );

  return tempAssigned.map(({ playerId, tempTable }) => ({
    playerId,
    daifugoTableIndex: labelPermutation[tempTable - 1],
  }));
}
