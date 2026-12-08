-- La modération récompense l'accord avec le verdict, après coup (0143) :
-- chaque vote tranché qui suivait le verdict rapporte de l'XP à réclamer,
-- plafonnée par jour de vote, et le classement compte ces votes confirmés.

select tests.new_user('p1');
select tests.new_user('m' || i) from generate_series(1, 4) i;
select tests.make_moderator('m' || i) from generate_series(1, 4) i;

-- Quatre juges : la langue est courte, deux voix tranchent.
select tests.propose('p1', 'animaux', 'loutre');
select tests.vote('m1', 'animaux', 'loutre', 'correct');
select tests.vote('m2', 'animaux', 'loutre', 'incorrect');
select tests.is(tests.vote('m3', 'animaux', 'loutre', 'incorrect'), 'rejected', 'two refusals block the word');

select tests.is((select xp from public.moderation_rewards where moderator_id = tests.uid('m2')), 10,
                'a refusal the verdict confirms earns ten');
select tests.is((select agreed from public.moderation_rewards where moderator_id = tests.uid('m1')), false,
                'a vote the verdict overturned is kept, unrewarded');
select tests.is((select xp from public.moderation_rewards where moderator_id = tests.uid('m1')), 0, 'it earns nothing');
select tests.is(tests.xp('m2'), 0, 'the server never writes the XP itself');

-- Ajouter vaut refuser : une validation confirmée rapporte autant.
select tests.propose('p1', 'animaux', 'castor');
select tests.vote('m1', 'animaux', 'castor', 'correct');
select tests.is(tests.vote('m2', 'animaux', 'castor', 'correct'), 'accepted', 'two « correct » let it in');
select tests.is((select xp from public.moderation_rewards r
                  where r.moderator_id = tests.uid('m1') and r.review_id = tests.review('animaux', 'castor')), 10,
                'an addition the verdict confirms earns as much as a refusal');

-- Le plafond se compte sur le jour du vote.
update public.game_config set value = 1 where key = 'moderation.rewardedPerDay';
select tests.propose('p1', 'animaux', 'hermine');
select tests.vote('m1', 'animaux', 'hermine', 'correct');
select tests.is(tests.vote('m3', 'animaux', 'hermine', 'correct'), 'accepted', 'a third word settles');
select tests.is((select xp from public.moderation_rewards r
                  where r.moderator_id = tests.uid('m1') and r.review_id = tests.review('animaux', 'hermine')), 0,
                'beyond the daily cap, an agreeing vote earns nothing');
select tests.is((select agreed from public.moderation_rewards r
                  where r.moderator_id = tests.uid('m1') and r.review_id = tests.review('animaux', 'hermine')), true,
                'but still counts as confirmed');

-- La réclamation rend le bilan une fois.
select tests.login('m1');
select tests.is(public.claim_moderation_rewards() - array['waiting', 'paid_today', 'cap', 'per', 'words'], '{"settled": 3, "agreed": 2, "xp": 10}'::jsonb,
                'the claim sums what settled since the last visit');
select tests.is(public.claim_moderation_rewards() - array['waiting', 'paid_today', 'cap', 'per', 'words'], '{"settled": 0, "agreed": 0, "xp": 0}'::jsonb,
                'a second claim finds nothing');
select tests.logout();
select tests.login_anon();
select tests.throws('select public.claim_moderation_rewards()', 'an anonymous request cannot claim');
select tests.logout();

-- Le classement compte les votes confirmés, sans les voix allégées.
select tests.is(public.player_board_value('moderation', '-infinity', tests.uid('m1')), 2, 'm1 has two confirmed votes');
select tests.is(public.player_board_value('moderation', '-infinity', tests.uid('m2')), 2, 'm2 too');
select tests.ok(exists (select 1 from public.leaderboard_values('moderation', '-infinity') v
                         where v.player_id = tests.uid('m3') and v.value = 2), 'the board reads m3');
update public.moderators set judged = 20, score = 40 where id = tests.uid('m3');
select tests.is(public.player_board_value('moderation', '-infinity', tests.uid('m3')), null::integer,
                'a lax moderator leaves the board');
select tests.ok(not exists (select 1 from public.leaderboard_values('moderation', '-infinity') v
                             where v.player_id = tests.uid('m3')), 'from every reading');

-- Un doute ne rapporte ni ne compte, même sur un mot tranché.
select tests.propose('p1', 'animaux', 'blaireau');
select tests.vote('m4', 'animaux', 'blaireau', 'unsure');
select tests.vote('m1', 'animaux', 'blaireau', 'incorrect');
select tests.vote('m2', 'animaux', 'blaireau', 'incorrect');
select tests.is(tests.vote('m3', 'animaux', 'blaireau', 'incorrect'), 'rejected', 'the doubt asked half a vote more');
select tests.is((select count(*)::integer from public.moderation_rewards where moderator_id = tests.uid('m4')), 0,
                'a doubt is neither rewarded nor counted');
