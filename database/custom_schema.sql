--
-- PostgreSQL database dump
--

\restrict aFpALNVX3SQRrV8V4PyZR9nDqtrKMaK5t7U86C9wbBC7sx4BwOoQAIU0w5iCEL7

-- Dumped from database version 16.16 (Debian 16.16-1.pgdg13+1)
-- Dumped by pg_dump version 16.16 (Debian 16.16-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: custom; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA custom;


--
-- Name: unlock_all_classes_for_new_account(); Type: FUNCTION; Schema: custom; Owner: -
--

CREATE FUNCTION custom.unlock_all_classes_for_new_account() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO data."AccountCharacterClass" ("AccountId", "CharacterClassId")
  SELECT NEW."Id", cc."Id"
  FROM config."CharacterClass" cc
  WHERE cc."CanGetCreated" = true
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account_active_vault; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.account_active_vault (
    account_id uuid NOT NULL,
    active_vault smallint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    purchased_vaults smallint DEFAULT 0 NOT NULL,
    CONSTRAINT account_active_vault_active_vault_check CHECK (((active_vault >= 1) AND (active_vault <= 5))),
    CONSTRAINT account_active_vault_purchased_vaults_check CHECK (((purchased_vaults >= 0) AND (purchased_vaults <= 2)))
);


--
-- Name: account_extra_vault; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.account_extra_vault (
    account_id uuid NOT NULL,
    vault_index smallint NOT NULL,
    money bigint DEFAULT 0 NOT NULL,
    items_json jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT account_extra_vault_vault_index_check CHECK (((vault_index >= 1) AND (vault_index <= 5)))
);


--
-- Name: account_jewel_bank; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.account_jewel_bank (
    account_id uuid NOT NULL,
    bless integer DEFAULT 0 NOT NULL,
    soul integer DEFAULT 0 NOT NULL,
    chaos integer DEFAULT 0 NOT NULL,
    life integer DEFAULT 0 NOT NULL,
    creation integer DEFAULT 0 NOT NULL,
    zen_escrow bigint DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: account_vip; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.account_vip (
    account_id uuid NOT NULL,
    tier smallint DEFAULT 0 NOT NULL,
    expires_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: battle_pass_claim; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.battle_pass_claim (
    id bigint NOT NULL,
    character_id uuid NOT NULL,
    season integer NOT NULL,
    track text NOT NULL,
    level integer NOT NULL,
    reward_label text NOT NULL,
    zen_amount integer DEFAULT 0 NOT NULL,
    claimed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: battle_pass_claim_id_seq; Type: SEQUENCE; Schema: custom; Owner: -
--

CREATE SEQUENCE custom.battle_pass_claim_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: battle_pass_claim_id_seq; Type: SEQUENCE OWNED BY; Schema: custom; Owner: -
--

ALTER SEQUENCE custom.battle_pass_claim_id_seq OWNED BY custom.battle_pass_claim.id;


--
-- Name: battle_pass_reward; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.battle_pass_reward (
    season integer NOT NULL,
    level integer NOT NULL,
    track text NOT NULL,
    reward_label text NOT NULL,
    zen_amount integer DEFAULT 0 NOT NULL
);


--
-- Name: bestiary_pet_catalog; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.bestiary_pet_catalog (
    monster_number integer NOT NULL,
    monster_name text NOT NULL,
    monster_level integer DEFAULT 1 NOT NULL,
    tier text NOT NULL,
    kills_required integer NOT NULL,
    bonus_stat text NOT NULL,
    bonus_value real NOT NULL,
    bonus_label text NOT NULL
);


--
-- Name: character_battle_pass; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.character_battle_pass (
    character_id uuid NOT NULL,
    season integer DEFAULT 1 NOT NULL,
    xp integer DEFAULT 0 NOT NULL,
    level integer DEFAULT 1 NOT NULL,
    is_premium boolean DEFAULT false NOT NULL,
    claimed_free_level integer DEFAULT 0 NOT NULL,
    claimed_premium_level integer DEFAULT 0 NOT NULL,
    daily_kills integer DEFAULT 0 NOT NULL,
    weekly_kills integer DEFAULT 0 NOT NULL,
    golden_kills integer DEFAULT 0 NOT NULL,
    resets_done integer DEFAULT 0 NOT NULL,
    event_completions integer DEFAULT 0 NOT NULL,
    daily_bonus_claimed boolean DEFAULT false NOT NULL,
    weekly_bonus_claimed boolean DEFAULT false NOT NULL,
    golden_bonus_claimed boolean DEFAULT false NOT NULL,
    last_daily_reset date DEFAULT CURRENT_DATE NOT NULL,
    last_weekly_reset date DEFAULT CURRENT_DATE NOT NULL,
    daily_kill_xp integer DEFAULT 0 NOT NULL,
    daily_events integer DEFAULT 0 NOT NULL,
    daily_dungeons integer DEFAULT 0 NOT NULL,
    daily_event_bonus_claimed boolean DEFAULT false NOT NULL,
    daily_dungeon_bonus_claimed boolean DEFAULT false NOT NULL,
    weekly_resets integer DEFAULT 0 NOT NULL,
    weekly_reset_bonus_claimed boolean DEFAULT false NOT NULL
);


--
-- Name: character_bestiary; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.character_bestiary (
    character_id uuid NOT NULL,
    monster_number integer NOT NULL,
    kills integer DEFAULT 0 NOT NULL,
    unlocked_at timestamp with time zone,
    equipped boolean DEFAULT false NOT NULL
);


--
-- Name: dungeon_daily_usage; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.dungeon_daily_usage (
    account_id uuid NOT NULL,
    usage_date date NOT NULL,
    entries integer DEFAULT 0 NOT NULL
);


--
-- Name: dungeon_run; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.dungeon_run (
    id bigint NOT NULL,
    dungeon_key text NOT NULL,
    tier smallint NOT NULL,
    leader_character_id uuid NOT NULL,
    leader_name text NOT NULL,
    party_members text NOT NULL,
    party_size smallint DEFAULT 1 NOT NULL,
    duration_ms integer NOT NULL,
    completed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dungeon_run_duration_ms_check CHECK ((duration_ms > 0)),
    CONSTRAINT dungeon_run_tier_check CHECK (((tier >= 1) AND (tier <= 5)))
);


--
-- Name: dungeon_run_id_seq; Type: SEQUENCE; Schema: custom; Owner: -
--

CREATE SEQUENCE custom.dungeon_run_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: dungeon_run_id_seq; Type: SEQUENCE OWNED BY; Schema: custom; Owner: -
--

ALTER SEQUENCE custom.dungeon_run_id_seq OWNED BY custom.dungeon_run.id;


--
-- Name: market_delivery; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.market_delivery (
    id bigint NOT NULL,
    recipient_account_id uuid NOT NULL,
    source_listing_id bigint,
    reason text NOT NULL,
    item_name text NOT NULL,
    item_json jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    claimed_at timestamp with time zone
);


--
-- Name: market_delivery_id_seq; Type: SEQUENCE; Schema: custom; Owner: -
--

CREATE SEQUENCE custom.market_delivery_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: market_delivery_id_seq; Type: SEQUENCE OWNED BY; Schema: custom; Owner: -
--

ALTER SEQUENCE custom.market_delivery_id_seq OWNED BY custom.market_delivery.id;


--
-- Name: market_listing; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.market_listing (
    id bigint NOT NULL,
    seller_account_id uuid NOT NULL,
    seller_character_name text NOT NULL,
    item_group smallint NOT NULL,
    item_number smallint NOT NULL,
    item_name text NOT NULL,
    item_level smallint NOT NULL,
    durability real NOT NULL,
    has_skill boolean NOT NULL,
    has_luck boolean NOT NULL,
    option_level smallint NOT NULL,
    excellent_count smallint NOT NULL,
    is_ancient boolean NOT NULL,
    socket_count smallint NOT NULL,
    options_summary text NOT NULL,
    item_json jsonb NOT NULL,
    currency text NOT NULL,
    price bigint NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    buyer_account_id uuid,
    buyer_character_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sold_at timestamp with time zone,
    CONSTRAINT market_listing_currency_check CHECK ((currency = ANY (ARRAY['zen'::text, 'bless'::text, 'soul'::text, 'chaos'::text, 'life'::text, 'creation'::text]))),
    CONSTRAINT market_listing_price_check CHECK ((price > 0)),
    CONSTRAINT market_listing_status_check CHECK ((status = ANY (ARRAY['active'::text, 'sold'::text, 'cancelled'::text])))
);


--
-- Name: market_listing_id_seq; Type: SEQUENCE; Schema: custom; Owner: -
--

CREATE SEQUENCE custom.market_listing_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: market_listing_id_seq; Type: SEQUENCE OWNED BY; Schema: custom; Owner: -
--

ALTER SEQUENCE custom.market_listing_id_seq OWNED BY custom.market_listing.id;


--
-- Name: payment_order; Type: TABLE; Schema: custom; Owner: -
--

CREATE TABLE custom.payment_order (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    product_code text NOT NULL,
    product_name text NOT NULL,
    amount_cents integer NOT NULL,
    currency text DEFAULT 'BRL'::text NOT NULL,
    provider text DEFAULT 'simulated'::text NOT NULL,
    provider_ref text,
    pix_code text,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    paid_at timestamp with time zone,
    fulfilled_at timestamp with time zone
);


--
-- Name: battle_pass_claim id; Type: DEFAULT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.battle_pass_claim ALTER COLUMN id SET DEFAULT nextval('custom.battle_pass_claim_id_seq'::regclass);


--
-- Name: dungeon_run id; Type: DEFAULT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.dungeon_run ALTER COLUMN id SET DEFAULT nextval('custom.dungeon_run_id_seq'::regclass);


--
-- Name: market_delivery id; Type: DEFAULT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.market_delivery ALTER COLUMN id SET DEFAULT nextval('custom.market_delivery_id_seq'::regclass);


--
-- Name: market_listing id; Type: DEFAULT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.market_listing ALTER COLUMN id SET DEFAULT nextval('custom.market_listing_id_seq'::regclass);


--
-- Name: account_active_vault account_active_vault_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.account_active_vault
    ADD CONSTRAINT account_active_vault_pkey PRIMARY KEY (account_id);


--
-- Name: account_extra_vault account_extra_vault_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.account_extra_vault
    ADD CONSTRAINT account_extra_vault_pkey PRIMARY KEY (account_id, vault_index);


--
-- Name: account_jewel_bank account_jewel_bank_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.account_jewel_bank
    ADD CONSTRAINT account_jewel_bank_pkey PRIMARY KEY (account_id);


--
-- Name: account_vip account_vip_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.account_vip
    ADD CONSTRAINT account_vip_pkey PRIMARY KEY (account_id);


--
-- Name: battle_pass_claim battle_pass_claim_character_id_season_track_level_key; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.battle_pass_claim
    ADD CONSTRAINT battle_pass_claim_character_id_season_track_level_key UNIQUE (character_id, season, track, level);


--
-- Name: battle_pass_claim battle_pass_claim_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.battle_pass_claim
    ADD CONSTRAINT battle_pass_claim_pkey PRIMARY KEY (id);


--
-- Name: battle_pass_reward battle_pass_reward_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.battle_pass_reward
    ADD CONSTRAINT battle_pass_reward_pkey PRIMARY KEY (season, level, track);


--
-- Name: bestiary_pet_catalog bestiary_pet_catalog_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.bestiary_pet_catalog
    ADD CONSTRAINT bestiary_pet_catalog_pkey PRIMARY KEY (monster_number);


--
-- Name: character_battle_pass character_battle_pass_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.character_battle_pass
    ADD CONSTRAINT character_battle_pass_pkey PRIMARY KEY (character_id);


--
-- Name: character_bestiary character_bestiary_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.character_bestiary
    ADD CONSTRAINT character_bestiary_pkey PRIMARY KEY (character_id, monster_number);


--
-- Name: dungeon_daily_usage dungeon_daily_usage_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.dungeon_daily_usage
    ADD CONSTRAINT dungeon_daily_usage_pkey PRIMARY KEY (account_id, usage_date);


--
-- Name: dungeon_run dungeon_run_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.dungeon_run
    ADD CONSTRAINT dungeon_run_pkey PRIMARY KEY (id);


--
-- Name: market_delivery market_delivery_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.market_delivery
    ADD CONSTRAINT market_delivery_pkey PRIMARY KEY (id);


--
-- Name: market_listing market_listing_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.market_listing
    ADD CONSTRAINT market_listing_pkey PRIMARY KEY (id);


--
-- Name: payment_order payment_order_pkey; Type: CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.payment_order
    ADD CONSTRAINT payment_order_pkey PRIMARY KEY (id);


--
-- Name: character_bestiary_one_equipped; Type: INDEX; Schema: custom; Owner: -
--

CREATE UNIQUE INDEX character_bestiary_one_equipped ON custom.character_bestiary USING btree (character_id) WHERE equipped;


--
-- Name: idx_dungeon_run_rank; Type: INDEX; Schema: custom; Owner: -
--

CREATE INDEX idx_dungeon_run_rank ON custom.dungeon_run USING btree (dungeon_key, tier, duration_ms);


--
-- Name: market_delivery_recipient_idx; Type: INDEX; Schema: custom; Owner: -
--

CREATE INDEX market_delivery_recipient_idx ON custom.market_delivery USING btree (recipient_account_id) WHERE (claimed_at IS NULL);


--
-- Name: market_listing_status_idx; Type: INDEX; Schema: custom; Owner: -
--

CREATE INDEX market_listing_status_idx ON custom.market_listing USING btree (status, created_at DESC);


--
-- Name: payment_order_account_created_idx; Type: INDEX; Schema: custom; Owner: -
--

CREATE INDEX payment_order_account_created_idx ON custom.payment_order USING btree (account_id, created_at DESC);


--
-- Name: character_bestiary character_bestiary_monster_number_fkey; Type: FK CONSTRAINT; Schema: custom; Owner: -
--

ALTER TABLE ONLY custom.character_bestiary
    ADD CONSTRAINT character_bestiary_monster_number_fkey FOREIGN KEY (monster_number) REFERENCES custom.bestiary_pet_catalog(monster_number);


--
-- PostgreSQL database dump complete
--

\unrestrict aFpALNVX3SQRrV8V4PyZR9nDqtrKMaK5t7U86C9wbBC7sx4BwOoQAIU0w5iCEL7

-- Árvore Passiva da Forja (PoE-style passive skill tree)
CREATE TABLE IF NOT EXISTS custom.passive_tree_node (
  node_id      smallint PRIMARY KEY,
  code         text NOT NULL UNIQUE,
  kind         text NOT NULL CHECK (kind IN ('start','small','notable','keystone','socket')),
  name         text NOT NULL,
  region       text NOT NULL,
  class_start  text NULL,
  x            real NOT NULL,
  y            real NOT NULL,
  description  text NOT NULL DEFAULT '',
  enabled      boolean NOT NULL DEFAULT true,
  tree_version int  NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS custom.passive_tree_edge (
  node_a smallint NOT NULL REFERENCES custom.passive_tree_node(node_id) ON DELETE CASCADE,
  node_b smallint NOT NULL REFERENCES custom.passive_tree_node(node_id) ON DELETE CASCADE,
  PRIMARY KEY (node_a, node_b)
);

CREATE TABLE IF NOT EXISTS custom.passive_tree_effect (
  node_id    smallint NOT NULL REFERENCES custom.passive_tree_node(node_id) ON DELETE CASCADE,
  stat_key   text NOT NULL,
  value      real NOT NULL,
  aggregate  text NOT NULL CHECK (aggregate IN ('AddRaw','Multiplicate')),
  pvp_factor real NOT NULL DEFAULT 0.5,
  PRIMARY KEY (node_id, stat_key)
);

CREATE TABLE IF NOT EXISTS custom.character_passive_node (
  character_id uuid NOT NULL,
  node_id      smallint NOT NULL REFERENCES custom.passive_tree_node(node_id) ON DELETE CASCADE,
  allocated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (character_id, node_id)
);

CREATE TABLE IF NOT EXISTS custom.character_passive_state (
  character_id       uuid PRIMARY KEY,
  full_respecs       int NOT NULL DEFAULT 0,
  respecs_today      int NOT NULL DEFAULT 0,
  respec_day         date NULL,
  launch_refund_used boolean NOT NULL DEFAULT false,
  last_change_at     timestamptz NULL,
  tree_version       int NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_character_passive_node_char ON custom.character_passive_node(character_id);
