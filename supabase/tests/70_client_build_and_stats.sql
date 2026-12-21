-- La version et les compteurs que le client plie dans une partie (0163), et
-- l'instantané de rétention.

select tests.new_user(n) from unnest(array['ca', 'cb']) n;

create function tests.run_build(p_run uuid) returns text
language sql stable security definer set search_path = public as $$ select build from public.runs where id = p_run $$;
create function tests.run_stats(p_run uuid) returns jsonb
language sql stable security definer set search_path = public as $$ select stats from public.runs where id = p_run $$;
create function tests.run_platform(p_run uuid) returns text
language sql stable security definer set search_path = public as $$ select platform from public.runs where id = p_run $$;

select tests.login('ca');
select set_config('request.headers', '{"x-client-info": "supabase-js/2.117.0; runtime=web; platform=y8; duel=3; build=0349c45b"}', false);
create temp table r1 as
  with ins as (insert into public.runs (player_id, seed, score, words, best_combo, skips, stats)
    values (tests.uid('ca'), 1, 10, 2, 1, 0, '{"m": 1, "ru": 2, "nf": 3}') returning id)
  select id from ins;
grant select on r1 to public;
select tests.is(tests.run_build((select id from r1)), '0349c45b', 'a run carries the build the client names');
select tests.is(tests.run_platform((select id from r1)), 'y8', 'and Y8 counts for itself');
select tests.is(tests.run_stats((select id from r1)), '{"m": 1, "ru": 2, "nf": 3}'::jsonb, 'and the counters it folded in');

select set_config('request.headers', '{"x-client-info": "supabase-js/2.117.0; platform=android"}', false);
create temp table r2 as
  with ins as (insert into public.runs (player_id, seed, score, words, best_combo, skips)
    values (tests.uid('ca'), 2, 5, 1, 1, 0) returning id)
  select id from ins;
grant select on r2 to public;
select tests.is(tests.run_build((select id from r2)), null::text, 'an older client leaves the build null');
select tests.is(tests.run_stats((select id from r2)), null::jsonb, 'and the counters');

select set_config('request.headers', '{"x-client-info": "supabase-js/2.117.0; build=not-a-hash-at-all"}', false);
create temp table r3 as
  with ins as (insert into public.runs (player_id, seed, score, words, best_combo, skips)
    values (tests.uid('ca'), 3, 5, 1, 1, 0) returning id)
  select id from ins;
grant select on r3 to public;
select tests.is(tests.run_build((select id from r3)), null::text, 'a build that is not a commit hash is ignored');
select tests.throws(
  $$insert into public.runs (player_id, seed, score, words, best_combo, skips, stats) values (tests.uid('ca'), 7, 1, 0, 0, 0, '[1]')$$,
  'counters must be an object'
);
select tests.throws(
  $$insert into public.runs (player_id, seed, score, words, best_combo, skips, stats) values (tests.uid('ca'), 7, 1, 0, 0, 0, jsonb_build_object('x', repeat('y', 400)))$$,
  'and stay small'
);
select tests.logout();
select set_config('request.headers', '', false);

-- ------------------------------------------------------------- rétention --

-- A arrive il y a 10 jours et rejoue au jour 1 et au jour 7 ; B arrive le
-- même jour et ne revient jamais.
create function tests.play(p_player text, p_days_ago int) returns void
language sql security definer set search_path = public as $$
  insert into public.runs (player_id, seed, score, words, best_combo, skips, platform, created_at)
  values (tests.uid(p_player), p_days_ago, 1, 0, 0, 0, 'crazygames',
          date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' - make_interval(days => p_days_ago) + interval '12 hours')
$$;
select tests.play('cb', 10);
select tests.play('cb', 9);
select tests.play('cb', 3);

select public.refresh_retention();
select tests.is(
  (select new_players from public.retention_daily where cohort = (now() at time zone 'UTC')::date - 10 and platform = 'crazygames'),
  1, 'the day a player arrived counts them once');
select tests.is(
  (select d1 from public.retention_daily where cohort = (now() at time zone 'UTC')::date - 10 and platform = 'crazygames'),
  1, 'back the next day');
select tests.is(
  (select d7 from public.retention_daily where cohort = (now() at time zone 'UTC')::date - 10 and platform = 'crazygames'),
  1, 'and exactly seven days later');
select tests.is(
  (select d30 from public.retention_daily where cohort = (now() at time zone 'UTC')::date - 10 and platform = 'crazygames'),
  0, 'but not yet thirty');
select public.refresh_retention();
select tests.is((select count(*) from public.retention_daily where platform = 'crazygames'), 1::bigint, 'running it again rewrites the same rows');
