-- Les cartes témoins (0144) : un mot tranché à l'unanimité revient, environ
-- une carte sur dix, à un modérateur qui ne l'a pas jugé ; son vote ne touche
-- pas au mot et nourrit son score tout de suite.

select tests.new_user('p1');
select tests.new_user('m' || i) from generate_series(1, 5) i;
select tests.make_moderator('m' || i) from generate_series(1, 5) i;
update public.game_config set value = 2 where key = 'moderation.witnessEvery';

-- Langue courte : deux voix tranchent. Deux mots à l'unanimité, un troisième
-- avec une voix contre.
select tests.propose('p1', 'animaux', 'loutre');
select tests.vote('m' || i, 'animaux', 'loutre', 'correct') from generate_series(1, 2) i;
select tests.propose('p1', 'animaux', 'licorne');
select tests.vote('m' || i, 'animaux', 'licorne', 'incorrect') from generate_series(1, 2) i;
select tests.propose('p1', 'animaux', 'castor');
select tests.vote('m4', 'animaux', 'castor', 'incorrect');
select tests.vote('m' || i, 'animaux', 'castor', 'correct') from generate_series(1, 2) i;
select tests.is((select status from public.word_reviews where id = tests.review('animaux', 'loutre')), 'accepted', 'loutre is in');
select tests.is((select status from public.word_reviews where id = tests.review('animaux', 'licorne')), 'rejected', 'licorne is out');

-- Trop frais : aucun témoin.
select tests.login('m4');
select tests.is((select count(*)::integer from public.moderation_witness('fr')), 0, 'a word settled today is no witness');
select tests.logout();
update public.word_reviews set decided_at = now() - interval '2 days';

select tests.ok(public.witness_candidate(tests.review('animaux', 'loutre')), 'a unanimous word is a witness');
select tests.ok(not public.witness_candidate(tests.review('animaux', 'castor')), 'a word with a dissent is not');

-- m5 n'a pas encore voté : pas de témoin avant deux voix réelles.
select tests.login('m5');
select tests.is((select count(*)::integer from public.moderation_witness('fr')), 0, 'no witness before enough real votes');
select tests.logout();
select tests.propose('p1', 'animaux', 'hermine');
select tests.propose('p1', 'animaux', 'blaireau');
select tests.vote('m5', 'animaux', 'hermine', 'unsure');
select tests.vote('m5', 'animaux', 'blaireau', 'unsure');

select tests.login('m5');
select tests.ok((select w.id from public.moderation_witness('fr') w)
                  in (tests.review('animaux', 'loutre'), tests.review('animaux', 'licorne')),
                'two real votes later, a unanimous word comes back');
select tests.is((select w.reasons from public.moderation_witness('fr') w), '[]'::jsonb, 'with no reasons to give it away');
select tests.is(public.cast_witness_vote(tests.review('animaux', 'loutre'), 'incorrect'), 'pending',
                'its vote answers like any vote that settles nothing');
select tests.is(public.cast_witness_vote(tests.review('animaux', 'licorne'), 'incorrect'), 'pending', 'a second witness');
select tests.is(public.cast_witness_vote(tests.review('animaux', 'castor'), 'correct'), 'gone', 'a disputed word cannot be a witness');
select tests.is((select count(*)::integer from public.moderation_witness('fr')), 0, 'the count restarts after a witness');
select tests.logout();

select tests.is((select status from public.word_reviews where id = tests.review('animaux', 'loutre')), 'accepted',
                'the witness word does not move');
select tests.is((select score::integer from public.moderators where id = tests.uid('m5')), 50,
                'one agreement and one miss make fifty at once');
select tests.is((select judged from public.moderators where id = tests.uid('m5')), 2, 'both count as judged');
select tests.is((select count(*)::integer from public.moderation_rewards where moderator_id = tests.uid('m5')), 0,
                'a witness earns no XP');

-- Un juge qui a voté sur le mot ne le revoit pas.
select tests.login('m1');
select tests.is(public.cast_witness_vote(tests.review('animaux', 'loutre'), 'correct'), 'gone', 'a voter never gets their own word back');
select tests.logout();
