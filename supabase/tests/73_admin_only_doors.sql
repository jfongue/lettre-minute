-- 0170 : le rôle de super modérateur s'obtient encore seul, il n'ouvre plus que
-- la modération. Ce qui touche tous les joueurs demande un administrateur.

select tests.new_user('target');
select tests.new_user('sup');
select tests.make_super_moderator('sup');
select tests.new_user('adm');
select tests.make_admin('adm');
select tests.new_user('m1');
insert into public.moderators (id, judged, score) values (tests.uid('m1'), 60, 95);

select tests.login('m1');
select tests.is(public.answer_moderator_offer('super', true), true, 'an excellent moderator still becomes super on his own');
select tests.is(public.moderation_status('fr') ->> 'super', 'true', 'and is told so');
select tests.is(public.moderation_status('fr') ->> 'admin', 'false', 'without being an administrator');

select tests.login('sup');
select tests.is(public.set_feature_flag('duel', 'everyone', 'off'), 'forbidden', 'a super moderator changes no feature');
select tests.is(public.grant_premium(tests.uid('target'), true), 'forbidden', 'offers no Premium');
select tests.is(public.set_moderator(tests.uid('target'), true), 'forbidden', 'names no moderator');
select tests.is(public.force_ban('animaux', 'chat', 'Chat'), 'forbidden', 'removes no word alone');
select tests.is(public.add_word_direct('animaux', 'Ornithorynque'), 'forbidden', 'adds none alone');
select tests.is(public.amend_word('animaux', 'chat', 'Chat', 'Chatte'), 'forbidden', 'corrects none alone');
select tests.is(public.spy_runs('target', null, 30), null, 'reads nobody''s runs');
select tests.is(public.spy_profile('target'), null, 'nor anybody''s profile');
select tests.is(jsonb_typeof(public.profile_queue()), 'array', 'but still judges the profiles in review');
select tests.logout();
select tests.ok(not exists (select 1 from public.feature_flags where feature = 'duel'), 'nothing was written');

select tests.login('adm');
select tests.is(public.moderation_status('fr') ->> 'admin', 'true', 'an administrator is told so');
select tests.is(public.set_feature_flag('duel', 'everyone', 'off'), 'saved', 'and changes a feature');
select tests.logout();
