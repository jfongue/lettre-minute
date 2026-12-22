-- 0173 : l'adresse prouvée par Google, l'achat qui doit se prouver, les
-- plafonds des invitations et des notifications.

-- ------------------------------------------------------------ l'adresse --

select tests.new_user('squat');
select tests.new_user('calm');
update auth.users set encrypted_password = 'hash' where id in (tests.uid('squat'), tests.uid('calm'));
insert into auth.sessions (user_id) values (tests.uid('squat')), (tests.uid('calm'));

insert into auth.identities (provider_id, user_id, identity_data, provider) values ('e1', tests.uid('squat'), '{}', 'email');
select tests.is((select encrypted_password::text from auth.users where id = tests.uid('squat')), 'hash', 'an e-mail identity proves nothing and changes nothing');

insert into auth.identities (provider_id, user_id, identity_data, provider) values ('g1', tests.uid('squat'), '{}', 'google');
select tests.is((select encrypted_password::text from auth.users where id = tests.uid('squat')), '', 'Google proves the address: the older password falls');
select tests.is((select count(*)::int from auth.sessions where user_id = tests.uid('squat')), 0, 'and so do the older sessions');
select tests.is((select encrypted_password::text from auth.users where id = tests.uid('calm')), 'hash', 'nobody else is touched');
select tests.is((select count(*)::int from auth.sessions where user_id = tests.uid('calm')), 1, 'nor signed out');

-- ------------------------------------------------------------- l'achat --

select tests.new_user('buyer');
select tests.new_user('other');
select tests.login('buyer');
select public.record_purchase('premium_lifetime', 'invented-token-1', '');
select tests.is(public.my_premium_origin(), 'purchase', 'a fresh purchase counts while it waits');
select tests.throws('select public.premium_bought(auth.uid())', 'a player cannot ask about an account', '42501');
select tests.throws('select * from public.claim_premium_checks()', 'nor claim the checks', '42501');
select tests.throws('select public.premium_config(''https://evil.invalid'')', 'nor redirect them', '42501');
select tests.logout();

update public.purchases set created_at = now() - interval '4 days' where token = 'invented-token-1';
select tests.login('buyer');
select tests.is(public.my_premium(), false, 'without a check it stops counting after three days');
select public.record_purchase('premium_lifetime', 'invented-token-2', '');
select tests.is(public.my_premium(), false, 'and another invented token does not start the delay again');
select tests.logout();

update public.purchases set state = 'refused' where token = 'invented-token-1';
select tests.login('buyer');
select tests.is(public.my_premium(), false, 'nor after a refusal');
select tests.logout();
update public.purchases set state = 'verified', verified_at = now() where token = 'invented-token-2';
select tests.login('buyer');
select tests.is(public.my_premium(), true, 'a verified purchase counts, whatever came before');
select public.record_purchase('premium_lifetime', 'spam-token-' || n, '') from generate_series(1, 40) n;
select tests.logout();
select tests.is((select count(*)::int from public.purchases where account = tests.uid('buyer')), 20, 'twenty tokens per account at most');

delete from public.purchases;
insert into public.purchases (account, product, token, state, provider, created_at, verified_at) values
  (tests.uid('other'), 'premium_lifetime', 'waiting-000', 'pending', 'play', now(), null),
  (tests.uid('other'), 'premium_lifetime', 'old-verified', 'verified', 'play', now() - interval '9 days', now() - interval '9 days'),
  (tests.uid('other'), 'premium_lifetime', 'new-verified', 'verified', 'play', now(), now()),
  (tests.uid('other'), 'premium_lifetime', 'web-verified', 'verified', 'lemonsqueezy', now() - interval '9 days', now() - interval '9 days'),
  (tests.uid('other'), 'premium_lifetime', 'refused-0000', 'refused', 'play', now() - interval '9 days', null);
select tests.login_service();
select tests.is((select string_agg(token, ',' order by token) from public.claim_premium_checks()), 'old-verified,waiting-000',
                'the night looks again at what waits and at Google''s old purchases only');
select tests.is((select count(*)::int from public.claim_premium_checks()), 0, 'once');
select tests.is(length(public.premium_config('https://project.invalid/functions/v1/premium-verify')), 64, 'the function gets its secret');
select tests.logout();

-- -------------------------------------------------------- les invitations --

insert into public.tester_invites (email, invited_by, created_at)
select 'guest' || n || '@test.invalid', tests.uid('other'), now() - n * interval '1 minute' from generate_series(1, 60) n;
select tests.login_service();
select tests.is((select count(*)::int from public.claim_invites()), 50, 'fifty invitation mails a day for the whole game');
select tests.is((select count(*)::int from public.claim_invites()), 0, 'then none');
select tests.logout();
select tests.is((select count(*)::int from public.tester_invites where attempts = 0), 10, 'the others wait without losing a try');
update public.tester_invites set tried_at = now() - interval '25 hours', mailed_at = now() - interval '25 hours' where attempts > 0;
select tests.login_service();
select tests.is((select count(*)::int from public.claim_invites()), 10, 'and leave the next day');
select tests.logout();

-- ------------------------------------------------------ les notifications --

select tests.befriend('buyer', 'other');
select tests.login('other');
select public.create_challenge('fr', 1, '{animaux}', array[tests.uid('buyer')]) as ch \gset
select tests.logout();
delete from public.push_outbox;
insert into public.push_outbox (player_id, kind, challenge_id) select tests.uid('buyer'), 'invite', :'ch'::uuid from generate_series(1, 30);
insert into public.push_outbox (player_id, kind, challenge_id) select tests.uid('buyer'), 'recap', :'ch'::uuid from generate_series(1, 50);
select tests.is((select count(*)::int from public.push_outbox), 60, 'sixty notifications an hour per player, even in one statement');
insert into public.push_outbox (player_id, kind, challenge_id) values (tests.uid('buyer'), 'duel_cancel', :'ch'), (tests.uid('other'), 'invite', :'ch');
select tests.is((select count(*)::int from public.push_outbox), 62, 'a withdrawal always passes, and another player still gets theirs');
