-- A challenge's lobby: who is playing right now, said by the server's clock.

select tests.new_user('lo');
select tests.new_user('l1');

select tests.login('lo');
select public.create_open_challenge('fr', 7, '{animaux}') ->> 'code' as code \gset
select tests.logout();
select id as cid from public.challenges where code = :'code' \gset

select tests.login('l1');
select public.join_challenge(:'code');
select tests.ok(not ((public.challenge_detail(:'cid') -> 'players') @> '[{"playing": true}]'), 'nobody plays at first');

select public.challenge_begin(:'cid');
select tests.login('lo');
select tests.ok((public.challenge_detail(:'cid') -> 'players') @> jsonb_build_array(jsonb_build_object('id', tests.uid('l1'), 'playing', true)),
                'a player who launched their run shows as playing to the others');

select tests.login('l1');
select public.submit_challenge_run(:'cid', 30, 0, 1, '[{"categoryId": "animaux", "key": "chat", "points": 10}]'::jsonb);
select tests.ok(not ((public.challenge_detail(:'cid') -> 'players') @> '[{"playing": true}]'), 'and no longer once the run is in');

select tests.login('lo');
select public.challenge_begin(:'cid');
select tests.logout();
update public.challenge_players set started_at = now() - interval '3 minutes'
 where challenge_id = :'cid' and player_id = tests.uid('lo');
select tests.login('l1');
select tests.ok(not ((public.challenge_detail(:'cid') -> 'players') @> '[{"playing": true}]'), 'a run left unsent stops showing after two minutes');

select tests.login_anon();
select tests.throws(format('select public.challenge_begin(%L)', :'cid'), 'the anon role starts nothing');
select tests.logout();

-- ---------------------------------------------------------------- pushes --

select tests.new_user('lp');
select tests.new_user('lq' || i) from generate_series(1, 4) i;

select tests.login('lp');
select public.create_open_challenge('fr', 8, '{animaux}') ->> 'code' as pcode \gset
select tests.logout();
select id as pid from public.challenges where code = :'pcode' \gset

select tests.login('lq1');
select public.join_challenge(:'pcode');
select public.submit_challenge_run(:'pid', 40, 0, 1, '[]'::jsonb);
select tests.logout();
select tests.is((select count(*)::int from public.push_outbox where challenge_id = :'pid' and player_id = tests.uid('lp') and kind = 'joined'), 1,
                'the owner who shared the link before playing hears of the first arrival');

select tests.login('lq2');
select public.join_challenge(:'pcode');
select public.submit_challenge_run(:'pid', 80, 0, 1, '[]'::jsonb);
select tests.logout();
select tests.is((select count(*)::int from public.push_outbox where challenge_id = :'pid' and player_id = tests.uid('lq1')), 1,
                'a player passed hears it');
update public.push_outbox set created_at = now() - interval '2 hours' where challenge_id = :'pid';
select tests.login('lq3');
select public.join_challenge(:'pcode');
select public.submit_challenge_run(:'pid', 120, 0, 1, '[]'::jsonb);
select tests.logout();
select tests.is((select count(*)::int from public.push_outbox where challenge_id = :'pid' and player_id = tests.uid('lq1')), 1,
                'and not again within six hours of the same challenge');

-- Trois par jour, tous défis confondus.
select tests.login('lq4');
select public.create_open_challenge('fr', 9 + i, '{animaux}') ->> 'code' from generate_series(1, 4) i;
select tests.logout();
select format('select tests.login(%L); select public.join_challenge(%L); select public.submit_challenge_run(%L, 10, 0, 1, %L);
               select tests.login(%L); select public.join_challenge(%L); select public.submit_challenge_run(%L, 50, 0, 1, %L);',
              'lq4', c.code, c.id, '[]', 'lq1', c.code, c.id, '[]')
  from public.challenges c where c.owner = tests.uid('lq4') \gexec
select tests.logout();
select tests.is((select count(*)::int from public.push_outbox where player_id = tests.uid('lq4') and kind in ('joined', 'passed')), 3,
                'a player hears three of them a day at most, whatever the challenge');
