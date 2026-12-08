-- 0142 : les classements de toujours ne se refont qu'au passage horaire, et la
-- part des mots se lit dans un cache par langue.

select tests.new_user(n) from unnest(array['la', 'lb']) n;
select tests.run_at('la', now(), 30, array['l-mot', 'de:l-wort']);
select tests.run_at('lb', now(), 20, array['l-mot', 'de:l-wort']);
select tests.run_at('lb', now(), 10, array['l-mot', 'de:l-wort']);

create function tests.cached(p_stat text, p_period text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.board_cache where stat = p_stat and period = p_period)
$$;
create function tests.clear_boards() returns void
language sql security definer set search_path = public as $$
  delete from public.board_cache where true
$$;

select tests.clear_boards();
select public.refresh_boards(false);
select tests.ok(tests.cached('best', 'day') and tests.cached('best', 'week'), 'the five-minute pass builds the day and the week');
select tests.ok(not tests.cached('best', 'all') and not tests.cached('runs', 'all'), 'but no longer the all-time boards');
select tests.ok(tests.cached('discoveries', 'all'), 'except all-time discoveries, read from their own table');
select public.refresh_boards(true);
select tests.ok(tests.cached('best', 'all') and tests.cached('runs', 'all'), 'the hourly pass builds the all-time boards');
select tests.ok(tests.cached('discoveries', 'week'), 'and the week''s discoveries, as before');

select public.refresh_word_popularity();
select tests.login('la');
select tests.is((select uses from public.word_popularity where word = 'l-mot'), 3, 'the cache counts every run');
select tests.is((select lang from public.word_popularity where word = 'l-mot'), 'fr', 'a bare word is French');
select tests.is((select lang from public.word_popularity where word = 'de:l-wort'), 'de', 'a scoped word carries its language');
select tests.throws($$ select * from public.word_popularity_rows() $$, 'a client can no longer run the whole count');
select tests.throws($$ insert into public.word_popularity_cache values ('x', 'fr', 1, 1) $$, 'nor write the cache');
select tests.logout();
