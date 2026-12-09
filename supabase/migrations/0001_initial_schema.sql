-- ============================================================================
-- 大富豪 × オークション投資ゲーム コンパニオンWebアプリ
-- Migration: 0001_initial_schema.sql
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. ENUM Types
-- ----------------------------------------------------------------------------

CREATE TYPE room_status AS ENUM (
  'LOBBY',
  'AUCTION',
  'PREDICTION',
  'DAIFUGO',
  'SETTLEMENT',
  'FINISHED'
);

CREATE TYPE slot_status AS ENUM (
  'OPEN',
  'REVEALED',
  'LOCKED'
);

CREATE TYPE ledger_entry_type AS ENUM (
  'INITIAL',
  'ROUND_GRANT',
  'AUCTION_BID',
  'RANK_PRIZE',
  'POOL_BONUS',
  'PREDICTION_PRIZE'
);

-- ----------------------------------------------------------------------------
-- 2. Utility Trigger Function for updated_at
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Core Tables
-- ----------------------------------------------------------------------------

-- 3.1 rooms (公開状態・設定)
CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(4) NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{4}$'),
  status room_status NOT NULL DEFAULT 'LOBBY',
  current_round integer NOT NULL DEFAULT 0 CHECK (current_round >= 0),
  is_prediction_locked boolean NOT NULL DEFAULT false,
  settings jsonb NOT NULL DEFAULT '{
    "totalRounds": 3,
    "tableCount": 3,
    "slotsPerTable": 5,
    "initialBalance": 30000,
    "poolReturnRate": 0,
    "auctionMode": "FLIPBOARD",
    "cardVisibility": "COUNT_ONLY",
    "prizeConfigMode": "SHARED",
    "sharedRoundConfig": {
      "roundGrant": 5000,
      "rankPrizes": [20000, 10000, 4000, 0, 0],
      "predictionReward": 6000
    },
    "perRoundConfigs": {}
  }'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_rooms_updated_at
  BEFORE UPDATE ON rooms
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3.2 room_secrets (管理者パスワードハッシュ: クライアント直接参照禁止)
CREATE TABLE room_secrets (
  room_id uuid PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
  admin_password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_room_secrets_updated_at
  BEFORE UPDATE ON room_secrets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3.3 players (プレイヤー公開情報)
CREATE TABLE players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  name varchar(30) NOT NULL CHECK (char_length(btrim(name)) >= 1),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, name)
);

CREATE INDEX idx_players_room_id ON players(room_id);

-- 3.4 player_sessions (セッショントークン: クライアント直接参照禁止)
CREATE TABLE player_sessions (
  player_id uuid PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  session_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_player_sessions_room_token ON player_sessions(room_id, session_token);

CREATE TRIGGER trg_player_sessions_updated_at
  BEFORE UPDATE ON player_sessions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3.5 round_assignments (ラウンド毎の卓配分と大富豪順位)
CREATE TABLE round_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number >= 1),
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  auction_table_index integer NOT NULL CHECK (auction_table_index BETWEEN 1 AND 26),
  daifugo_table_index integer CHECK (daifugo_table_index BETWEEN 1 AND 26),
  daifugo_rank integer CHECK (daifugo_rank >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, round_number, player_id)
);

CREATE INDEX idx_round_assignments_room_round
  ON round_assignments(room_id, round_number);

CREATE INDEX idx_round_assignments_auction_table
  ON round_assignments(room_id, round_number, auction_table_index);

CREATE INDEX idx_round_assignments_daifugo_table
  ON round_assignments(room_id, round_number, daifugo_table_index);

-- 同一大富豪卓内での順位重複をDBレベルで禁止
CREATE UNIQUE INDEX uq_round_assignments_daifugo_rank
  ON round_assignments(room_id, round_number, daifugo_table_index, daifugo_rank)
  WHERE daifugo_table_index IS NOT NULL AND daifugo_rank IS NOT NULL;

CREATE TRIGGER trg_round_assignments_updated_at
  BEFORE UPDATE ON round_assignments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3.6 auction_slots (出品スロット: 二重計上防止の一意制約付き)
