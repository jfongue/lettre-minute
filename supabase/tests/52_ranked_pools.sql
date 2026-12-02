-- Les files classées en différé (0130) : règlement par paires, Elo du duel,
-- appariement par cote, blocages, places abandonnées.

select tests.new_user(n) from unnest(array['pa', 'pb', 'pc', 'pd', 'pe', 'pf']) n;
select tests.new_user('panon', true);

create function tests.pool_rating(p_label text, p_rating int, p_games int) returns void
language sql security definer set search_path = public as $$
  insert into public.duel_ratings (player, rating, games, peak) values (tests.uid(p_label), p_rating, p_games, p_rating)
  on conflict (player) do update set rating = excluded.rating, games = excluded.games, last_played_at = null
$$;
create function tests.pool_elo(p_label text) returns int
language sql stable security definer set search_path = public as $$
  select rating from public.duel_ratings where player = tests.uid(p_label)
$$;
create function tests.pool_games(p_label text) returns int
language sql stable security definer set search_path = public as $$
  select games from public.duel_ratings where player = tests.uid(p_label)
$$;
create function tests.pool_age_join(p_label text, p_minutes int) returns void
language sql security definer set search_path = public as $$
  update public.duel_pool_entries set joined_at = now() - make_interval(mins => p_minutes)
   where player = tests.uid(p_label) and played_at is null
$$;
create function tests.pool_block(p_blocker text, p_blocked text) returns void
language sql security definer set search_path = public as $$
  insert into public.blocks (blocker, blocked) values (tests.uid(p_blocker), tests.uid(p_blocked))
