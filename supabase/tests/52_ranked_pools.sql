-- Les files classées en différé (0130) : règlement par paires, Elo du duel,
-- appariement par cote, blocages, places abandonnées ; la fenêtre des quatre
-- dernières parties (0148).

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
  array[14, 18],
  'each run counts its own points, with no bonus for a word the other did not find'
);
select tests.is(
  public.duel_pool_pair_scores('[{"categoryId":"a","key":"x","points":3}]', '[]'),
  array[3, 0],
  'an empty run scores nothing'
);
select tests.is(
  public.duel_pool_pair_scores('[{"categoryId":"a","key":"x","points":10},{"categoryId":"a","key":"x","points":10}]', '[]'),
  array[10, 0],
  'a key played twice pays once'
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
select tests.is((select (r->'pairs'->0->>'mine')::int from result_b), 30, 'the score of the arriving run');
select tests.is((select (r->'pairs'->0->>'theirs')::int from result_b), 20, 'against the score of the ghost');
select tests.is((select r->'pairs'->0->'words'->1->>'key' from result_b), 'perou', 'and, the run played, the ghost''s words with their letters');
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
select tests.is((select jsonb_array_length(j->'ghosts') from pool_e), 1, 'but races one run only');
select tests.is((select (j->'ghosts'->0->>'player')::uuid from pool_e), tests.uid('pb'), 'the latest one');
select tests.pool_age_join('pe', 6);

select tests.login('pf');
select public.duel_pool_join('fr', 9, array['animaux']);
select tests.is(tests.pool_pairs((select (j->>'pool')::uuid from pool_a)), 2, 'a place left unplayed is settled as a run of nothing');
select tests.ok(tests.pool_elo('pe') < 1000, 'and costs its player');

-- ------------------------------------- la fenêtre des quatre parties (0148) --

select tests.logout();
select tests.new_user(n) from unnest(array['q1', 'q2', 'q3', 'q4', 'q5', 'q6']) n;
select tests.pool_rating(l, 1200, 30) from unnest(array['q1', 'q2', 'q3', 'q4', 'q5', 'q6']) l;

create function tests.pool_age_played(p_label text) returns void
language sql security definer set search_path = public as $$
  update public.duel_pool_entries set played_at = played_at - interval '2 minutes' where player = tests.uid(p_label)
$$;
create function tests.pool_entry_pairs(p_pool uuid, p_label text) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.duel_pool_pairs p
    join public.duel_pool_entries e on e.id = p.second_entry
   where e.pool = p_pool and e.player = tests.uid(p_label)
     and e.played_at = (select max(played_at) from public.duel_pool_entries where pool = p_pool and player = tests.uid(p_label))
$$;
create function tests.pool_rating_is_mean(p_pool uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p.rating = (select round(avg(k.rating))::int from public.duel_pool_kept(p_pool) k)
    from public.duel_pools p where p.id = p_pool
$$;
create function tests.pool_go_quiet(p_pool uuid) returns void
language sql security definer set search_path = public as $$
  update public.duel_pools set active_at = now() - interval '25 hours' where id = p_pool
$$;
create function tests.pool_is_closed(p_pool uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select closed_at is not null from public.duel_pools where id = p_pool
$$;
create function tests.pool_set_rating(p_pool uuid, p_rating int) returns void
language sql security definer set search_path = public as $$
  update public.duel_pools set rating = p_rating where id = p_pool
$$;

select tests.login('q1');
create temp table pool_q as select (public.duel_pool_join('de', 77, array['animaux'])->>'pool')::uuid as id;
select public.duel_pool_submit((select id from pool_q), 10, '[{"categoryId":"animaux","key":"hund","points":10,"at":4}]');
select tests.pool_age_played('q1');

select tests.login('q2');
select public.duel_pool_join('de', 1, array['animaux']);
select public.duel_pool_submit((select id from pool_q), 20, '[{"categoryId":"animaux","key":"katze","points":20,"at":4}]');
select tests.login('q3');
select public.duel_pool_join('de', 1, array['animaux']);
select public.duel_pool_submit((select id from pool_q), 5, '[{"categoryId":"animaux","key":"hund","points":5,"at":4}]');
select tests.login('q4');
select public.duel_pool_join('de', 1, array['animaux']);
select public.duel_pool_submit((select id from pool_q), 8, '[{"categoryId":"animaux","key":"maus","points":8,"at":4}]');

select tests.login('q1');
create temp table pool_q1_other as select (public.duel_pool_join('de', 78, array['animaux'])->>'pool')::uuid as id;
select tests.ok((select id from pool_q1_other) <> (select id from pool_q), 'a player whose run the pool still keeps cannot play it again');
select public.duel_pool_submit((select id from pool_q1_other), 3, '[]');
select tests.pool_age_played('q1');
select tests.pool_set_rating((select id from pool_q1_other), 3000);

select tests.login('q5');
select tests.is(jsonb_array_length(public.duel_pool_join('de', 1, array['animaux'])->'ghosts'), 1, 'the fifth player races one run');
select public.duel_pool_submit((select id from pool_q), 12, '[{"categoryId":"animaux","key":"hund","points":12,"at":4}]');
select tests.is(tests.pool_entry_pairs((select id from pool_q), 'q5'), 1, 'and is settled against it alone');

select tests.login('q6');
create temp table join_q6 as select public.duel_pool_join('de', 1, array['animaux']) as j;
select tests.is((select (j->'ghosts'->0->>'player')::uuid from join_q6), tests.uid('q5'), 'each new place races the latest run of someone else');
select public.duel_pool_submit((select id from pool_q), 9, '[{"categoryId":"animaux","key":"maus","points":9,"at":4}]');
select tests.is(tests.pool_entry_pairs((select id from pool_q), 'q6'), 1, 'one opponent, one pair');
select tests.ok(tests.pool_rating_is_mean((select id from pool_q)), 'the pool''s rating is the mean of its kept runs');

select tests.login('q1');
select tests.is((public.duel_pool_join('de', 79, array['animaux'])->>'pool')::uuid, (select id from pool_q), 'four runs later the first player plays the pool again');
create temp table result_q1 as select public.duel_pool_submit((select id from pool_q), 15, '[{"categoryId":"animaux","key":"hund","points":15,"at":4}]') as r;
select tests.is(tests.pool_entry_pairs((select id from pool_q), 'q1'), 1, 'against one run of another player');
select tests.is((select (r->>'score')::int from result_q1), 15, 'and their result is the latest run');
select tests.is((select jsonb_array_length(r->'pairs') from result_q1), 1, 'with only its own pair');
select tests.is((select r->'pairs'->0->'words'->0->>'key' from result_q1), 'maus', 'showing the words of the run it faced');

select tests.pool_go_quiet((select id from pool_q));
select tests.login('q2');
select public.duel_pool_results();
select tests.ok(tests.pool_is_closed((select id from pool_q)), 'a day without a run closes the pool');

-- ------------------------------------------------- l'historique classé (0148) --

select tests.login('q1');
create temp table history_q1 as select public.duel_ranked_history(30) as h;
select tests.is((select h->0->>'kind' from history_q1), 'pool', 'the history starts with the latest ranked game');
select tests.is((select h->0->'words'->0->>'key' from history_q1), 'maus', 'a delayed duel brings the opponent''s words');
select tests.ok((select (h->0->>'mine')::int = 15 from history_q1), 'and both scores');
select tests.ok(
  (select count(*) from history_q1, jsonb_array_elements(h) g where g->>'kind' = 'waiting') = 1,
  'a grid nobody has played yet waits in the history'
);
select tests.ok(
  (select not (g->>'playing')::boolean from history_q1, jsonb_array_elements(h) g where g->>'kind' = 'waiting'),
  'and nobody is playing it yet'
);
select tests.logout();
select tests.ok(
  exists (select 1 from public.push_outbox where player_id = tests.uid('q1') and kind = 'pool' and actor = tests.uid('q2')),
  'whoever waited on a grid is told once it has been played (0152)'
);
insert into public.duel_pool_entries (pool, player, rating, opponent)
select (select id from pool_q1_other), tests.uid('q6'), 3000, e.id
  from public.duel_pool_entries e where e.pool = (select id from pool_q1_other) and e.player = tests.uid('q1');
select tests.login('q1');
select tests.ok(
  (select (g->>'playing')::boolean from jsonb_array_elements(public.duel_ranked_history(30)) g where g->>'kind' = 'waiting'),
  'the history says when someone is playing the grid right now'
);
select tests.ok(public.duel_pool_watched() is not null, 'and so does the home screen''s cheap read');
select tests.logout();
delete from public.duel_pool_entries where pool = (select id from pool_q1_other) and player = tests.uid('q6');
select tests.login('panon');
select tests.is(public.duel_ranked_history(30), '[]'::jsonb, 'an anonymous account has no ranked history');

-- ---------------------------------------------- un seul duel par partie (0148) --

select tests.logout();
create function tests.pool_duels_per_run(p_pool uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(max(n), 0)::int from (
    select e.id, count(p.*) as n from public.duel_pool_entries e
      join public.duel_pool_pairs p on p.second_entry = e.id or (p.first_entry = e.id and p.first_counts)
     where e.pool = p_pool group by e.id
  ) d
$$;
create function tests.pool_silent_pairs(p_pool uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.duel_pool_pairs where pool = p_pool and not first_counts and first_before = first_after
$$;
select tests.is(tests.pool_duels_per_run((select id from pool_q)), 1, 'every run of a pool has a single duel, however many played it');
select tests.ok(tests.pool_silent_pairs((select id from pool_q)) > 0, 'a later arrival settles against a run that already had its duel without moving it');