CREATE TABLE auction_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number >= 1),
  auction_table_index integer NOT NULL CHECK (auction_table_index BETWEEN 1 AND 26),
  slot_index integer NOT NULL CHECK (slot_index >= 1),
  winner_player_id uuid REFERENCES players(id) ON DELETE SET NULL,
  winning_bid integer NOT NULL DEFAULT 0 CHECK (winning_bid >= 0),
  status slot_status NOT NULL DEFAULT 'OPEN',
  is_random_drawn boolean NOT NULL DEFAULT false,
  drawn_candidates uuid[],
  drawn_winner_id uuid REFERENCES players(id) ON DELETE SET NULL,
  drawn_at timestamptz,
  updated_by_player_id uuid REFERENCES players(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, round_number, auction_table_index, slot_index)
);

CREATE INDEX idx_auction_slots_room_round_table
  ON auction_slots(room_id, round_number, auction_table_index);

CREATE INDEX idx_auction_slots_winner_locked
  ON auction_slots(room_id, winner_player_id)
  WHERE status = 'LOCKED' AND winner_player_id IS NOT NULL;

CREATE TRIGGER trg_auction_slots_updated_at
  BEFORE UPDATE ON auction_slots
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3.7 sealed_bids (封印入札額: 開票までクライアント直接参照禁止)
CREATE TABLE sealed_bids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  slot_id uuid NOT NULL REFERENCES auction_slots(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  bid_amount integer NOT NULL CHECK (bid_amount >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (slot_id, player_id)
);

CREATE INDEX idx_sealed_bids_slot_id ON sealed_bids(slot_id);

CREATE TRIGGER trg_sealed_bids_updated_at
  BEFORE UPDATE ON sealed_bids
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3.8 sealed_bid_receipts (封印入札の提出済みフラグのみ公開・Realtime同期用)
CREATE TABLE sealed_bid_receipts (
  slot_id uuid NOT NULL REFERENCES auction_slots(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (slot_id, player_id)
);

CREATE INDEX idx_sealed_bid_receipts_room_slot ON sealed_bid_receipts(room_id, slot_id);

-- 3.9 predictions (1位予想・秘密投票: 精算までクライアント直接参照禁止)
CREATE TABLE predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number >= 1),
  voter_player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  target_player_id uuid REFERENCES players(id) ON DELETE CASCADE,
  is_none_selected boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, round_number, voter_player_id),
  CHECK (
    (is_none_selected = true AND target_player_id IS NULL)
    OR (is_none_selected = false AND target_player_id IS NOT NULL)
  ),
  CHECK (target_player_id IS NULL OR target_player_id <> voter_player_id)
);

CREATE INDEX idx_predictions_room_round ON predictions(room_id, round_number);

CREATE TRIGGER trg_predictions_updated_at
  BEFORE UPDATE ON predictions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 3.10 prediction_receipts (1位予想の投票済みフラグのみ公開・Realtime同期用)
CREATE TABLE prediction_receipts (
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round_number integer NOT NULL CHECK (round_number >= 1),
  voter_player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, round_number, voter_player_id)
);

-- 3.11 ledger_entries (元帳: すべての資金増減の唯一の真実)
CREATE TABLE ledger_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round_number integer NOT NULL DEFAULT 0 CHECK (round_number >= 0),
  player_id uuid NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  entry_type ledger_entry_type NOT NULL,
  amount integer NOT NULL,
  ref_id uuid,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_ledger_entries_room_player
  ON ledger_entries(room_id, player_id, created_at);

CREATE INDEX idx_ledger_entries_room_round_type
  ON ledger_entries(room_id, round_number, entry_type);

CREATE UNIQUE INDEX uq_ledger_initial_player
  ON ledger_entries(room_id, player_id)
  WHERE entry_type = 'INITIAL';

CREATE UNIQUE INDEX uq_ledger_round_grant
  ON ledger_entries(room_id, round_number, player_id)
  WHERE entry_type = 'ROUND_GRANT';

CREATE UNIQUE INDEX uq_ledger_auction_bid_ref
  ON ledger_entries(ref_id)
  WHERE entry_type = 'AUCTION_BID' AND ref_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. Analytical View (残高 & 持ち込み枚数の決定論的集計)
