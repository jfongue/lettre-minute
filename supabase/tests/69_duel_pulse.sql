-- Le pouls d'une table (0161) : ce que la façade Cloudflare relit entre deux
-- `duel_sync`. Il dit la même table que la relecture complète, n'écrit rien,
-- et ne se lit que d'une place.

select tests.new_user(n) from unnest(array['ph', 'pf', 'px']) n;
select tests.befriend('ph', 'pf');

create function tests.pulse_seen(p_table uuid, p_player uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select last_seen from public.duel_seats where table_id = p_table and player = p_player
$$;
create function tests.pulse_age(p_table uuid) returns void
language sql security definer set search_path = public as $$
  update public.duel_seats set last_seen = clock_timestamp() - interval '1 minute' where table_id = p_table
$$;

select tests.login('ph');
create temp table pt as select public.duel_create('fr', array['animaux', 'pays'], 2) as id;
grant select on pt to public;
select tests.is(public.duel_invite((select id from pt), tests.uid('pf')), 'sent', 'the host invites a friend');
select tests.is((public.duel_pulse((select id from pt), 0) ->> 'invites')::int, 1, 'the pulse counts the open invitations');
select tests.is(
  public.duel_pulse((select id from pt), 0) -> 'table' ->> 'status',
  public.duel_sync((select id from pt), 0) -> 'table' ->> 'status',
  'and says the same status as the full read'
);
select tests.logout();

select tests.login('px');
select tests.is(public.duel_pulse((select id from pt), 0), null::jsonb, 'someone without a seat reads nothing');
select tests.logout();

select tests.login('pf');
select tests.is(public.duel_join((select id from pt), 2), 'joined', 'the friend sits down');
select tests.is(public.duel_ready((select id from pt), true), 'waiting', 'and is ready');
select tests.logout();

select tests.login('ph');
select tests.is(jsonb_array_length(public.duel_pulse((select id from pt), 0) -> 'seats'), 2, 'the pulse lists both seats');
select tests.is(public.duel_ready((select id from pt), true), 'started', 'the host starts the table');
select tests.is(public.duel_move((select id from pt), 1, 0, 'vote', 'animaux'), 'ok', 'and votes');
select tests.is(public.duel_move((select id from pt), 2, 0, 'powers', 'joker'), 'ok', 'then declares his powers');

select tests.is(public.duel_pulse((select id from pt), 0) -> 'table' ->> 'status', 'playing', 'the table plays');
select tests.is((public.duel_pulse((select id from pt), 0) ->> 'last_seq')::int, 2, 'the pulse names the last move');
select tests.is((public.duel_pulse((select id from pt), 0) ->> 'move_count')::int, 2, 'and counts them');
select tests.is(jsonb_array_length(public.duel_pulse((select id from pt), 1) -> 'moves'), 1, 'it returns the moves after a number');
select tests.is(
  public.duel_pulse((select id from pt), 0) -> 'moves',
  public.duel_sync((select id from pt), 0) -> 'moves',
  'the very moves the full read returns'
);
select tests.logout();

select tests.pulse_age((select id from pt));
create temp table pseen as select tests.pulse_seen((select id from pt), tests.uid('ph')) as at;
grant select on pseen to public;
select tests.login('ph');
select public.duel_pulse((select id from pt), 0);
select tests.logout();
select tests.is(tests.pulse_seen((select id from pt), tests.uid('ph')), (select at from pseen), 'the pulse writes no presence');

select tests.login_anon();
select tests.throws($$ select public.duel_pulse(gen_random_uuid(), 0) $$, 'the public key cannot read a pulse');
select tests.logout();
