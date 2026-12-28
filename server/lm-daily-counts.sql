-- One JSON object per day (Europe/Brussels), oldest first: counts only, never
-- an id or a name. Read by lm-daily-counts.sh; the definitions are in
-- docs/self-hosting.md, « Chiffres du jour en HTTPS ».
--
-- The house bots stay in the solo totals, as in the hosted project's series,
-- and are counted apart in `solo.robots`: they carry no platform, so they are
-- what fills « non_attribuee ». Today is left out: its day is not over.
set default_transaction_read_only = on;
set statement_timeout = '60s';

with
bounds as (
  select date '2026-12-01' as first_day,
         (now() at time zone 'Europe/Brussels')::date - 1 as last_day
),
days as (
  select generate_series(first_day, last_day, interval '1 day')::date as day from bounds
),
runs as (
  select r.player_id, (r.created_at at time zone 'Europe/Brussels')::date as day,
         coalesce(r.platform, 'non_attribuee') as platform,
         row_number() over (partition by r.player_id order by r.created_at, r.id) = 1 as first_run,
         exists (select 1 from public.bots b where b.id = r.player_id) as robot
    from public.runs r
   where not r.test
),
solo as (
  select day, platform, grouping(platform) = 1 as total,
         count(*) as games, count(distinct player_id) as players,
         count(*) filter (where first_run) as newcomers,
         count(*) filter (where robot) as robot_games,
         count(distinct player_id) filter (where robot) as robot_players
    from runs
   group by grouping sets ((day), (day, platform))
),
tables as (
  select t.id, (t.created_at at time zone 'Europe/Brussels')::date as day,
         coalesce(t.platform, 'non_attribuee') as platform, t.ranked, t.listed,
         t.started_at is not null as started
    from public.duel_tables t
),
duel_tables as (
  select day, platform, grouping(platform) = 1 as total,
         count(*) filter (where ranked) as ranked,
         count(*) filter (where listed and not ranked) as listed,
         count(*) filter (where not listed and not ranked) as private,
         count(*) filter (where started) as started
    from tables
   group by grouping sets ((day), (day, platform))
),
duel_players as (
  select t.day, t.platform, grouping(t.platform) = 1 as total, count(distinct s.player) as players
    from tables t join public.duel_seats s on s.table_id = t.id
   where not s.is_bot and s.player is not null
     and not exists (select 1 from public.bots b where b.id = s.player)
   group by grouping sets ((t.day), (t.day, t.platform))
),
-- Ranked play mostly happens here now: a pool is one draw several players take
-- in turn, so it makes no duel table, and its rows say no platform.
pool_games as (
  select (e.played_at at time zone 'Europe/Brussels')::date as day,
         count(*) as games, count(distinct e.player) as players
    from public.duel_pool_entries e
   where e.played_at is not null and not e.forfeited
     and not exists (select 1 from public.bots b where b.id = e.player)
   group by 1
),
platforms as (
  select day, platform from solo where not total
  union
  select day, platform from duel_tables where not total
),
by_platform as (
  select p.day, jsonb_object_agg(p.platform, jsonb_build_object(
           'parties', coalesce(s.games, 0), 'joueurs', coalesce(s.players, 0),
           'nouveaux', coalesce(s.newcomers, 0),
           'tables_classees', coalesce(t.ranked, 0),
           'tables_publiques_non_classees', coalesce(t.listed, 0),
           'tables_privees', coalesce(t.private, 0),
           'joueurs_en_duel', coalesce(d.players, 0))) as split
    from platforms p
    left join solo s on s.day = p.day and s.platform = p.platform and not s.total
    left join duel_tables t on t.day = p.day and t.platform = p.platform and not t.total
    left join duel_players d on d.day = p.day and d.platform = p.platform and not d.total
   group by p.day
)
select jsonb_build_object(
         'jour', d.day,
         'solo', jsonb_build_object(
           'parties', coalesce(s.games, 0), 'joueurs', coalesce(s.players, 0),
           'nouveaux', coalesce(s.newcomers, 0),
           'robots', jsonb_build_object('parties', coalesce(s.robot_games, 0), 'joueurs', coalesce(s.robot_players, 0))),
         'duel', jsonb_build_object(
           'tables_classees', coalesce(t.ranked, 0),
           'tables_publiques_non_classees', coalesce(t.listed, 0),
           'tables_privees', coalesce(t.private, 0),
           'tables_commencees', coalesce(t.started, 0),
           'joueurs', coalesce(p.players, 0),
           'classe_differe', jsonb_build_object('parties', coalesce(g.games, 0), 'joueurs', coalesce(g.players, 0))),
         'par_plateforme', coalesce(b.split, '{}'::jsonb))
  from days d
  left join solo s on s.day = d.day and s.total
  left join duel_tables t on t.day = d.day and t.total
  left join duel_players p on p.day = d.day and p.total
  left join pool_games g on g.day = d.day
  left join by_platform b on b.day = d.day
 order by d.day;
