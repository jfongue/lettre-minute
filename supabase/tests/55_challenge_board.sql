-- An open challenge's standings, read by its code under the anon role: settled
-- the way the app settles them, anonymous players unnamed, and no word given away.

select tests.new_user('bo');
select tests.new_user('b1');
select tests.new_user('banon', true);

select tests.login('bo');
select public.create_open_challenge('fr', 9, '{animaux}') ->> 'code' as code \gset
select tests.logout();
select id as cid from public.challenges where code = :'code' \gset

select tests.login_anon();
select tests.is((public.challenge_board(:'code') ->> 'played')::int, 0, 'nobody has played yet');
select tests.is(public.challenge_board('ZZZZZZ'), null, 'an unknown code shows nothing');

-- bo: chat (shared) 10 + lynx (alone) 20; b1: chat 10 + zebre (alone) 25; banon: chat 10.
select tests.login('bo');
select public.submit_challenge_run(:'cid', 30, 0, 1,
  '[{"categoryId": "animaux", "key": "chat", "points": 10}, {"categoryId": "animaux", "key": "lynx", "points": 20}]'::jsonb);
select tests.login('b1');
select public.join_challenge(:'code');
select public.submit_challenge_run(:'cid', 35, 0, 1,
  '[{"categoryId": "animaux", "key": "chat", "points": 10}, {"categoryId": "animaux", "key": "zebre", "points": 25}]'::jsonb);
select tests.login('banon');
select public.join_challenge(:'code');
select public.submit_challenge_run(:'cid', 10, 0, 1, '[{"categoryId": "animaux", "key": "chat", "points": 10}]'::jsonb);

select tests.login_anon();
select public.challenge_board(:'code') as board \gset
select tests.is((:'board'::jsonb ->> 'played')::int, 3, 'three runs are counted');
select tests.is(:'board'::jsonb -> 'players' -> 0 ->> 'name', 'b1', 'the higher settled score leads');
select tests.is((:'board'::jsonb -> 'players' -> 0 ->> 'score')::int, 41, 'a word nobody else found pays a quarter more, rounded');
select tests.is((:'board'::jsonb -> 'players' -> 1 ->> 'score')::int, 35, 'and a shared one pays its points');
select tests.is(:'board'::jsonb -> 'players' -> 2 ->> 'name', null, 'an anonymous player goes unnamed');
select tests.ok(position('chat' in :'board') = 0 and position('lynx' in :'board') = 0, 'no word is given away');
select tests.logout();
