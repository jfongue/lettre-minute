-- `spy_best_run` (0167) : la partie qui place un joueur sur un classement de
-- meilleure partie, avec ses mots, pour n'importe qui, invité sans compte
-- compris ; jamais une autre de ses parties.

select tests.new_user('lea');
select tests.new_user('tom');

insert into public.runs (id, player_id, seed, score, best_combo, skips, created_at)
values ('00000000-0000-0000-0000-000000000001', tests.uid('lea'), 1, 40, 2, 0, now()),
       ('00000000-0000-0000-0000-000000000002', tests.uid('lea'), 2, 90, 3, 0, now() - interval '40 days'),
       ('00000000-0000-0000-0000-000000000003', tests.uid('lea'), 3, 20, 1, 0, now());
insert into public.run_words (run_id, word, category_id, points)
values ('00000000-0000-0000-0000-000000000001', 'chat', 'animaux', 10),
       ('00000000-0000-0000-0000-000000000001', 'chili', 'pays', 30);

select tests.login('tom');
select tests.is(public.spy_best_run('LEA', 'day') -> 'run' ->> 'score', '40', 'another player reads her best run of the day, by name in any case');
select tests.is(jsonb_array_length(public.spy_best_run('lea', 'day') -> 'run' -> 'run_words'), 2, 'with the words it said');
select tests.is(public.spy_best_run('lea', 'all') -> 'run' ->> 'score', '90', 'her best of all time is an older run');
select tests.is(public.spy_best_run('lea', 'day') ->> 'name', 'lea', 'and her name');
select tests.is(public.spy_best_run('tom', 'day'), null::jsonb, 'nothing for a period with no run');
select tests.is(public.spy_best_run('lea', 'year'), null::jsonb, 'nor for a period no board has');
select tests.is(public.spy_best_run('Anonyme', 'all'), null::jsonb, '« Anonyme » names nobody');
select tests.is(public.spy_best_run('nobody', 'all'), null::jsonb, 'nor does a name no one holds');
select tests.logout();

select tests.is(public.spy_best_run('lea', 'week') -> 'run' ->> 'score', '40', 'a guest without an account reads it too');
