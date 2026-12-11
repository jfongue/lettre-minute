-- 0153 : la date d'une partie recopiée dans ses mots, les usages d'un mot
-- tenus à chaque insertion, les classements de `runs` comptés en un passage.

select tests.new_user(n) from unnest(array['ma', 'mb', 'mc']) n;
select tests.new_user('manon', true);

-- ------------------------------------------------------------- played_at --

select tests.run_at('ma', now() - interval '2 days', 40, array['m-chat', 'm-lynx']);
select tests.is((select min(w.played_at) = max(w.played_at) and min(w.played_at) = min(r.created_at)
                   from public.run_words w join public.runs r on r.id = w.run_id where r.player_id = tests.uid('ma')),
                true, 'a played word carries the date of its run');

select tests.login('ma');
insert into public.runs (id, player_id, seed, score, words)
values ('00000000-0000-0000-0000-00000000f153', tests.uid('ma'), 1, 10, 1);
insert into public.run_words (run_id, word, category_id, played_at)
values ('00000000-0000-0000-0000-00000000f153', 'm-ours', 'animaux', now() - interval '1 year');
select tests.ok((select played_at > now() - interval '1 minute' from public.run_words where word = 'm-ours'),
                'a client cannot date its words');
select tests.logout();

-- ------------------------------------------------------- word popularity --

select tests.run_at('mb', now(), 20, array['m-chat', 'm-lynx']);
select tests.run_at('mc', now(), 10, array['m-chat', 'de:m-katze', 'm-solo']);
select tests.run_at('mc', now(), 10, array['de:m-katze']);
select tests.run_at('manon', now(), 10, array['de:m-katze']);
select public.refresh_word_popularity();
select tests.is((select share from public.word_popularity where word = 'm-chat'),
                3::double precision / (select count(*) from public.runs), 'its share is its runs over every run');

select tests.login('ma');
select tests.is((select uses from public.word_popularity where word = 'm-chat'), 3, 'every insert counts its words');
select tests.is((select lang from public.word_popularity where word = 'de:m-katze'), 'de', 'a scoped word keeps its language');
select tests.ok(not exists (select 1 from public.word_popularity where word = 'm-lynx'), 'under three uses, a word stays hidden');
select tests.is(tests.affected($$ update public.word_popularity_cache set uses = 999 $$), 0, 'a client cannot write the counts');
select tests.is(tests.affected($$ update public.word_popularity_total set runs = 1 $$), 0, 'nor the run total');
select tests.logout();

select tests.run_at('mb', now(), 5, array['m-lynx']);
select tests.login('ma');
select tests.is((select uses from public.word_popularity where word = 'm-lynx'), 3, 'a third run shows the word at once');
select tests.logout();

delete from public.runs where player_id = tests.uid('mc');
select tests.is((select uses from public.word_popularity_cache where word = 'm-chat'), 2, 'a deleted run takes its words back');
select tests.is((select uses from public.word_popularity_cache where word = 'de:m-katze'), 1, 'each of them');
select tests.ok(not exists (select 1 from public.word_popularity_cache where word = 'm-solo'), 'and drops a word left at zero');
select tests.login('ma');
select tests.ok(not exists (select 1 from public.word_popularity where word = 'm-chat'), 'a word back under three uses hides again');
select tests.logout();

-- --------------------------------------------------------- refresh_boards --

create function tests.board_as_before(p_stat text, p_period text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.display_name, 'avatar', t.avatar, 'value', t.value)
           order by t.value desc, t.display_name) filter (where t.rn <= 60), '[]'::jsonb)
    from (
      select p.id, p.display_name, p.avatar, x.value,
             row_number() over (order by x.value desc, p.display_name) as rn
        from public.leaderboard_values(p_stat,
               case when p_period = 'all' then '-infinity'::timestamptz else public.period_start(p_period) end) x
        join public.profiles p on p.id = x.player_id
        join auth.users u on u.id = p.id and not u.is_anonymous
       where x.value > 0
    ) t
$$;
create function tests.board_now(p_stat text, p_period text) returns jsonb
language sql stable security definer set search_path = public as $$
  select top from public.board_cache where stat = p_stat and period = p_period
$$;

select public.refresh_boards(false);
select public.refresh_boards(true);
select tests.ok(bool_and(tests.board_now(s, p) = tests.board_as_before(s, p)),
                'one pass over runs builds the same five boards, every period')
  from unnest(array['best', 'points', 'runs', 'words', 'combo']) s, unnest(array['day', 'week', 'all']) p;
select tests.ok(jsonb_array_length(tests.board_now('best', 'day')) > 0, 'with players on them');
select tests.ok(not exists (select 1 from jsonb_array_elements(tests.board_now('best', 'all')) e
                             where (e ->> 'id')::uuid = tests.uid('manon')), 'never an anonymous player');
