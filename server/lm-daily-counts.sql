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
         r.id, r.created_at, r.sent_at,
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
         t.started_at is not null as started,
         extract(epoch from t.started_at - t.created_at) as wait,
         t.status = 'over' and not t.voided as finished
    from public.duel_tables t
),
duel_tables as (
  select day, platform, grouping(platform) = 1 as total,
         count(*) filter (where ranked) as ranked,
         count(*) filter (where listed and not ranked) as listed,
         count(*) filter (where not listed and not ranked) as private,
         count(*) filter (where started) as started,
         count(*) filter (where started and not finished) as unfinished,
         round(percentile_cont(0.5) within group (order by wait)) as wait_median,
         round(percentile_cont(0.9) within group (order by wait)) as wait_p90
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
-- A player arrives with their first run, on its platform, and is back when
-- they play again exactly one or seven days later, on any platform. A day not
-- over yet gives null, not zero.
active as (select distinct player_id, day from runs),
retention as (
  select day, jsonb_object_agg(platform, jsonb_build_object('nouveaux', n,
           'j1', case when day + 1 <= (select last_day from bounds) then d1 end,
           'j7', case when day + 7 <= (select last_day from bounds) then d7 end)) as split
    from (
      select a.day, a.platform, count(*) as n, count(one.day) as d1, count(seven.day) as d7
        from runs a
        left join active one on one.player_id = a.player_id and one.day = a.day + 1
        left join active seven on seven.player_id = a.player_id and seven.day = a.day + 7
       where a.first_run and not a.robot
       group by a.day, a.platform
    ) arrivals
   group by day
),
-- A run carries its language only through its words (« es:animaux », French
-- bare): one that found none has no known language. The house bots keep none.
run_langs as (
  select w.run_id, min(case when w.category_id like '%:%' then split_part(w.category_id, ':', 1) else 'fr' end) as lang
    from public.run_words w group by w.run_id
),
langs as (
  select day, jsonb_object_agg(lang, jsonb_build_object('parties', n, 'joueurs', players)) as split
    from (
      select r.day, coalesce(l.lang, 'inconnue') as lang, count(*) as n, count(distinct r.player_id) as players
        from runs r left join run_langs l on l.run_id = r.id
       where not r.robot and r.day >= (select first_day from bounds)
       group by 1, 2
    ) per_lang
   group by day
),
-- Words to add only: a review waits from its creation to its decision, so the
-- queue of any past evening can still be counted.
reviews as (
  select case when category_id like '%:%' then split_part(category_id, ':', 1) else 'fr' end as lang, status,
         (created_at at time zone 'Europe/Brussels')::date as made,
         (decided_at at time zone 'Europe/Brussels')::date as decided
    from public.word_reviews where kind = 'add'
),
submissions as (
  select case when category_id like '%:%' then split_part(category_id, ':', 1) else 'fr' end as lang,
         (created_at at time zone 'Europe/Brussels')::date as made, count(*) as n
    from public.word_submissions group by 1, 2
),
moderation as (
  select day, jsonb_object_agg(lang, jsonb_build_object('proposes', proposed, 'en_attente', waiting,
           'traites', accepted + rejected, 'acceptes', accepted, 'refuses', rejected)) as split
    from (
      select d.day, l.lang, coalesce(max(s.n), 0) as proposed,
             count(r.lang) filter (where r.decided is null or r.decided > d.day) as waiting,
             count(r.lang) filter (where r.decided = d.day and r.status = 'accepted') as accepted,
             count(r.lang) filter (where r.decided = d.day and r.status = 'rejected') as rejected
        from days d
       cross join (select distinct lang from reviews) l
        left join reviews r on r.lang = l.lang and r.made <= d.day and (r.decided is null or r.decided >= d.day)
        left join submissions s on s.lang = l.lang and s.made = d.day
       group by d.day, l.lang
    ) per_lang
   group by day
),
challenges as (
  select (created_at at time zone 'Europe/Brussels')::date as day, count(*) as n from public.challenges group by 1
),
challenge_links as (
  select (invited_at at time zone 'Europe/Brussels')::date as day, count(*) as joined, count(played_at) as played
    from public.challenge_players where by_link group by 1
),
friend_links as (
  select (created_at at time zone 'Europe/Brussels')::date as day, count(*) as n from public.invite_links group by 1
),
friend_accepts as (
  select (created_at at time zone 'Europe/Brussels')::date as day, count(*) as n from public.invite_accepts group by 1
),
-- By the day the run reached the server, not the day it was played.
sends as (
  select (sent_at at time zone 'Europe/Brussels')::date as day, count(*) as n,
         count(*) filter (where sent_at - created_at > interval '1 hour') as hour_late,
         count(*) filter (where sent_at - created_at > interval '1 day') as day_late
    from runs where sent_at is not null and not robot group by 1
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
           'jamais_commencees', coalesce(t.ranked + t.listed + t.private - t.started, 0),
           'commencees_non_terminees', coalesce(t.unfinished, 0),
           'attente_mediane_s', t.wait_median, 'attente_p90_s', t.wait_p90,
           'joueurs', coalesce(p.players, 0),
           'classe_differe', jsonb_build_object('parties', coalesce(g.games, 0), 'joueurs', coalesce(g.players, 0))),
         'par_plateforme', coalesce(b.split, '{}'::jsonb),
         'retention', coalesce(k.split, '{}'::jsonb),
         'langues', coalesce(l.split, '{}'::jsonb),
         'moderation', coalesce(m.split, '{}'::jsonb),
         'defis', jsonb_build_object(
           'crees', coalesce(c.n, 0), 'rejoints_par_lien', coalesce(cl.joined, 0),
           'rejoints_par_lien_joues', coalesce(cl.played, 0),
           'liens_ami_crees', coalesce(fl.n, 0), 'liens_ami_acceptes', coalesce(fa.n, 0)),
         'envois', jsonb_build_object(
           'recus', coalesce(e.n, 0), 'retard_plus_1h', coalesce(e.hour_late, 0), 'retard_plus_1j', coalesce(e.day_late, 0)))
  from days d
  left join solo s on s.day = d.day and s.total
  left join duel_tables t on t.day = d.day and t.total
  left join duel_players p on p.day = d.day and p.total
  left join pool_games g on g.day = d.day
  left join by_platform b on b.day = d.day
  left join retention k on k.day = d.day
  left join langs l on l.day = d.day
  left join moderation m on m.day = d.day
  left join challenges c on c.day = d.day
  left join challenge_links cl on cl.day = d.day
  left join friend_links fl on fl.day = d.day
  left join friend_accepts fa on fa.day = d.day
  left join sends e on e.day = d.day
 order by d.day;