--    ※ 持ち込み枚数は必ず auction_slots(status='LOCKED') から集計（0円落札含む）
--    ※ cardVisibility='PRIVATE' 保護のため service_role 専用とし、API層でマスクする
-- ----------------------------------------------------------------------------

CREATE OR REPLACE VIEW player_summaries AS
SELECT
  p.id AS player_id,
  p.room_id,
  p.name,
  p.is_active,
  p.created_at,
  COALESCE(l.balance, 0)::integer AS balance,
  COALESCE(s.card_count, 0)::integer AS card_count,
  COALESCE(l.total_bid_spent, 0)::integer AS total_bid_spent,
  COALESCE(l.total_prize_won, 0)::integer AS total_prize_won,
  COALESCE(l.prediction_hits, 0)::integer AS prediction_hits
FROM players p
LEFT JOIN (
  SELECT
    player_id,
    SUM(amount) AS balance,
    SUM(CASE WHEN entry_type = 'AUCTION_BID' THEN -amount ELSE 0 END) AS total_bid_spent,
    SUM(CASE WHEN entry_type IN ('RANK_PRIZE', 'POOL_BONUS', 'PREDICTION_PRIZE') THEN amount ELSE 0 END) AS total_prize_won,
    COUNT(*) FILTER (WHERE entry_type = 'PREDICTION_PRIZE' AND amount > 0) AS prediction_hits
  FROM ledger_entries
  GROUP BY player_id
) l ON l.player_id = p.id
LEFT JOIN (
  SELECT
    winner_player_id AS player_id,
    COUNT(*) AS card_count
  FROM auction_slots
  WHERE status = 'LOCKED' AND winner_player_id IS NOT NULL
  GROUP BY winner_player_id
) s ON s.player_id = p.id;

REVOKE ALL ON player_summaries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON player_summaries TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
--    - 秘密テーブル: anon / authenticated からのアクセスを完全遮断
--    - 公開テーブル: SELECTのみ許可（書き込みはすべてRoute Handler + service_role経由）
-- ----------------------------------------------------------------------------

ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE round_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE auction_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE sealed_bids ENABLE ROW LEVEL SECURITY;
ALTER TABLE sealed_bid_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE prediction_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;

-- 公開テーブルの読み取り専用ポリシー（Realtime購読用）
CREATE POLICY anon_select_rooms ON rooms
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY anon_select_players ON players
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY anon_select_round_assignments ON round_assignments
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY anon_select_auction_slots ON auction_slots
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY anon_select_sealed_bid_receipts ON sealed_bid_receipts
  FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY anon_select_prediction_receipts ON prediction_receipts
  FOR SELECT TO anon, authenticated USING (true);

-- room_secrets / player_sessions / sealed_bids / predictions / ledger_entries は
-- 意図的にポリシーなし（全遮断: API層が権限・公開範囲に応じてマスクして返却）

-- ----------------------------------------------------------------------------
-- 6. Supabase Realtime Publication
--    ※ 資金更新時は rooms / auction_slots の更新イベントをトリガーに状態同期する
-- ----------------------------------------------------------------------------

ALTER PUBLICATION supabase_realtime ADD TABLE
  rooms,
  players,
  round_assignments,
  auction_slots,
  sealed_bid_receipts,
  prediction_receipts;

-- ----------------------------------------------------------------------------
-- 7. Atomic & Idempotent RPC Functions (service_role 専用)
-- ----------------------------------------------------------------------------

