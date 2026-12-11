-- 0155 : une partie de file classée en différé garde ses pouvoirs, et chacun
-- voit ceux de son adversaire — fantôme, bilan, historique.

select tests.is(public.duel_pool_powers(array['magic', 'divination', 'magic', 'permutation', 'Bad;power']),
                array['magic', 'divination'], 'the server keeps each power once, without Permutation nor junk');
select tests.is(public.duel_pool_powers(null), '{}'::text[], 'no powers sent, none kept');

-- duel_pool_result n'est ouvert qu'aux fonctions du serveur : on le lit comme elles.
create function tests.pool_result(p_pool uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select public.duel_pool_result(p_pool)
$$;

select tests.new_user(n) from unnest(array['wa', 'wb']) n;
insert into public.duel_ratings (player, rating, games, peak)
select tests.uid(n), 1000, 20, 1000 from unnest(array['wa', 'wb']) n;

select tests.login('wa');
create temp table seat_wa as select public.duel_pool_join('fr', 5151, array['animaux']) as j;
select public.duel_pool_submit((select (j->>'pool')::uuid from seat_wa), 30,
  '[{"categoryId":"animaux","key":"chat","points":30,"at":5}]', array['divination', 'magic', 'permutation']);

select tests.login('wb');
create temp table seat_wb as select public.duel_pool_join('fr', 99, array['animaux']) as j;
select tests.is((select j->>'pool' from seat_wb), (select j->>'pool' from seat_wa), 'the second player takes the same pool');
select tests.is((select j->'ghosts'->0->'powers' from seat_wb), '["divination", "magic"]'::jsonb,
                'the ghost shows the powers its run played');
-- Une version livrée envoie sa partie sans pouvoirs : elle n'en a pas joué.
create temp table result_wb as
  select public.duel_pool_submit((select (j->>'pool')::uuid from seat_wb), 10, '[{"categoryId":"animaux","key":"lynx","points":10,"at":4}]') as r;
select tests.is((select r->>'status' from result_wb), 'settled', 'the old signature still settles');
select tests.is((select r->'pairs'->0->'powers' from result_wb), '["divination", "magic"]'::jsonb,
                'the summary shows the opponent''s powers');
select tests.is((select g->'powers' from jsonb_array_elements(public.duel_ranked_history()) g where g->>'kind' = 'pool'),
                '["divination", "magic"]'::jsonb, 'and so does the ranked history');

select tests.login('wa');
select tests.is((select g->'powers' from jsonb_array_elements(public.duel_ranked_history()) g where g->>'kind' = 'pool'),
                '[]'::jsonb, 'a run sent by a shipped version played none');
select tests.is(tests.pool_result((select (j->>'pool')::uuid from seat_wa))->'pairs'->0->'powers', '[]'::jsonb,
                'nor does its summary show any');
select tests.logout();
