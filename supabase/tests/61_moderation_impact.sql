-- Ce que les voix d'un modérateur ont changé (0145) : mots entrés avec son
-- « correct », bloqués avec son « incorrect », et le plus joué de la semaine.

select tests.new_user('p1');
select tests.new_user('m' || i) from generate_series(1, 3) i;
select tests.make_moderator('m' || i) from generate_series(1, 3) i;

select tests.propose('p1', 'animaux', 'loutre');
select tests.vote('m1', 'animaux', 'loutre', 'correct');
select tests.vote('m2', 'animaux', 'loutre', 'correct');
select tests.propose('p1', 'animaux', 'castor');
select tests.vote('m1', 'animaux', 'castor', 'correct');
select tests.vote('m2', 'animaux', 'castor', 'correct');
select tests.propose('p1', 'animaux', 'licorne');
select tests.vote('m1', 'animaux', 'licorne', 'incorrect');
select tests.vote('m3', 'animaux', 'licorne', 'incorrect');
select tests.propose('p1', 'animaux', 'hermine');
select tests.vote('m1', 'animaux', 'hermine', 'incorrect');
select tests.vote('m2', 'animaux', 'hermine', 'correct');
select tests.vote('m3', 'animaux', 'hermine', 'correct');

-- Castor joué trois fois cette semaine, loutre une fois, et une fois il y a un mois.
select tests.run_at('p1', now() - interval '1 day', 50, array['castor', 'loutre']);
select tests.run_at('p1', now() - interval '2 days', 50, array['castor']);
select tests.run_at('p1', now() - interval '3 days', 50, array['castor']);
select tests.run_at('p1', now() - interval '30 days', 50, array['loutre']);

select tests.login('m1');
select tests.is(public.moderation_impact('fr'),
                '{"entered": 2, "blocked": 1, "confirmed": 3, "word": "Castor", "category": "animaux", "plays": 3}'::jsonb,
                'two words in, one blocked, castor played three times this week');
select tests.is(public.moderation_impact('de') ->> 'entered', '0', 'another language counts its own');
select tests.logout();

select tests.login('m3');
select tests.is(public.moderation_impact('fr'),
                '{"entered": 1, "blocked": 1, "confirmed": 2, "word": null, "category": null, "plays": 0}'::jsonb,
                'a word in that nobody played names none');
select tests.logout();

select tests.login('p1');
select tests.is(public.moderation_impact('fr'), null::jsonb, 'a player who is not a moderator reads nothing');
select tests.logout();
