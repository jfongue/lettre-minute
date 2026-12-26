-- The read-only role behind https://agent.fongue.net (docs/self-hosting.md,
-- « Lecture SQL pour une session cloud »). Run by setup.sh on the server as
-- supabase_admin, never by a migration: it creates a role. Idempotent; `pw`
-- comes from setup.sh.
\set ON_ERROR_STOP on
begin;
-- Supabase logs DDL, password included.
set local log_statement = 'none';

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'lm_agent') then
    create role lm_agent;
  end if;
end $$;
-- BYPASSRLS only lifts the policies of the tables granted below: without it
-- they would all look empty.
alter role lm_agent login noinherit nosuperuser nocreatedb nocreaterole noreplication bypassrls
  connection limit 3 password :'pw';
alter role lm_agent set default_transaction_read_only = on;
alter role lm_agent set statement_timeout = '20s';
alter role lm_agent set idle_in_transaction_session_timeout = '30s';
alter role lm_agent set temp_file_limit = '1GB';

-- A table dropped from this list loses its grant at the next run.
revoke all on all tables in schema public from lm_agent;
-- The code of a challenge lets anyone in: every column but that one. That
-- grant is by column, so the revoke above does not cover it.
do $$
declare
  v_all text;
  v_shown text;
begin
  select string_agg(quote_ident(attname), ', '), string_agg(quote_ident(attname), ', ') filter (where attname <> 'code')
    into v_all, v_shown
    from pg_attribute where attrelid = 'public.challenges'::regclass and attnum > 0 and not attisdropped;
  execute format('revoke select (%s) on public.challenges from lm_agent', v_all);
  execute format('grant select (%s) on public.challenges to lm_agent', v_shown);
end $$;
grant select on
  public.runs, public.run_words, public.profiles, public.crazygames_accounts,
  public.weekly_attempts, public.challenge_players,
  public.duel_pools, public.duel_pool_entries, public.duel_pool_pairs,
  public.board_cache, public.board_lang_cache, public.board_bans, public.bots, public.game_config
  to lm_agent;

-- pg_net opens its tables to every role, and the queued requests carry the
-- secret of the Edge functions. The roles that use it keep their access by
-- name; only « everyone », hence lm_agent, loses it.
do $$
declare
  v_role text;
begin
  if to_regnamespace('net') is null then return; end if;
  foreach v_role in array array['postgres', 'anon', 'authenticated', 'service_role', 'supabase_functions_admin'] loop
    if to_regrole(v_role) is not null then
      execute format('grant usage on schema net to %I', v_role);
    end if;
  end loop;
  revoke usage on schema net from public;
end $$;

create schema if not exists agent;
revoke all on schema agent from public;
grant usage on schema agent to lm_agent;

-- The body of the request is the query itself. STABLE is what makes PostgREST
-- open a READ ONLY transaction, and PL/pgSQL refuse anything but a read.
create or replace function agent.query(text) returns json
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare
  v_result json;
begin
  execute format(
    'with q as materialized (select * from (%s
     ) s limit 5001)
     select json_build_object(
       ''rows'', coalesce((select json_agg(lm_agent_row) from (select * from q limit 5000) lm_agent_row), ''[]''::json),
       ''truncated'', (select count(*) > 5000 from q))',
    regexp_replace($1, '[;\s]+$', ''))
    into v_result;
  return v_result;
end;
$$;
revoke all on function agent.query(text) from public;
grant execute on function agent.query(text) to lm_agent;

-- Nothing beyond the list may be readable, whatever another extension or
-- migration opened to everyone: the whole installation stops here otherwise.
do $$
declare
  v_extra text;
begin
  select string_agg(format('%I.%I', n.nspname, c.relname), ', ')
    into v_extra
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where c.relkind in ('r', 'v', 'm', 'p', 'f')
     and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname !~ '^pg_(toast|temp)'
     and has_schema_privilege('lm_agent', n.oid, 'usage')
     and has_any_column_privilege('lm_agent', c.oid, 'select')
     and not (n.nspname = 'public' and c.relname in (
       'runs', 'run_words', 'profiles', 'crazygames_accounts', 'weekly_attempts', 'challenges',
       'challenge_players', 'duel_pools', 'duel_pool_entries', 'duel_pool_pairs', 'board_cache',
       'board_lang_cache', 'board_bans', 'bots', 'game_config'));
  if v_extra is not null then
    raise exception 'lm_agent would also read: %', v_extra;
  end if;
end $$;
commit;
