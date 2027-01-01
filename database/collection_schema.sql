--
-- PostgreSQL database dump
--

\restrict JUquQcPLVMQLTu9TiBsviLIC7DAnc4TTaTXx5NrfJut9hJBJ3oza3UAudKWBZfT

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

SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account_collection; Type: TABLE; Schema: custom; Owner: postgres
--

CREATE TABLE custom.account_collection (
    account_id uuid NOT NULL,
    entry_id smallint NOT NULL,
    tier smallint NOT NULL,
    item_level smallint DEFAULT 0 NOT NULL,
    is_excellent boolean DEFAULT false NOT NULL,
    ancient_discriminator smallint DEFAULT 0 NOT NULL,
    registered_by text DEFAULT ''::text NOT NULL,
    registered_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT account_collection_tier_check CHECK (((tier >= 0) AND (tier <= 4)))
);


ALTER TABLE custom.account_collection OWNER TO postgres;

--
-- Name: account_collection_log; Type: TABLE; Schema: custom; Owner: postgres
--

CREATE TABLE custom.account_collection_log (
    id bigint NOT NULL,
    account_id uuid NOT NULL,
    character_id uuid NOT NULL,
    character_name text NOT NULL,
    entry_id smallint NOT NULL,
    item_group smallint NOT NULL,
    item_number smallint NOT NULL,
    item_level smallint NOT NULL,
    is_excellent boolean NOT NULL,
    ancient_discriminator smallint NOT NULL,
    tier_before smallint,
    tier_after smallint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


ALTER TABLE custom.account_collection_log OWNER TO postgres;

--
-- Name: account_collection_log_id_seq; Type: SEQUENCE; Schema: custom; Owner: postgres
--

CREATE SEQUENCE custom.account_collection_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE custom.account_collection_log_id_seq OWNER TO postgres;

--
-- Name: account_collection_log_id_seq; Type: SEQUENCE OWNED BY; Schema: custom; Owner: postgres
--

ALTER SEQUENCE custom.account_collection_log_id_seq OWNED BY custom.account_collection_log.id;


--
-- Name: collection_entry; Type: TABLE; Schema: custom; Owner: postgres
--

CREATE TABLE custom.collection_entry (
    id smallint NOT NULL,
    item_group smallint NOT NULL,
    item_number smallint NOT NULL,
    name text NOT NULL,
    category text NOT NULL,
    kind text NOT NULL,
    weight real NOT NULL,
    max_tier smallint NOT NULL,
    drops_from_monsters boolean DEFAULT true NOT NULL,
    enabled boolean DEFAULT true NOT NULL
);


ALTER TABLE custom.collection_entry OWNER TO postgres;

--
-- Name: collection_set; Type: TABLE; Schema: custom; Owner: postgres
--

CREATE TABLE custom.collection_set (
    id smallint NOT NULL,
    name text NOT NULL,
    kind text NOT NULL,
    item_set_group_id uuid,
    piece_count smallint NOT NULL,
    CONSTRAINT collection_set_kind_check CHECK ((kind = ANY (ARRAY['normal'::text, 'ancient'::text])))
);


ALTER TABLE custom.collection_set OWNER TO postgres;

--
-- Name: collection_set_piece; Type: TABLE; Schema: custom; Owner: postgres
--

CREATE TABLE custom.collection_set_piece (
    set_id smallint NOT NULL,
    entry_id smallint NOT NULL,
    ancient_discriminator smallint DEFAULT 0 NOT NULL
);


ALTER TABLE custom.collection_set_piece OWNER TO postgres;

--
-- Name: account_collection_log id; Type: DEFAULT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.account_collection_log ALTER COLUMN id SET DEFAULT nextval('custom.account_collection_log_id_seq'::regclass);


--
-- Name: account_collection_log account_collection_log_pkey; Type: CONSTRAINT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.account_collection_log
    ADD CONSTRAINT account_collection_log_pkey PRIMARY KEY (id);


--
-- Name: account_collection account_collection_pkey; Type: CONSTRAINT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.account_collection
    ADD CONSTRAINT account_collection_pkey PRIMARY KEY (account_id, entry_id);


--
-- Name: collection_entry collection_entry_item_group_item_number_key; Type: CONSTRAINT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.collection_entry
    ADD CONSTRAINT collection_entry_item_group_item_number_key UNIQUE (item_group, item_number);


--
-- Name: collection_entry collection_entry_pkey; Type: CONSTRAINT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.collection_entry
    ADD CONSTRAINT collection_entry_pkey PRIMARY KEY (id);


--
-- Name: collection_set_piece collection_set_piece_pkey; Type: CONSTRAINT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.collection_set_piece
    ADD CONSTRAINT collection_set_piece_pkey PRIMARY KEY (set_id, entry_id);


--
-- Name: collection_set collection_set_pkey; Type: CONSTRAINT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.collection_set
    ADD CONSTRAINT collection_set_pkey PRIMARY KEY (id);


--
-- Name: idx_account_collection_account; Type: INDEX; Schema: custom; Owner: postgres
--

CREATE INDEX idx_account_collection_account ON custom.account_collection USING btree (account_id);


--
-- Name: idx_account_collection_log_account; Type: INDEX; Schema: custom; Owner: postgres
--

CREATE INDEX idx_account_collection_log_account ON custom.account_collection_log USING btree (account_id, created_at DESC);


--
-- Name: account_collection account_collection_entry_id_fkey; Type: FK CONSTRAINT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.account_collection
    ADD CONSTRAINT account_collection_entry_id_fkey FOREIGN KEY (entry_id) REFERENCES custom.collection_entry(id) ON DELETE CASCADE;


--
-- Name: collection_set_piece collection_set_piece_entry_id_fkey; Type: FK CONSTRAINT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.collection_set_piece
    ADD CONSTRAINT collection_set_piece_entry_id_fkey FOREIGN KEY (entry_id) REFERENCES custom.collection_entry(id) ON DELETE CASCADE;


--
-- Name: collection_set_piece collection_set_piece_set_id_fkey; Type: FK CONSTRAINT; Schema: custom; Owner: postgres
--

ALTER TABLE ONLY custom.collection_set_piece
    ADD CONSTRAINT collection_set_piece_set_id_fkey FOREIGN KEY (set_id) REFERENCES custom.collection_set(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict JUquQcPLVMQLTu9TiBsviLIC7DAnc4TTaTXx5NrfJut9hJBJ3oza3UAudKWBZfT

