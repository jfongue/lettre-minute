-- Open challenges: a code anyone joins by, anonymous players included,
-- thirty seats, closing by the clock alone, a preview the anon role reads,
-- the owner's block kept silent, seats that survive a merge, and pushes
-- that stay few.

select tests.new_user('oo');
select tests.new_user('o' || i) from generate_series(1, 31) i;
select tests.new_user('oanon', true);
select tests.new_user('oblocked');
select tests.befriend('oo', 'o1');
insert into public.blocks (blocker, blocked) values (tests.uid('oo'), tests.uid('oblocked'));

\set words '''[{"key": "chat", "category": "animaux", "points": 10, "at": 3.5, "rarity": 1}]'''

-- ------------------------------------------------------------- opening --

select tests.login_anon();
select tests.throws($$select public.create_open_challenge('fr', 1, '{animaux}')$$, 'the anon role cannot open one');

select tests.login('oanon');
select tests.ok(public.create_open_challenge('fr', 1, '{animaux}') ->> 'code' is not null,
                'an anonymous player opens an open challenge');

select tests.login('oo');
select public.create_open_challenge('fr', 42, '{animaux,pays}', false, '  Le grand  ') as opened \gset
select tests.logout();
select (:'opened'::jsonb ->> 'id') as open_id, (:'opened'::jsonb ->> 'code') as open_code \gset
select tests.ok(:'open_code' ~ '^[A-HJ-NP-Z2-9]{6}$', 'its code reads aloud: no 0, O, 1 or I');
select tests.ok((select open and not powers_allowed and name = 'Le grand' from public.challenges where id = :'open_id'),
                'it is open, with its rules and its trimmed name');
select tests.is((select count(*)::int from public.challenge_players where challenge_id = :'open_id'), 1,
                'the owner alone sits in it');

-- -------------------------------------------------------------- preview --

select tests.login_anon();
select tests.is(public.challenge_preview(lower(:'open_code')) ->> 'owner_name', 'oo', 'the anon role reads the preview, in any case');
select tests.is((public.challenge_preview(:'open_code') ->> 'seed')::bigint, 42::bigint, 'with what it takes to play it');
select tests.is((public.challenge_preview(:'open_code') ->> 'capacity')::int, 30, 'and thirty seats');
select tests.is(public.challenge_preview('ZZZZZZ'), null, 'an unknown code shows nothing');

-- -------------------------------------------------------------- joining --

select tests.login_anon();
select tests.throws(format('select public.join_challenge(%L)', :'open_code'), 'the anon role has no seat to take');

select tests.login('oanon');
select tests.is(public.join_challenge(' ' || lower(:'open_code') || ' ') ->> 'status', 'joined', 'an anonymous player joins by the code');
select tests.is(public.join_challenge(:'open_code') ->> 'status', 'already', 'once');
select tests.is(public.join_challenge('ZZZZZZ') ->> 'status', 'unknown', 'an unknown code is said so');
select tests.ok((public.challenge_detail(:'open_id') -> 'players') @> '[{"name": "Anonyme", "anonymous": true}]',
                'and shows as « Anonyme »');
select tests.logout();
select tests.ok(not exists (select 1 from public.push_outbox where challenge_id = :'open_id' and kind = 'invite'),
                'a player who came by the link gets no invitation push');

select tests.login('oblocked');
select tests.is(public.join_challenge(:'open_code') ->> 'status', 'full', 'a player the owner blocked reads « full »');
select tests.logout();
select tests.ok(not exists (select 1 from public.challenge_players where challenge_id = :'open_id' and player_id = tests.uid('oblocked')),
                'and takes no seat');

select format('select tests.login(%L); select public.join_challenge(%L);', 'o' || i, :'open_code')
  from generate_series(1, 28) i \gexec
select tests.logout();
select tests.is((select count(*)::int from public.challenge_players where challenge_id = :'open_id'), 30, 'thirty players fit');
select tests.login('o29');
select tests.is(public.join_challenge(:'open_code') ->> 'status', 'full', 'the thirty-first does not');

-- ------------------------------------------------------- closing, pushes --

select tests.login('oo');
select tests.is(public.submit_challenge_run(:'open_id', 100, 0, 1, :words), true, 'the owner plays');
select format('select tests.login(%L); select public.submit_challenge_run(%L, %s, 0, 1, %L);', 'o' || i, :'open_id', 10 * i, '[]')
  from generate_series(1, 28) i \gexec
select tests.login('oanon');
select tests.is(public.submit_challenge_run(:'open_id', 500, 0, 1, :words), true, 'the anonymous player plays');
select tests.logout();
select tests.ok(not public.challenge_finished(:'open_id'), 'everyone has played, and an open challenge still runs');

select tests.is((select count(*)::int from public.push_outbox where challenge_id = :'open_id' and kind = 'joined'), 1,
                'the owner hears of the first arrival');
select tests.is((select kind from public.push_outbox
                  where challenge_id = :'open_id' and player_id = tests.uid('oo') order by id limit 1), 'joined',
                'as « joined »');
select tests.is((select count(*)::int from public.push_outbox where challenge_id = :'open_id' and player_id = tests.uid('o1')), 1,
                'a player passed again and again hears it once an hour');
select tests.ok(not exists (select 1 from public.push_outbox where challenge_id = :'open_id' and player_id = tests.uid('oanon')),
                'the leader passed anyone ever passing them: nothing to hear');

select tests.login_service();
select tests.is((select owner_name from public.claim_push_batch(500) where challenge_id = :'open_id' and kind = 'joined'), 'o1',
                'the push names who played');
select tests.logout();

update public.challenge_players set played_at = now() - interval '25 hours' where challenge_id = :'open_id' and played_at is not null;
select tests.ok(public.challenge_finished(:'open_id'), 'a day without a run closes it');
select tests.login('o30');
select tests.is(public.join_challenge(:'open_code') ->> 'status', 'finished', 'and no one joins it then');
select tests.logout();

-- -------------------------------------------------- a friends' challenge --

select tests.login('oo');
select public.create_challenge('fr', 7, '{animaux}', array[tests.uid('o1')]) as friends \gset
select tests.login('o2');
select tests.is(public.share_challenge(:'friends'), null, 'only its players may share it');
select tests.login('o1');
select public.share_challenge(:'friends') as shared \gset
select tests.ok(:'shared' is not null, 'any of its players gets its link');
select tests.is(public.share_challenge(:'friends'), :'shared', 'always the same one');
select tests.logout();
select tests.ok((select open from public.challenges where id = :'friends'), 'which opens it');

-- ----------------------------------------------------------------- merge --

select tests.login('o31');
select tests.is(public.join_challenge(:'shared') ->> 'status', 'joined', 'a stranger joins a shared challenge');
select tests.logout();
update auth.users set is_anonymous = true where id = tests.uid('o31');
select tests.login('o31');
select public.prepare_merge() as merge_token \gset
select tests.login('o2');
select public.complete_merge(:'merge_token');
select tests.logout();
select tests.ok(exists (select 1 from public.challenge_players where challenge_id = :'friends' and player_id = tests.uid('o2')),
                'an anonymous player who signs in keeps their seat');
