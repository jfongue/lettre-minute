-- Le battement de présence (0141) : il rafraîchit la place de qui le donne,
-- de personne d'autre, et ne sonne jamais.

select tests.new_user(n) from unnest(array['sh', 'sx']) n;

create function tests.seen_age(p_table uuid, p_player uuid) returns double precision
language sql stable security definer set search_path = public as $$
  select extract(epoch from clock_timestamp() - last_seen) from public.duel_seats
   where table_id = p_table and player = p_player
$$;
create function tests.age_seats(p_table uuid) returns void
language sql security definer set search_path = public as $$
  update public.duel_seats set last_seen = clock_timestamp() - interval '1 minute' where table_id = p_table
$$;
create function tests.leave_seat(p_table uuid, p_player uuid) returns void
language sql security definer set search_path = public as $$
  update public.duel_seats set left_at = now() where table_id = p_table and player = p_player
$$;
create function tests.ring_count(p_topic text) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::int from realtime.messages where topic = p_topic
$$;

select tests.login('sh');
create temp table st as select public.duel_create('fr', array['animaux', 'pays'], 2) as id;
grant select on st to authenticated, anon;
select tests.logout();

select tests.age_seats((select id from st));
create temp table rings_before as select tests.ring_count('duel:' || (select id from st)) as n;
grant select on rings_before to authenticated, anon;

select tests.login('sh');
select public.duel_seen((select id from st));
select tests.logout();
select tests.ok(tests.seen_age((select id from st), tests.uid('sh')) < 5, 'a beat refreshes the seat of whoever gives it');
select tests.is(tests.ring_count('duel:' || (select id from st)), (select n from rings_before), 'and never rings the table');

select tests.age_seats((select id from st));
select tests.login('sx');
select public.duel_seen((select id from st));
select tests.logout();
select tests.ok(tests.seen_age((select id from st), tests.uid('sh')) > 30, 'someone without a seat refreshes nothing');

select tests.leave_seat((select id from st), tests.uid('sh'));
select tests.age_seats((select id from st));
select tests.login('sh');
select public.duel_seen((select id from st));
select tests.logout();
select tests.ok(tests.seen_age((select id from st), tests.uid('sh')) > 30, 'nor does a player who left the table');

select tests.login_anon();
select tests.throws($$ select public.duel_seen(gen_random_uuid()) $$, 'the public key cannot beat');
select tests.logout();