$$;
create function tests.pool_pairs(p_pool uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.duel_pool_pairs where pool = p_pool
$$;

-- -------------------------------------------------------------- le calcul --

select tests.is(
  public.duel_pool_pair_scores(
    '[{"categoryId":"a","key":"x","points":10},{"categoryId":"a","key":"y","points":4}]',
    '[{"categoryId":"a","key":"x","points":10},{"categoryId":"b","key":"z","points":8}]'
  ),
  array[15, 20],
  'a word the other did not find pays a quarter more, rounded word by word'
);
select tests.is(
  public.duel_pool_pair_scores('[{"categoryId":"a","key":"x","points":3}]', '[]'),
  array[4, 0],
  'against an empty run every word is unique'
);
select tests.is(
  public.duel_pool_pair_scores('[{"categoryId":"a","key":"x","points":10}]', '[{"categoryId":"b","key":"x","points":10}]'),
  array[13, 13],
  'the same key in another category is another word'
);
select tests.is(public.duel_pool_deltas(1000, 1000, 60, 60, 1, 1), array[30, -30], 'equal players, one opponent: half of K');
select tests.is(public.duel_pool_deltas(1000, 1000, 60, 60, 1, 2), array[15, -15], 'split by the opponents the arriving run meets');
select tests.is(public.duel_pool_deltas(1000, 1000, 40, 40, 0.5, 1), array[0, 0], 'a draw between equals moves nothing');
select tests.is(public.duel_pool_deltas(1200, 1000, 20, 20, 0, 1), array[-15, 15], 'the underdog who wins gains much');
select tests.is(public.duel_pool_window(0), 150, 'a fresh pool takes 150 either side');
select tests.is(public.duel_pool_window(3 * 3600), 300, 'then 50 more every hour');

-- ---------------------------------------------------------------- l'accès --

select tests.login('panon');
select tests.is(public.duel_pool_join('fr', 1, array['animaux'])->>'status', 'forbidden', 'an anonymous account cannot join');

-- ------------------------------------------------------ ouvrir, rejoindre --

select tests.pool_rating(l, 1000, 20) from unnest(array['pa', 'pb', 'pd', 'pe', 'pf']) l;
select tests.pool_rating('pc', 1600, 20);

select tests.login('pa');
create temp table pool_a as select public.duel_pool_join('fr', 42, array['animaux', 'pays']) as j;
select tests.is((select j->>'status' from pool_a), 'joined', 'the first player opens a pool');
select tests.is((select jsonb_array_length(j->'ghosts') from pool_a), 0, 'and plays it alone');
select tests.is(
  (select (public.duel_pool_join('fr', 7, array['pays'])->>'pool') from pool_a),
  (select j->>'pool' from pool_a),
  'a place taken and not played hands back the same pool'
);
select tests.is(
  (public.duel_pool_submit((select (j->>'pool')::uuid from pool_a), 20, '[{"categoryId":"animaux","key":"chat","points":10,"at":5},{"categoryId":"pays","key":"perou","points":10,"at":20}]'))->>'status',
  'settled',
  'the run is taken'
);
select tests.is(tests.pool_games('pa'), 20, 'alone, nothing is settled yet');
select tests.is(public.duel_pool_join('fr', 43, array['animaux'])->>'status', 'too_soon', 'one pool run a minute');

select tests.login('pb');
create temp table pool_b as select public.duel_pool_join('fr', 99, array['animaux']) as j;
select tests.is((select j->>'pool' from pool_b), (select j->>'pool' from pool_a), 'a close rating joins the open pool');
select tests.is((select (j->>'seed')::bigint from pool_b), 42::bigint, 'with its seed, not the one it offered');
select tests.is((select jsonb_array_length(j->'ghosts') from pool_b), 1, 'and races the first run');
select tests.is((select j->'ghosts'->0->'words'->0->>'at' from pool_b), '5', 'whose words come timed');
select tests.ok((select j->'ghosts'->0->'words'->0->'key' from pool_b) is null, 'but without their letters, which would hand over the answers');
create temp table result_b as select public.duel_pool_submit(
  (select (j->>'pool')::uuid from pool_b), 30,
  '[{"categoryId":"animaux","key":"chat","points":10,"at":3},{"categoryId":"animaux","key":"lion","points":20,"at":9}]'
) as r;
-- pa : 10 + 13 = 23 ; pb : 10 + 25 = 35.
select tests.is((select (r->'pairs'->0->>'mine')::int from result_b), 35, 'the settled score of the arriving run');
select tests.is((select (r->'pairs'->0->>'theirs')::int from result_b), 23, 'against the settled score of the ghost');
select tests.ok(tests.pool_elo('pb') > 1000 and tests.pool_elo('pa') < 1000, 'the winner climbs, the ghost drops');
select tests.is(tests.pool_elo('pb') - 1000, 1000 - tests.pool_elo('pa'), 'by the same amount between equals');
select tests.is(tests.pool_games('pb'), 21, 'the arriving player counts a game');
select tests.is(tests.pool_games('pa'), 20, 'the ghost does not');
select tests.is((select (r->>'unseen')::boolean from result_b), false, 'the arriving player has read their own result');

select tests.login('pa');
select tests.is(jsonb_array_length(public.duel_pool_results()), 1, 'the first player finds the result waiting');
select public.duel_pool_seen((select (j->>'pool')::uuid from pool_a));
select tests.is(jsonb_array_length(public.duel_pool_results()), 0, 'and reads it once');

-- --------------------------------------------- trop loin, bloqué, abandon --

select tests.login('pc');
select tests.ok(
  (public.duel_pool_join('fr', 5, array['animaux'])->>'pool') <> (select j->>'pool' from pool_a),
  'a rating too far opens its own pool'
);

select tests.login('pd');
select tests.pool_block('pd', 'pa');
select tests.ok(
  (public.duel_pool_join('fr', 6, array['animaux'])->>'pool') <> (select j->>'pool' from pool_a),
  'a block keeps two players out of the same pool'
);

select tests.login('pe');
create temp table pool_e as select public.duel_pool_join('fr', 8, array['animaux']) as j;
select tests.is((select j->>'pool' from pool_e), (select j->>'pool' from pool_a), 'a third player joins the first pool');
select tests.is((select jsonb_array_length(j->'ghosts') from pool_e), 2, 'and races both runs');
select tests.pool_age_join('pe', 6);

select tests.login('pf');
select public.duel_pool_join('fr', 9, array['animaux']);
select tests.is(tests.pool_pairs((select (j->>'pool')::uuid from pool_a)), 3, 'a place left unplayed is settled as a run of nothing');
select tests.ok(tests.pool_elo('pe') < 1000, 'and costs its player');
