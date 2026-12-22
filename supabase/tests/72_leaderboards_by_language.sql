-- The leaderboards of one language (0168): a run counts in the language its
-- record says, or its words' when it kept no record, and the player's own
-- place is theirs among that language's players.

select tests.new_user(n) from unnest(array['la', 'lb', 'lc', 'lbot']) n;
select tests.new_user('lanon', true);

create function tests.lang_run(p_label text, p_lang text, p_score integer, p_at timestamptz default now()) returns void
language sql security definer set search_path = public as $$
  insert into public.runs (player_id, seed, score, words, best_combo, created_at, record)
  values (tests.uid(p_label), 1, p_score, 3, 2, p_at, jsonb_build_object('lang', p_lang));
$$;

select tests.lang_run('la', 'fr', 300);
select tests.lang_run('la', 'en', 50);
select tests.lang_run('lb', 'en', 200);
select tests.lang_run('lb', 'en', 100);
select tests.lang_run('lc', 'en', 900, public.period_start('week') - interval '1 day');
select tests.lang_run('lanon', 'en', 5000);
select tests.lang_run('lbot', 'en', 7000);
insert into public.board_bans (player_id, reason) values (tests.uid('lbot'), 'test');
-- No record: the words tell.
select tests.run_at('lc', now(), 70, array['de:l-katze'], 'de:animaux');
select tests.run_at('lc', now(), 60, array['l-chat'], 'animaux');

select public.refresh_lang_boards(false);
select public.refresh_lang_boards(true);

select tests.login('la');
select tests.is((select value from public.leaderboard_lang_stat('best', 'day', 'fr') where mine), 300, 'the French best is the French run');
select tests.is((select value from public.leaderboard_lang_stat('best', 'day', 'en') where mine), 50, 'the English best is the English one');
select tests.is((select place from public.leaderboard_lang_stat('best', 'day', 'en') where mine), 2, 'the place is counted within the language');
select tests.is((select value from public.leaderboard_lang_stat('points', 'day', 'en') where display_name = 'lb'), 300, 'points add up the language''s runs');
select tests.is((select value from public.leaderboard_lang_stat('best', 'day', 'de') where display_name = 'lc'), 70, 'without a record, the words give German');
select tests.is((select value from public.leaderboard_lang_stat('best', 'day', 'fr') where display_name = 'lc'), 60, 'and a bare category is French');
select tests.is((select value from public.leaderboard_lang_stat('discoveries', 'week', 'de') where display_name = 'lc'), 1, 'discoveries follow the word''s language');
select tests.is((select value from public.leaderboard_lang_stat('discoveries', 'all', 'fr') where display_name = 'lc'), 1, 'on the total too');
select tests.ok(not exists (select 1 from public.leaderboard_lang_stat('best', 'week', 'en') where display_name = 'lc'), 'last week is off the week');
select tests.is((select value from public.leaderboard_lang_stat('best', 'all', 'en') where display_name = 'lc'), 900, 'but on the total');
select tests.ok(not exists (select 1 from public.leaderboard_lang_stat('best', 'day', 'en') where value >= 5000), 'neither an anonymous nor a banned player');
select tests.is((select count(*)::int from public.leaderboard_lang_stat('best', 'day', 'xx')), 0, 'an unknown language is empty');
select tests.is((select count(*)::int from public.leaderboard_lang_stat('moderation', 'day', 'fr')), 0, 'verdicts have no language');
-- A run just played counts before the next refresh, for its player only.
select tests.logout();
select tests.lang_run('la', 'en', 250);
select tests.login('la');
select tests.is((select place from public.leaderboard_lang_stat('best', 'day', 'en') where mine), 1, 'the player''s own line is read live');
select tests.logout();

-- Sixty ahead: the line past the fifty keeps its place.
select tests.new_user('lcrowd' || n) from generate_series(1, 60) n;
select tests.lang_run('lcrowd' || n, 'en', 1000 + n) from generate_series(1, 60) n;
select public.refresh_lang_boards(false);
select tests.login('la');
select tests.is((select count(*)::int from public.leaderboard_lang_stat('best', 'day', 'en') where not extra), 50, 'fifty rows');
select tests.is((select place from public.leaderboard_lang_stat('best', 'day', 'en') where extra), 61, 'and the player past them');
select tests.logout();

select tests.login_anon();
select tests.is((select public.leaderboard_lang_rank('best', 'day', 'en', 1030)), 31, 'a guest reads the rank a value would take');
select tests.throws($$select public.refresh_lang_boards(false)$$, 'and refreshes nothing', '42501');
select tests.throws($$select * from public.lang_board_values(array['best'], now())$$, 'nor reads the raw values', '42501');
select tests.logout();
