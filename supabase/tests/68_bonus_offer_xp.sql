-- La carte « modérateur » d'un bonus de niveau (0156) : l'XP du profil compte.

select tests.new_user(n) from unnest(array['ba', 'bb']) n;
select tests.run_at('ba', now(), 900, array['ba-un']);
select tests.run_at('bb', now(), 900, array['bb-un']);
update public.profiles set xp = 7321 where id = tests.uid('ba');
update public.profiles set xp = 1649 where id = tests.uid('bb');

select tests.login('ba');
select tests.is(public.answer_moderator_offer('bonus', true), true, 'xp earned outside the runs counts for the card');
select tests.logout();
select tests.is((select count(*)::int from public.moderators where id = tests.uid('ba')), 1, 'and he moderates');

select tests.login('bb');
select tests.is(public.answer_moderator_offer('bonus', true), false, 'under level 6 the card is still refused');
select tests.logout();
select tests.is((select count(*)::int from public.moderators where id = tests.uid('bb')), 0, 'and makes nobody a moderator');
