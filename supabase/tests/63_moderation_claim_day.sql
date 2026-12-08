-- L'XP de modération se regarde avant d'être récupérée, et la récupération
-- rend les mots tranchés et la journée (0147).

select tests.new_user('p1');
select tests.new_user('m' || i) from generate_series(1, 3) i;
select tests.make_moderator('m' || i) from generate_series(1, 3) i;

select tests.propose('p1', 'animaux', 'loutre');
select tests.propose('p1', 'animaux', 'castor');
select tests.propose('p1', 'animaux', 'hermine');
select tests.propose('p1', 'animaux', 'blaireau');
select tests.vote('m1', 'animaux', 'loutre', 'correct');
select tests.vote('m1', 'animaux', 'castor', 'incorrect');
select tests.vote('m1', 'animaux', 'hermine', 'unsure');
select tests.vote('m1', 'animaux', 'blaireau', 'correct');
select tests.is(tests.vote('m2', 'animaux', 'loutre', 'correct'), 'accepted', 'loutre settles with m1');
select tests.vote('m2', 'animaux', 'blaireau', 'incorrect');
select tests.is(tests.vote('m3', 'animaux', 'blaireau', 'incorrect'), 'rejected', 'blaireau settles against m1');

select tests.login('m1');
select tests.is(public.peek_moderation_rewards() - array['waiting', 'paid_today', 'cap', 'per'],
                '{"settled": 2, "agreed": 1, "xp": 10}'::jsonb, 'the peek tells what waits to be claimed');
select tests.is((public.peek_moderation_rewards()->>'xp')::integer, 10, 'and marks nothing');

select tests.is((public.claim_moderation_rewards()->'words')::jsonb,
                '[{"display": "Loutre", "category": "animaux", "kind": "add", "status": "accepted", "agreed": true, "xp": 10},
                  {"display": "Blaireau", "category": "animaux", "kind": "add", "status": "rejected", "agreed": false, "xp": 0}]'::jsonb,
                'the claim names each word settled, oldest first, with its verdict and XP');
select tests.is(public.peek_moderation_rewards()->>'settled', '0', 'once claimed, nothing waits');
select tests.is((public.claim_moderation_rewards()->'words')::jsonb, '[]'::jsonb, 'and a second claim names nothing');

select tests.is((public.peek_moderation_rewards()->>'waiting')::integer, 1,
                'one decisive vote still waits for its verdict, the doubt not counted');
select tests.is((public.peek_moderation_rewards()->>'paid_today')::integer, 1, 'one vote of today is paid');
select tests.is((public.peek_moderation_rewards()->>'cap')::integer, 15, 'the cap is the setting''s');
select tests.is((public.peek_moderation_rewards()->>'per')::integer, 10, 'and so is the XP of a vote');
select tests.logout();

select tests.login_anon();
select tests.throws('select public.peek_moderation_rewards()', 'an anonymous request cannot peek');
select tests.logout();
