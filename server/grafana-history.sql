-- History for Grafana's PostgreSQL data source (docs/self-hosting.md,
-- « Historique dans Grafana »). Run by hand on the server, never by a
-- migration: it creates a role. Idempotent.
--
--   ssh -i ~/.ssh/lettre-minute root@89.234.181.125 \
--     "docker exec -i supabase-db psql -U supabase_admin -d postgres -v pw=\"'<mot de passe>'\"" < server/grafana-history.sql
--
-- The role reads nothing but the views below: daily totals, no row, no
-- player id, no e-mail (auth.users carries them). The views run as their
-- owner, so grafana_history needs no grant on the tables behind them.

create schema if not exists grafana_history;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'grafana_history') then
    create role grafana_history login;
  end if;
end $$;
alter role grafana_history password :pw;
alter role grafana_history set statement_timeout = '20s';
alter role grafana_history connection limit 5;

-- Parties par jour et par plateforme (les parties de test sont exclues,
-- comme dans lm-queries.yaml).
create or replace view grafana_history.runs_daily as
  select date_trunc('day', created_at)::date as day,
         coalesce(platform, 'inconnue') as platform,
         count(*) as runs,
         count(distinct player_id) as players,
         coalesce(sum(words), 0) as words,
         round(avg(score)::numeric, 1) as avg_score
  from public.runs
  where not coalesce(test, false)
  group by 1, 2;

-- Joueurs actifs par jour (distincts sur toutes plateformes).
create or replace view grafana_history.players_daily as
  select date_trunc('day', created_at)::date as day,
         count(distinct player_id) as dau
  from public.runs
  where not coalesce(test, false)
  group by 1;

-- Comptes créés par jour et par sorte, sans identité.
create or replace view grafana_history.accounts_daily as
  select date_trunc('day', u.created_at)::date as day,
         case when u.is_anonymous then 'anonyme'
              when u.email like '%.cg@crazygames.invalid' then 'crazygames'
              when exists (select 1 from public.playgama_accounts g where g.player_id = u.id) then 'playgama'
              else 'compte nommé' end as kind,
         count(*) as accounts
  from auth.users u
  group by 1, 2;

-- Duels créés par jour.
create or replace view grafana_history.duels_daily as
  select date_trunc('day', created_at)::date as day,
         case when ranked then 'classé' else 'amis' end as kind,
         count(*) as created,
         count(*) filter (where started_at is not null) as started,
         count(*) filter (where status = 'over' and not coalesce(voided, false)) as finished
  from public.duel_tables
  group by 1, 2;

revoke all on schema public, auth from grafana_history;
revoke all on all tables in schema grafana_history from grafana_history;
grant usage on schema grafana_history to grafana_history;
grant select on all tables in schema grafana_history to grafana_history;
