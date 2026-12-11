-- 0154 : la première partie d'un joueur sur une file classée en différé
-- compte aussi aux classements solo ; une grille rejouée, non.

select tests.new_user(n) from unnest(array['qa', 'qb']) n;
insert into public.duel_ratings (player, rating, games, peak)
select tests.uid(n), 1000, 20, 1000 from unnest(array['qa', 'qb']) n;

-- duel_pool_json n'est ouvert qu'aux fonctions du serveur : on le lit comme elles.
create function tests.pool_seat(p_pool uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.duel_pool_json(p_pool)
$$;

select tests.login('qa');
create temp table seat_qa as select public.duel_pool_join('fr', 4242, array['animaux']) as j;
select tests.is((select (j->>'fresh')::boolean from seat_qa), true, 'a first place in a pool is fresh');
select public.duel_pool_submit((select (j->>'pool')::uuid from seat_qa), 30,
  '[{"categoryId":"animaux","key":"chat","points":10,"at":5},{"categoryId":"animaux","key":"lynx","points":20,"at":9}]');
select tests.is((select (tests.pool_seat((j->>'pool')::uuid)->>'fresh')::boolean from seat_qa), false,
                'once played, the same grid is no longer fresh');

-- Le client envoie la partie fraîche comme une partie seule : la policy de
-- `runs` la prend, même sur une graine que d'autres jouent aussi.
insert into public.runs (player_id, seed, score, words, best_combo, skips)
values (tests.uid('qa'), 4242, 30, 2, 2, 0);
insert into public.run_words (run_id, word, category_id, points)
select r.id, w, 'animaux', p from public.runs r, (values ('q-chat', 10), ('q-lynx', 20)) v(w, p)
 where r.player_id = tests.uid('qa') and r.seed = 4242;

select tests.login('qb');
create temp table seat_qb as select public.duel_pool_join('fr', 99, array['animaux']) as j;
select tests.is((select j->>'pool' from seat_qb), (select j->>'pool' from seat_qa), 'the second player takes the same pool');
select tests.is((select (j->>'fresh')::boolean from seat_qb), true, 'and plays it fresh: someone else''s run does not count');
select public.duel_pool_submit((select (j->>'pool')::uuid from seat_qb), 10, '[{"categoryId":"animaux","key":"chat","points":10,"at":4}]');
insert into public.runs (player_id, seed, score, words, best_combo, skips)
values (tests.uid('qb'), 4242, 10, 1, 1, 0);
select tests.logout();

select public.refresh_boards(false);
select public.refresh_boards(true);

create function tests.board_value(p_stat text, p_period text, p_label text) returns integer
language sql stable security definer set search_path = public as $$
  select (e ->> 'value')::integer from public.board_cache c, jsonb_array_elements(c.top) e
   where c.stat = p_stat and c.period = p_period and (e ->> 'id')::uuid = tests.uid(p_label)
$$;

select tests.is(tests.board_value('best', 'day', 'qa'), 30, 'the pool run is the best run of the day');
select tests.is(tests.board_value('best', 'week', 'qa'), 30, 'and of the week');
select tests.is(tests.board_value('best', 'all', 'qa'), 30, 'and of all time');
select tests.is(tests.board_value('runs', 'day', 'qa'), 1, 'it counts as a run');
select tests.is(tests.board_value('words', 'day', 'qa'), 2, 'its words count');
select tests.is(tests.board_value('combo', 'day', 'qa'), 2, 'its combo counts');
select tests.is(tests.board_value('points', 'day', 'qb'), 10, 'every player''s pool run counts');
select tests.is(public.player_board_value('best', public.period_start('day'), tests.uid('qa')), 30,
                'and the player''s own line reads it too');