-- 7.1 ラウンド開始（卓配分・スロット初期化・初期資金/ラウンド支給を冪等に実行）
CREATE OR REPLACE FUNCTION rpc_start_round(
  p_room_id uuid,
  p_round_number integer,
  p_assignments jsonb, -- [{"player_id": "...", "auction_table_index": 1}, ...]
  p_slots_per_table integer,
  p_initial_balance integer,
  p_round_grant integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_table_idx integer;
  v_slot_idx integer;
  v_player_id uuid;
BEGIN
  -- ルーム行をロックして二重実行を防止
  PERFORM 1 FROM rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  -- 当該ラウンドの既存割当・スロット・元帳をリセット（冪等化）
  DELETE FROM ledger_entries
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND entry_type IN ('AUCTION_BID', 'RANK_PRIZE', 'POOL_BONUS', 'PREDICTION_PRIZE');

  DELETE FROM auction_slots
  WHERE room_id = p_room_id AND round_number = p_round_number;

  DELETE FROM round_assignments
  WHERE room_id = p_room_id AND round_number = p_round_number;

  DELETE FROM predictions
  WHERE room_id = p_room_id AND round_number = p_round_number;

  DELETE FROM prediction_receipts
  WHERE room_id = p_room_id AND round_number = p_round_number;

  -- オークション卓割当を登録
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_assignments)
  LOOP
    v_player_id := (v_item->>'player_id')::uuid;
    v_table_idx := (v_item->>'auction_table_index')::integer;

    INSERT INTO round_assignments (room_id, round_number, player_id, auction_table_index)
    VALUES (p_room_id, p_round_number, v_player_id, v_table_idx);
  END LOOP;

  -- 各オークション卓の出品スロットを生成
  FOR v_table_idx IN
    SELECT DISTINCT auction_table_index
    FROM round_assignments
    WHERE room_id = p_room_id AND round_number = p_round_number
    ORDER BY auction_table_index
  LOOP
    FOR v_slot_idx IN 1..p_slots_per_table
    LOOP
      INSERT INTO auction_slots (
        room_id, round_number, auction_table_index, slot_index, status
      )
      VALUES (
        p_room_id, p_round_number, v_table_idx, v_slot_idx, 'OPEN'
      );
    END LOOP;
  END LOOP;

  -- 初期資金（R1）またはラウンド追加支給（R2以降）を冪等に計上
  IF p_round_number = 1 THEN
    DELETE FROM ledger_entries
    WHERE room_id = p_room_id AND entry_type = 'INITIAL';

    INSERT INTO ledger_entries (room_id, round_number, player_id, entry_type, amount, note)
    SELECT
      p_room_id,
      0,
      ra.player_id,
      'INITIAL',
      p_initial_balance,
      '初期資金支給'
    FROM round_assignments ra
    WHERE ra.room_id = p_room_id AND ra.round_number = 1;
  ELSE
    DELETE FROM ledger_entries
    WHERE room_id = p_room_id
      AND round_number = p_round_number
      AND entry_type = 'ROUND_GRANT';

    IF p_round_grant <> 0 THEN
      INSERT INTO ledger_entries (room_id, round_number, player_id, entry_type, amount, note)
      SELECT
        p_room_id,
        p_round_number,
        ra.player_id,
        'ROUND_GRANT',
        p_round_grant,
        format('R%s 開始追加支給', p_round_number)
      FROM round_assignments ra
      WHERE ra.room_id = p_room_id AND ra.round_number = p_round_number;
    END IF;
  END IF;

  -- ルーム状態を AUCTION へ遷移
  UPDATE rooms
  SET
    status = 'AUCTION',
    current_round = p_round_number,
    is_prediction_locked = false
  WHERE id = p_room_id;
END;
$$;

-- 7.2 スロット落札確定・修正（排他ロック・残高チェック・元帳同期）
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
  IF p_winning_bid < 0 THEN
    RAISE EXCEPTION 'INVALID_BID_AMOUNT';
  END IF;

  -- スロット行を排他ロック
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

  -- 落札者が当該オークション卓のメンバーか検証
  PERFORM 1
  FROM round_assignments
  WHERE room_id = p_room_id
    AND round_number = v_slot.round_number
    AND auction_table_index = v_slot.auction_table_index
    AND player_id = p_winner_player_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLAYER_NOT_IN_AUCTION_TABLE';
  END IF;

  -- 同一プレイヤーの同時確定による残高超過を防ぐためプレイヤー行をロック
  PERFORM 1 FROM players WHERE id = p_winner_player_id FOR UPDATE;

  -- このスロット自身の既存AUCTION_BIDを除いた現在残高を算出
  SELECT COALESCE(SUM(amount), 0)::integer
  INTO v_current_balance
  FROM ledger_entries
  WHERE room_id = p_room_id
    AND player_id = p_winner_player_id
    AND NOT (entry_type = 'AUCTION_BID' AND ref_id = p_slot_id);

  IF NOT p_allow_negative_balance AND v_current_balance < p_winning_bid THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  -- 既存元帳エントリを削除して再登録（冪等）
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

