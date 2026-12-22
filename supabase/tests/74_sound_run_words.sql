-- 0171 : des mots mal formés ne s'écrivent plus nulle part, un score de l'hebdo
-- tient dans ses mots, et un joueur écarté des classements l'est aussi de lui.

select tests.is(public.run_words_ok(null), true, 'no words is fine');
select tests.is(public.run_words_ok('[]'), true, 'an empty list too');
select tests.is(public.run_words_ok('[{"categoryId":"animaux","letter":"C","key":"chat","display":"Chat","points":74,"tier":"courant","approximate":false,"seconds":1.0999999999999996,"at":172.5}]'), true, 'a word as the app sends it');
select tests.is(public.run_words_ok('{}'), false, 'an object is not a list');
select tests.is(public.run_words_ok('["chat"]'), false, 'a word is an object');
select tests.is(public.run_words_ok('[{"points":"boom"}]'), false, 'points are a number');
select tests.is(public.run_words_ok('[{"points":null}]'), false, 'not a null');
select tests.is(public.run_words_ok('[{"points":75}]'), false, 'within what a word is worth');
select tests.is(public.run_words_ok('[{"points":1.5}]'), false, 'and whole');
select tests.is(public.run_words_ok('[{"seconds":"x"}]'), false, 'seconds are a number');
select tests.is(public.run_words_ok('[{"at":1e300}]'), false, 'in a run''s length');
select tests.is(public.run_words_ok('[{"approximate":"maybe"}]'), false, 'approximate is a boolean');
select tests.is(public.run_words_ok(jsonb_build_array(jsonb_build_object('key', repeat('a', 101)))), false, 'a key has the size of a word');
select tests.is(public.run_words_ok(jsonb_build_array(jsonb_build_object('junk', repeat('a', 60001)))), false, 'and nothing hides beside it');

select tests.new_user('p1');
select tests.new_user('banned');
insert into public.board_bans (player_id, reason) values (tests.uid('banned'), 'test');
create temp table week as select w.week_id from public.weekly_window() w;
grant select on week to public;
create temp table tries as
  with t as (insert into public.weekly_attempts (player_id, week_id, lang, day, n)
             select tests.uid(p), w.week_id, 'fr', w.week_id + 1, 1 from week w, unnest(array['p1', 'banned']) p returning id, player_id)
  select * from t;
grant select on tries to public;

select tests.login('p1');
select tests.throws(format('select public.weekly_finish(%L, 10, %L, coalesce(public.weekly_metric(%L), %L), 0, %L)',
  (select id from tries where player_id = tests.uid('p1')), '[{"points":"boom"}]', (select week_id from week), 'score', null),
  'a broken word is refused');
select tests.logout();
select tests.throws(format('update public.weekly_attempts set finished_at = now(), metric = %L, value = 9999, words = %L where id = %L', 'score',
  '[{"points":10}]', (select id from tries where player_id = tests.uid('p1'))), 'nor a score its words cannot make', '23514');

update public.weekly_attempts set finished_at = now(), metric = 'score', value = case when player_id = tests.uid('p1') then 40 else 70 end,
  words = '[{"categoryId":"animaux","key":"chat","display":"Chat","points":40,"tier":"courant","approximate":false,"seconds":2,"at":4}]';
select tests.login('p1');
select tests.is((select count(*)::int from public.weekly_board((select week_id from week), 'fr', 50)), 1, 'the banned player is off the weekly board');
select tests.is((select rank from public.weekly_board((select week_id from week), 'fr', 50) where me), 1, 'and takes no place on it');
select tests.is((select count(*)::int from public.weekly_measures((select week_id from week), 'fr')), 1, 'nor on the podiums');
select tests.is(public.weekly_recap((select week_id from week), 'fr') ->> 'players', '1', 'nor in the count');
select tests.login('banned');
select tests.is((select count(*)::int from public.weekly_board((select week_id from week), 'fr', 50)), 2, 'he still sees himself');

select tests.throws($$update public.profiles set avatar = to_jsonb(repeat('x', 5000)) where id = auth.uid()$$, 'an avatar has a size', '23514');
select tests.throws(format('insert into public.runs (player_id, seed, score, words, record) values (auth.uid(), 1, 0, 0, %L)', to_jsonb(repeat('x', 70000))),
  'a record too', '23514');
select tests.logout();

-- Le ban suit le compte invité qui se nomme.
select tests.new_user('guest', true);
select tests.new_user('named');
insert into public.board_bans (player_id, reason) values (tests.uid('guest'), 'too fast');
create temp table merge as
  with t as (insert into public.account_merges (anon_id) values (tests.uid('guest')) returning token) select token from t;
grant select on merge to public;
select tests.login('named');
select public.complete_merge((select token from merge));
select tests.is(public.my_board_ban(), true, 'the ban follows the guest into the account');
select tests.logout();

select tests.login_anon();
select tests.throws($$select public.weekly_finish(gen_random_uuid(), 1, '[]', 'score')$$, 'no session, no weekly result', '42501');
select tests.logout();
