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