-- 7.3 スロット確定取り消し（元帳から落札支払を削除しOPENへ戻す）
CREATE OR REPLACE FUNCTION rpc_unlock_auction_slot(
  p_room_id uuid,
  p_slot_id uuid,
  p_updated_by_player_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM 1 FROM auction_slots
  WHERE id = p_slot_id AND room_id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SLOT_NOT_FOUND';
  END IF;

  DELETE FROM ledger_entries
  WHERE entry_type = 'AUCTION_BID' AND ref_id = p_slot_id;

  -- 封印入札モードでのやり直し時に旧入札が残らないよう削除
  DELETE FROM sealed_bids
  WHERE slot_id = p_slot_id;

  DELETE FROM sealed_bid_receipts
  WHERE slot_id = p_slot_id;

  UPDATE auction_slots
  SET
    winner_player_id = NULL,
    winning_bid = 0,
    status = 'OPEN',
    is_random_drawn = false,
    drawn_candidates = NULL,
    drawn_winner_id = NULL,
    drawn_at = NULL,
    updated_by_player_id = p_updated_by_player_id
  WHERE id = p_slot_id;
END;
$$;

-- 7.4 封印入札の提出（順次進行制御・残高チェック・公開レシート同期）
CREATE OR REPLACE FUNCTION rpc_submit_sealed_bid(
  p_room_id uuid,
  p_slot_id uuid,
  p_player_id uuid,
  p_bid_amount integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room rooms%ROWTYPE;
  v_slot auction_slots%ROWTYPE;
  v_active_slot_id uuid;
  v_balance integer;
  v_active_member_count integer;
  v_submitted_count integer;
BEGIN
  IF p_bid_amount < 0 THEN
    RAISE EXCEPTION 'INVALID_BID_AMOUNT';
  END IF;

  SELECT * INTO v_room FROM rooms WHERE id = p_room_id;
  IF NOT FOUND OR v_room.status <> 'AUCTION' THEN
    RAISE EXCEPTION 'NOT_IN_AUCTION_PHASE';
  END IF;

  SELECT * INTO v_slot
  FROM auction_slots
  WHERE id = p_slot_id AND room_id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SLOT_NOT_FOUND';
  END IF;

  IF v_slot.status <> 'OPEN' THEN
    RAISE EXCEPTION 'SLOT_NOT_OPEN';
  END IF;

  -- 1卓につき同時に開ける未確定スロットを先頭の1つに制限（残高二重ベット防止）
  SELECT id INTO v_active_slot_id
  FROM auction_slots
  WHERE room_id = p_room_id
    AND round_number = v_slot.round_number
    AND auction_table_index = v_slot.auction_table_index
    AND status <> 'LOCKED'
  ORDER BY slot_index ASC
  LIMIT 1;

  IF v_active_slot_id <> p_slot_id THEN
    RAISE EXCEPTION 'PREVIOUS_SLOT_NOT_LOCKED';
  END IF;

  -- 卓所属検証
  PERFORM 1
  FROM round_assignments
  WHERE room_id = p_room_id
    AND round_number = v_slot.round_number
    AND auction_table_index = v_slot.auction_table_index
    AND player_id = p_player_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PLAYER_NOT_IN_AUCTION_TABLE';
  END IF;

  -- 現在残高チェック
  PERFORM 1 FROM players WHERE id = p_player_id FOR UPDATE;
  SELECT COALESCE(SUM(amount), 0)::integer INTO v_balance
  FROM ledger_entries
  WHERE room_id = p_room_id AND player_id = p_player_id;

  IF p_bid_amount > v_balance THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  -- 秘密入札テーブルと公開レシートを同期更新
  INSERT INTO sealed_bids (room_id, slot_id, player_id, bid_amount)
  VALUES (p_room_id, p_slot_id, p_player_id, p_bid_amount)
  ON CONFLICT (slot_id, player_id)
  DO UPDATE SET bid_amount = EXCLUDED.bid_amount, updated_at = now();

  INSERT INTO sealed_bid_receipts (slot_id, room_id, player_id, submitted_at)
  VALUES (p_slot_id, p_room_id, p_player_id, now())
  ON CONFLICT (slot_id, player_id)
  DO UPDATE SET submitted_at = now();

  -- アクティブ卓メンバー全員が提出完了したか判定
  SELECT COUNT(*) INTO v_active_member_count
  FROM round_assignments ra
  JOIN players p ON p.id = ra.player_id
  WHERE ra.room_id = p_room_id
    AND ra.round_number = v_slot.round_number
    AND ra.auction_table_index = v_slot.auction_table_index
    AND p.is_active = true;

  SELECT COUNT(*) INTO v_submitted_count
  FROM sealed_bid_receipts sbr
  JOIN players p ON p.id = sbr.player_id
  WHERE sbr.slot_id = p_slot_id
    AND p.is_active = true;

  RETURN jsonb_build_object(
    'slot_id', p_slot_id,
    'all_submitted', (v_submitted_count >= v_active_member_count AND v_active_member_count > 0),
    'submitted_count', v_submitted_count,
    'active_member_count', v_active_member_count
  );
END;
$$;

-- 7.5 封印入札の開票（単独最高額の自動セット／同額時はCOM抽選候補を自動セット）
CREATE OR REPLACE FUNCTION rpc_reveal_sealed_slot(
  p_room_id uuid,
  p_slot_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slot auction_slots%ROWTYPE;
  v_max_bid integer;
  v_top_players uuid[];
  v_top_count integer;
BEGIN
  SELECT * INTO v_slot
  FROM auction_slots
  WHERE id = p_slot_id AND room_id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SLOT_NOT_FOUND';
  END IF;

  IF v_slot.status = 'LOCKED' THEN
    RAISE EXCEPTION 'SLOT_ALREADY_LOCKED';
  END IF;

  -- 未提出のアクティブ卓メンバーは 0 偽円として集計
  WITH table_bids AS (
    SELECT
      ra.player_id,
      COALESCE(sb.bid_amount, 0) AS bid_amount
    FROM round_assignments ra
    JOIN players p ON p.id = ra.player_id
    LEFT JOIN sealed_bids sb
      ON sb.slot_id = p_slot_id AND sb.player_id = ra.player_id
    WHERE ra.room_id = p_room_id
      AND ra.round_number = v_slot.round_number
      AND ra.auction_table_index = v_slot.auction_table_index
      AND p.is_active = true
  ),
  max_row AS (
    SELECT COALESCE(MAX(bid_amount), 0) AS max_bid FROM table_bids
  )
  SELECT
    mr.max_bid,
    ARRAY_AGG(tb.player_id ORDER BY tb.player_id)
  INTO v_max_bid, v_top_players
  FROM table_bids tb, max_row mr
  WHERE tb.bid_amount = mr.max_bid
  GROUP BY mr.max_bid;

  v_top_count := COALESCE(array_length(v_top_players, 1), 0);

  IF v_top_count = 1 THEN
    UPDATE auction_slots
    SET
      status = 'REVEALED',
      winner_player_id = v_top_players[1],
      winning_bid = v_max_bid,
      drawn_candidates = NULL,
      drawn_winner_id = NULL
    WHERE id = p_slot_id;
  ELSE
    UPDATE auction_slots
    SET
      status = 'REVEALED',
      winner_player_id = NULL,
      winning_bid = v_max_bid,
      drawn_candidates = v_top_players,
      drawn_winner_id = NULL
    WHERE id = p_slot_id;
  END IF;

  RETURN jsonb_build_object(
    'slot_id', p_slot_id,
    'max_bid', COALESCE(v_max_bid, 0),
    'top_players', COALESCE(to_jsonb(v_top_players), '[]'::jsonb),
    'is_tie', (v_top_count <> 1)
  );
END;
$$;

-- 7.6 1位予想・秘密投票（同一オークション卓検証・全員完了時の自動ロック）
CREATE OR REPLACE FUNCTION rpc_submit_prediction(
  p_room_id uuid,
  p_round_number integer,
  p_voter_player_id uuid,
  p_target_player_id uuid,
  p_is_none_selected boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_room rooms%ROWTYPE;
  v_voter_table integer;
  v_target_table integer;
  v_active_count integer;
  v_voted_count integer;
  v_locked boolean := false;
BEGIN
  SELECT * INTO v_room
  FROM rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  IF v_room.status <> 'PREDICTION' OR v_room.current_round <> p_round_number THEN
    RAISE EXCEPTION 'NOT_IN_PREDICTION_PHASE';
  END IF;

  IF v_room.is_prediction_locked THEN
    RAISE EXCEPTION 'PREDICTION_LOCKED';
  END IF;

  SELECT auction_table_index INTO v_voter_table
  FROM round_assignments
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND player_id = p_voter_player_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'VOTER_NOT_ASSIGNED';
  END IF;

  IF NOT p_is_none_selected THEN
    IF p_target_player_id IS NULL OR p_target_player_id = p_voter_player_id THEN
      RAISE EXCEPTION 'INVALID_PREDICTION_TARGET';
    END IF;

    SELECT auction_table_index INTO v_target_table
    FROM round_assignments
    WHERE room_id = p_room_id
      AND round_number = p_round_number
      AND player_id = p_target_player_id;

    IF NOT FOUND OR v_target_table <> v_voter_table THEN
      RAISE EXCEPTION 'TARGET_NOT_IN_SAME_AUCTION_TABLE';
    END IF;
  END IF;

  INSERT INTO predictions (
    room_id, round_number, voter_player_id, target_player_id, is_none_selected
  )
  VALUES (
    p_room_id,
    p_round_number,
    p_voter_player_id,
    CASE WHEN p_is_none_selected THEN NULL ELSE p_target_player_id END,
    p_is_none_selected
  )
  ON CONFLICT (room_id, round_number, voter_player_id)
  DO UPDATE SET
    target_player_id = EXCLUDED.target_player_id,
    is_none_selected = EXCLUDED.is_none_selected,
    updated_at = now();

  INSERT INTO prediction_receipts (room_id, round_number, voter_player_id, submitted_at)
  VALUES (p_room_id, p_round_number, p_voter_player_id, now())
  ON CONFLICT (room_id, round_number, voter_player_id)
  DO UPDATE SET submitted_at = now();

  -- アクティブ参加者全員の投票完了チェック
  SELECT COUNT(*) INTO v_active_count
  FROM round_assignments ra
  JOIN players p ON p.id = ra.player_id
  WHERE ra.room_id = p_room_id
    AND ra.round_number = p_round_number
    AND p.is_active = true;

  SELECT COUNT(*) INTO v_voted_count
  FROM prediction_receipts pr
  JOIN players p ON p.id = pr.voter_player_id
  WHERE pr.room_id = p_room_id
    AND pr.round_number = p_round_number
    AND p.is_active = true;

  IF v_active_count > 0 AND v_voted_count >= v_active_count THEN
    UPDATE rooms SET is_prediction_locked = true WHERE id = p_room_id;
    v_locked := true;
  END IF;

  RETURN jsonb_build_object(
    'voted_count', v_voted_count,
    'active_count', v_active_count,
    'is_prediction_locked', v_locked
  );
END;
$$;

-- 7.7 大富豪卓の着順確定・修正（1..Nの重複なし・欠損なしを厳密検証）
CREATE OR REPLACE FUNCTION rpc_save_daifugo_ranks(
  p_room_id uuid,
  p_round_number integer,
  p_daifugo_table_index integer,
  p_ranks jsonb -- [{"player_id": "...", "rank": 1}, ...]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_table_size integer;
  v_input_count integer;
  v_distinct_players integer;
  v_distinct_ranks integer;
  v_min_rank integer;
  v_max_rank integer;
  v_item jsonb;
BEGIN
  PERFORM 1 FROM rooms WHERE id = p_room_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ROOM_NOT_FOUND';
  END IF;

  SELECT COUNT(*) INTO v_table_size
  FROM round_assignments
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND daifugo_table_index = p_daifugo_table_index;

  IF v_table_size = 0 THEN
    RAISE EXCEPTION 'DAIFUGO_TABLE_NOT_FOUND';
  END IF;

  SELECT
    COUNT(*),
    COUNT(DISTINCT (elem->>'player_id')::uuid),
    COUNT(DISTINCT (elem->>'rank')::integer),
    MIN((elem->>'rank')::integer),
    MAX((elem->>'rank')::integer)
  INTO
    v_input_count,
    v_distinct_players,
    v_distinct_ranks,
    v_min_rank,
    v_max_rank
  FROM jsonb_array_elements(p_ranks) AS elem;

  IF v_input_count <> v_table_size
     OR v_distinct_players <> v_table_size
     OR v_distinct_ranks <> v_table_size
     OR v_min_rank <> 1
     OR v_max_rank <> v_table_size
  THEN
    RAISE EXCEPTION 'INVALID_RANKS_PAYLOAD';
  END IF;

  -- 一時的にNULL化して部分一意インデックス衝突を回避しつつ再設定
  UPDATE round_assignments
  SET daifugo_rank = NULL
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND daifugo_table_index = p_daifugo_table_index;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_ranks)
  LOOP
    UPDATE round_assignments
    SET daifugo_rank = (v_item->>'rank')::integer
    WHERE room_id = p_room_id
      AND round_number = p_round_number
      AND daifugo_table_index = p_daifugo_table_index
      AND player_id = (v_item->>'player_id')::uuid;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'PLAYER_NOT_IN_DAIFUGO_TABLE';
    END IF;
  END LOOP;
END;
$$;

-- 7.8 ラウンド精算（冪等：順位賞金＋還流プール按分＋1位予想的中報酬を再計算）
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

  -- 全員の着順が入力済みか検証
  SELECT COUNT(*) INTO v_incomplete_count
  FROM round_assignments
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND daifugo_rank IS NULL;

  IF v_incomplete_count > 0 THEN
    RAISE EXCEPTION 'INCOMPLETE_DAIFUGO_RANKS';
  END IF;

  -- 冪等性担保：当該ラウンドの精算系元帳エントリを全削除して再生成
  DELETE FROM ledger_entries
  WHERE room_id = p_room_id
    AND round_number = p_round_number
    AND entry_type IN ('RANK_PRIZE', 'POOL_BONUS', 'PREDICTION_PRIZE');

  -- ラウンド別／共通設定を解決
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

  -- 当該ラウンドの全卓総落札額と還流プールを算出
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

  -- 各大富豪卓ごとに順位賞金＋還流ボーナスを計上
  FOR v_table_rec IN
    SELECT DISTINCT daifugo_table_index
    FROM round_assignments
    WHERE room_id = p_room_id
      AND round_number = p_round_number
      AND daifugo_table_index IS NOT NULL
    ORDER BY daifugo_table_index
  LOOP
    -- 卓内の基本順位賞金合計（ゼロ除算防止用・JSON null安全キャスト）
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

  -- 1位予想の的中判定＆報酬計上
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
      -- 元オークション卓の全メンバー（自分を含む）の中で大富豪1位が0人の場合のみ的中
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
      -- 投票相手がどの大富豪卓かに関わらず1位であれば的中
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

  -- DAIFUGO から SETTLEMENT へ遷移（再精算時は現在ステータスを維持しつつ updated_at を更新しRealtime通知）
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

-- RPC実行権限を service_role のみに限定（anon / authenticated から直接呼ばせない）
REVOKE ALL ON FUNCTION rpc_start_round(uuid, integer, jsonb, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_start_round(uuid, integer, jsonb, integer, integer, integer) TO service_role;

REVOKE ALL ON FUNCTION rpc_lock_auction_slot(uuid, uuid, uuid, integer, boolean, uuid, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_lock_auction_slot(uuid, uuid, uuid, integer, boolean, uuid, boolean, boolean) TO service_role;

REVOKE ALL ON FUNCTION rpc_unlock_auction_slot(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_unlock_auction_slot(uuid, uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION rpc_submit_sealed_bid(uuid, uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_submit_sealed_bid(uuid, uuid, uuid, integer) TO service_role;

REVOKE ALL ON FUNCTION rpc_reveal_sealed_slot(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_reveal_sealed_slot(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION rpc_submit_prediction(uuid, integer, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_submit_prediction(uuid, integer, uuid, uuid, boolean) TO service_role;

REVOKE ALL ON FUNCTION rpc_save_daifugo_ranks(uuid, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_save_daifugo_ranks(uuid, integer, integer, jsonb) TO service_role;

REVOKE ALL ON FUNCTION rpc_settle_round(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION rpc_settle_round(uuid, integer) TO service_role;
