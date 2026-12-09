-- ============================================================================
-- Migration: 0002_unit_1000.sql
-- 1,000単位固定対応：
--  1. rpc_settle_round の還流プール按分の切り捨て単位を 100 -> 1000 へ変更
--  2. rpc_lock_auction_slot の 1,000単位検証と通貨表記（でんたトーくん）統一
-- ============================================================================

CREATE OR REPLACE FUNCTION rpc_lock_auction_slot(
  p_room_id uuid,
  p_slot_id uuid,
  p_winner_player_id uuid,
  p_winning_bid integer,
  p_is_random_drawn boolean DEFAULT false,
  p_updated_by_player_id uuid DEFAULT NULL,
  p_allow_modify boolean DEFAULT false,
  p_allow_negative_balance boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slot auction_slots%ROWTYPE;
  v_current_balance integer;
  v_table_label text;
  v_new_balance integer;
BEGIN
  IF p_winning_bid < 0 OR (p_winning_bid % 1000) <> 0 THEN
    RAISE EXCEPTION 'INVALID_BID_AMOUNT';
  END IF;

  SELECT * INTO v_slot
  FROM auction_slots
  WHERE id = p_slot_id AND room_id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SLOT_NOT_FOUND';
  END IF;

  IF v_slot.status = 'LOCKED' AND NOT p_allow_modify THEN
    RAISE EXCEPTION 'SLOT_ALREADY_LOCKED';
  END IF;

  PERFORM 1
  FROM round_assignments
  WHERE room_id = p_room_id
    AND round_number = v_slot.round_number
    AND auction_table_index = v_slot.auction_table_index
    AND player_id = p_winner_player_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLAYER_NOT_IN_AUCTION_TABLE';
  END IF;

  PERFORM 1 FROM players WHERE id = p_winner_player_id FOR UPDATE;

  SELECT COALESCE(SUM(amount), 0)::integer
  INTO v_current_balance
  FROM ledger_entries
  WHERE room_id = p_room_id
    AND player_id = p_winner_player_id
    AND NOT (entry_type = 'AUCTION_BID' AND ref_id = p_slot_id);

  IF NOT p_allow_negative_balance AND v_current_balance < p_winning_bid THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  DELETE FROM ledger_entries
  WHERE entry_type = 'AUCTION_BID' AND ref_id = p_slot_id;

  v_table_label := chr(64 + v_slot.auction_table_index) || '卓';

  INSERT INTO ledger_entries (
    room_id, round_number, player_id, entry_type, amount, ref_id, note
  )
  VALUES (
    p_room_id,
    v_slot.round_number,
    p_winner_player_id,
    'AUCTION_BID',
    -p_winning_bid,
    p_slot_id,
    CASE
      WHEN p_winning_bid = 0 AND p_is_random_drawn THEN
        format('R%s %s スロット%s 抽選獲得（0 でんたトーくん）', v_slot.round_number, v_table_label, v_slot.slot_index)
      WHEN p_winning_bid = 0 THEN
        format('R%s %s スロット%s 獲得（0 でんたトーくん）', v_slot.round_number, v_table_label, v_slot.slot_index)
      ELSE
        format('R%s %s スロット%s 落札', v_slot.round_number, v_table_label, v_slot.slot_index)
    END
  );

  UPDATE auction_slots
  SET
    winner_player_id = p_winner_player_id,
    winning_bid = p_winning_bid,
    status = 'LOCKED',
    is_random_drawn = p_is_random_drawn,
    updated_by_player_id = p_updated_by_player_id
  WHERE id = p_slot_id;

  v_new_balance := v_current_balance - p_winning_bid;

  RETURN jsonb_build_object(
    'slot_id', p_slot_id,
    'winner_player_id', p_winner_player_id,
    'winning_bid', p_winning_bid,
    'new_balance', v_new_balance
  );
END;
$$;

CREATE OR REPLACE FUNCTION rpc_settle_round(
  p_room_id uuid,
  p_round_number integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room rooms%ROWTYPE;
  v_round_cfg jsonb;
  v_rank_prizes jsonb;
  v_prediction_reward integer;
  v_pool_return_rate numeric;
  v_incomplete_count integer;
  v_total_bids integer;
  v_total_return_pool numeric;
  v_daifugo_table_count integer;
  v_per_table_pool numeric;
  v_table_rec record;
  v_member_rec record;
  v_base_prize_sum integer;
  v_base_prize integer;
  v_pool_bonus integer;
  v_pred_rec record;
  v_is_hit boolean;
  v_table_winner_count integer;
  v_target_name text;
BEGIN
  SELECT * INTO v_room
  FROM rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  SELECT COUNT(*) INTO v_incomplete_count
  FROM round_assignments
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND daifugo_rank IS NULL;

  IF v_incomplete_count > 0 THEN
    RAISE EXCEPTION 'INCOMPLETE_DAIFUGO_RANKS';
  END IF;

  DELETE FROM ledger_entries
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND entry_type IN ('RANK_PRIZE', 'POOL_BONUS', 'PREDICTION_PRIZE');

  IF (v_room.settings->>'prizeConfigMode') = 'PER_ROUND'
     AND (v_room.settings->'perRoundConfigs'->(p_round_number::text)) IS NOT NULL
  THEN
    v_round_cfg := v_room.settings->'perRoundConfigs'->(p_round_number::text);
  ELSE
    v_round_cfg := v_room.settings->'sharedRoundConfig';
  END IF;

  v_rank_prizes := COALESCE(v_round_cfg->'rankPrizes', '[20000, 10000, 4000, 0, 0]'::jsonb);
  v_prediction_reward := COALESCE((v_round_cfg->>'predictionReward')::integer, 6000);
  v_pool_return_rate := COALESCE((v_room.settings->>'poolReturnRate')::numeric, 0);

  SELECT COALESCE(SUM(winning_bid), 0)::integer INTO v_total_bids
  FROM auction_slots
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND status = 'LOCKED';

  v_total_return_pool := FLOOR((v_total_bids::numeric * v_pool_return_rate) / 100.0);

  SELECT COUNT(DISTINCT daifugo_table_index) INTO v_daifugo_table_count
  FROM round_assignments
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND daifugo_table_index IS NOT NULL;

  IF v_daifugo_table_count = 0 THEN
    RAISE EXCEPTION 'NO_DAIFUGO_TABLES';
  END IF;

  v_per_table_pool := v_total_return_pool / v_daifugo_table_count::numeric;

  FOR v_table_rec IN
    SELECT DISTINCT daifugo_table_index
    FROM round_assignments
    WHERE room_id = p_room_id
      AND round_number = p_round_number
      AND daifugo_table_index IS NOT NULL
    ORDER BY daifugo_table_index
  LOOP
    SELECT COALESCE(
      SUM(COALESCE(NULLIF(v_rank_prizes->>(ra.daifugo_rank - 1), '')::integer, 0)),
      0
    )::integer
    INTO v_base_prize_sum
    FROM round_assignments ra
    WHERE ra.room_id = p_room_id
      AND ra.round_number = p_round_number
      AND ra.daifugo_table_index = v_table_rec.daifugo_table_index;

    FOR v_member_rec IN
      SELECT id, player_id, daifugo_rank
      FROM round_assignments
      WHERE room_id = p_room_id
        AND round_number = p_round_number
        AND daifugo_table_index = v_table_rec.daifugo_table_index
      ORDER BY daifugo_rank ASC
    LOOP
      v_base_prize := COALESCE(NULLIF(v_rank_prizes->>(v_member_rec.daifugo_rank - 1), '')::integer, 0);

      IF v_base_prize > 0 THEN
        INSERT INTO ledger_entries (
          room_id, round_number, player_id, entry_type, amount, ref_id, note
        )
        VALUES (
          p_room_id,
          p_round_number,
          v_member_rec.player_id,
          'RANK_PRIZE',
          v_base_prize,
          v_member_rec.id,
          format('R%s 第%s卓 %s位賞金', p_round_number, v_table_rec.daifugo_table_index, v_member_rec.daifugo_rank)
        );
      END IF;

      -- 還流プール按分（1,000単位で切り捨て／基本賞金合計0なら1位へ100%加算）
      IF v_per_table_pool > 0 THEN
        IF v_base_prize_sum = 0 THEN
          IF v_member_rec.daifugo_rank = 1 THEN
            v_pool_bonus := (FLOOR(v_per_table_pool / 1000.0) * 1000)::integer;
          ELSE
            v_pool_bonus := 0;
          END IF;
        ELSE
          v_pool_bonus := (
            FLOOR(((v_per_table_pool * v_base_prize::numeric) / v_base_prize_sum::numeric) / 1000.0) * 1000
          )::integer;
        END IF;

        IF v_pool_bonus > 0 THEN
          INSERT INTO ledger_entries (
            room_id, round_number, player_id, entry_type, amount, ref_id, note
          )
          VALUES (
            p_room_id,
            p_round_number,
            v_member_rec.player_id,
            'POOL_BONUS',
            v_pool_bonus,
            v_member_rec.id,
            format('R%s 第%s卓 還流ボーナス（%s位）', p_round_number, v_table_rec.daifugo_table_index, v_member_rec.daifugo_rank)
          );
        END IF;
      END IF;
    END LOOP;
  END LOOP;

  FOR v_pred_rec IN
    SELECT
      pr.id,
      pr.voter_player_id,
      pr.target_player_id,
      pr.is_none_selected,
      ra.auction_table_index AS voter_auction_table
    FROM predictions pr
    JOIN round_assignments ra
      ON ra.room_id = pr.room_id
     AND ra.round_number = pr.round_number
     AND ra.player_id = pr.voter_player_id
    WHERE pr.room_id = p_room_id
      AND pr.round_number = p_round_number
  LOOP
    v_is_hit := false;

    IF v_pred_rec.is_none_selected THEN
      SELECT COUNT(*) INTO v_table_winner_count
      FROM round_assignments
      WHERE room_id = p_room_id
        AND round_number = p_round_number
        AND auction_table_index = v_pred_rec.voter_auction_table
        AND daifugo_rank = 1;

      IF v_table_winner_count = 0 THEN
        v_is_hit := true;
      END IF;
    ELSE
      SELECT EXISTS (
        SELECT 1
        FROM round_assignments
        WHERE room_id = p_room_id
          AND round_number = p_round_number
          AND player_id = v_pred_rec.target_player_id
          AND daifugo_rank = 1
      ) INTO v_is_hit;
    END IF;

    IF v_is_hit AND v_prediction_reward > 0 THEN
      IF v_pred_rec.is_none_selected THEN
        v_target_name := '該当なし';
      ELSE
        SELECT name INTO v_target_name FROM players WHERE id = v_pred_rec.target_player_id;
      END IF;

      INSERT INTO ledger_entries (
        room_id, round_number, player_id, entry_type, amount, ref_id, note
      )
      VALUES (
        p_room_id,
        p_round_number,
        v_pred_rec.voter_player_id,
        'PREDICTION_PRIZE',
        v_prediction_reward,
        v_pred_rec.id,
        format('R%s 1位予想的中（%s）', p_round_number, COALESCE(v_target_name, ''))
      );
    END IF;
  END LOOP;

  UPDATE rooms
  SET
    status = CASE WHEN status = 'DAIFUGO' THEN 'SETTLEMENT' ELSE status END,
    updated_at = now()
  WHERE id = p_room_id;

  RETURN jsonb_build_object(
    'round_number', p_round_number,
    'total_bids', v_total_bids,
    'total_return_pool', v_total_return_pool,
    'daifugo_table_count', v_daifugo_table_count
  );
END;
$$;

REVOKE ALL ON FUNCTION rpc_lock_auction_slot(uuid, uuid, uuid, integer, boolean, uuid, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_lock_auction_slot(uuid, uuid, uuid, integer, boolean, uuid, boolean, boolean) TO service_role;

REVOKE ALL ON FUNCTION rpc_settle_round(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_settle_round(uuid, integer) TO service_role;
