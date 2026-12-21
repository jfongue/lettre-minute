-- 0165 — Le duel synchro.
--
-- Le duel tour à tour est fermé : tout le monde lance la même partie solo à la
-- même seconde, et chaque appareil déclare ce que la sienne a fait (vote,
-- pouvoirs, mot, passe, pouvoir lancé, fin) — `src/domain/duel.ts`,
-- `src/domain/duelLog.ts`, `docs/duel-synchro.md`. Le serveur ne juge toujours
-- rien.
--
-- - Une table monte à huit places (`duel_max_seats`), le classé restant en
--   un contre un.
-- - Le journal prend les coups du duel synchro, avec une charge plus longue
--   (un mot, ses points, le score qui suit). À huit joueurs qui déclarent en
--   même temps, la course au numéro ne tenait pas : pour une table de règles 5,
--   le serveur pose lui-même le numéro suivant, sous le verrou de la table.
-- - Un client d'avant les règles 5 ne s'assoit plus, ne fait plus la file et
--   ne lance plus de table : le duel tour à tour est fermé.
-- - Le règlement classé lit une fin déclarée (`end`) comme il lisait un temps
--   écoulé.

create or replace function public.duel_max_seats() returns integer
language sql immutable as $$ select 8 $$;

alter table public.duel_seats drop constraint if exists duel_seats_seat_check;
alter table public.duel_seats add constraint duel_seats_seat_check check (seat between 0 and 7);

alter table public.duel_moves drop constraint if exists duel_moves_seat_check;
alter table public.duel_moves add constraint duel_moves_seat_check check (seat between 0 and 7);

alter table public.duel_moves drop constraint if exists duel_moves_kind_check;
alter table public.duel_moves add constraint duel_moves_kind_check check (kind in (
  'pick', 'word', 'pass', 'timeout', 'cheer', 'resign', 'echo',
  'vote', 'powers', 'skip', 'cast', 'end'
));

alter table public.duel_moves drop constraint if exists duel_moves_payload_check;
alter table public.duel_moves add constraint duel_moves_payload_check check (char_length(payload) <= 240);

alter table public.duel_reports drop constraint if exists duel_reports_ranking_check;
alter table public.duel_reports add constraint duel_reports_ranking_check check (cardinality(ranking) between 2 and 8);

-- Le client d'avant les règles 5 ne prend plus de place : il ne saurait pas
-- rejouer la table. Il garde le droit de la quitter, d'où l'insertion seule.
create or replace function public.duel_seat_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.player is not distinct from auth.uid() and not new.is_bot then
    if tg_op = 'INSERT' and public.client_duel_rules() < 5 then
      raise exception 'duel_outdated' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.duel_tables t where t.id = new.table_id and t.status = 'lobby') then
      new.rules := public.client_duel_rules();
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.duel_queue_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.player is not distinct from auth.uid() and public.client_duel_rules() < 5 then
    raise exception 'duel_outdated' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists duel_queue_rules on public.duel_queue;
create trigger duel_queue_rules before insert on public.duel_queue
  for each row execute function public.duel_queue_rules();

revoke execute on function public.duel_queue_rules() from public, anon, authenticated;

-- Le coup d'un joueur. Pour une table de règles 5, le numéro est celui que le
-- serveur pose : huit appareils déclarent en même temps, et un coup perdu à la
-- course au numéro était un mot perdu.
create or replace function public.duel_move(p_table uuid, p_seq integer, p_seat integer, p_kind text, p_payload text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_table public.duel_tables;
  v_seat public.duel_seats;
  v_last integer;
  v_seq integer;
begin
  select * into v_table from public.duel_tables where id = p_table;
  if not found or not public.duel_seated(p_table) then
    return 'forbidden';
  end if;
  if v_table.status <> 'playing' then
    return 'closed';
  end if;
  if char_length(coalesce(p_payload, '')) > 240 then
    return 'forbidden';
  end if;
  if v_table.rules >= 5 then
    if p_kind not in ('vote', 'powers', 'word', 'skip', 'cast', 'end', 'timeout') then
      return 'forbidden';
    end if;
  elsif p_kind not in ('pick', 'word', 'pass', 'timeout', 'cheer', 'echo') or char_length(coalesce(p_payload, '')) > 80 then
    return 'forbidden';
  end if;
  select * into v_seat from public.duel_seats where table_id = p_table and seat = p_seat;
  if not found then
    return 'forbidden';
  end if;
  if p_kind in ('word', 'pass') and not (v_seat.is_bot or coalesce(v_seat.player = auth.uid(), false)) then
    return 'forbidden';
  end if;
  if p_kind in ('cheer', 'echo', 'vote', 'powers', 'skip', 'cast', 'end') and (v_seat.is_bot or v_seat.player is distinct from auth.uid()) then
    return 'forbidden';
  end if;
  if p_kind = 'echo' and v_table.rules < 2 then
    return 'forbidden';
  end if;
  if p_kind = 'timeout' and not v_seat.is_bot and v_seat.player is distinct from auth.uid()
    and v_seat.last_seen > clock_timestamp() - interval '8 seconds' then
    return 'forbidden';
  end if;

  if v_table.rules >= 5 then
    perform 1 from public.duel_tables where id = p_table for update;
    select coalesce(max(seq), 0) + 1 into v_seq from public.duel_moves where table_id = p_table;
  else
    select coalesce(max(seq), 0) into v_last from public.duel_moves where table_id = p_table;
    if p_seq <> v_last + 1 then
      return 'stale';
    end if;
    v_seq := p_seq;
  end if;
  begin
    insert into public.duel_moves (table_id, seq, seat, kind, payload, by)
    values (p_table, v_seq, p_seat, p_kind, coalesce(p_payload, ''), auth.uid());
  exception when unique_violation then
    return 'stale';
  end;
  update public.duel_seats set last_seen = now() where table_id = p_table and player = auth.uid();
  return 'ok';
end;
$$;

create or replace function public.duel_invite(p_table uuid, p_player uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_table public.duel_tables;
begin
  select * into v_table from public.duel_tables where id = p_table for update;
  if not found or v_table.host <> auth.uid() then
    return 'forbidden';
  end if;
  if not public.duel_lobby_open(v_table) then
    return 'closed';
  end if;
  if p_player = auth.uid() or exists (
    select 1 from public.duel_seats where table_id = p_table and player = p_player and left_at is null and kicked_at is null
  ) then
    return 'seated';
  end if;
  if public.duel_active_seats(p_table) >= public.duel_max_seats() then
    return 'full';
  end if;

  if exists (select 1 from public.bots where id = p_player) then
    insert into public.duel_seats (table_id, player, is_bot, owned, ready)
    values (p_table, p_player, true, 0, true)
    on conflict (table_id, player) do update
      set left_at = null, kicked_at = null, ready = true, joined_at = clock_timestamp();
    return 'seated';
  end if;

  if not exists (
    select 1 from public.friendships f
     where f.status = 'accepted'
       and ((f.requester = auth.uid() and f.addressee = p_player) or (f.addressee = auth.uid() and f.requester = p_player))
  ) then
    return 'forbidden';
  end if;
  -- Un blocage ne se dit jamais au bloqué (0014) : l'hôte lit 'sent'.
  if exists (select 1 from public.blocks where (blocker = p_player and blocked = auth.uid()) or (blocker = auth.uid() and blocked = p_player)) then
    return 'sent';
  end if;

  insert into public.duel_invites (table_id, invitee) values (p_table, p_player)
  on conflict (table_id, invitee) do update set created_at = now(), answered_at = null;
  return 'sent';
end;
$$;

create or replace function public.duel_join(p_table uuid, p_owned integer) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_table public.duel_tables;
  v_seat public.duel_seats;
begin
  if not public.is_named_account() then
    return 'forbidden';
  end if;
  select * into v_table from public.duel_tables where id = p_table for update;
  if not found then
    return 'closed';
  end if;
  select * into v_seat from public.duel_seats where table_id = p_table and player = auth.uid();
  if found and v_seat.kicked_at is not null then
    return 'kicked';
  end if;
  if found and v_seat.left_at is null then
    return 'joined';
  end if;
  if not public.duel_lobby_open(v_table) then
    return 'closed';
  end if;
  if not found and not exists (select 1 from public.duel_invites where table_id = p_table and invitee = auth.uid()) then
    return 'forbidden';
  end if;
  if public.duel_active_seats(p_table) >= public.duel_max_seats() then
    return 'full';
  end if;

  insert into public.duel_seats (table_id, player, owned)
  values (p_table, auth.uid(), greatest(0, least(coalesce(p_owned, 0), 999)))
  on conflict (table_id, player) do update
    set left_at = null, ready = false, joined_at = clock_timestamp(), owned = excluded.owned;
  update public.duel_invites set answered_at = now() where table_id = p_table and invitee = auth.uid();
  return 'joined';
end;
$$;

create or replace function public.duel_set_public(p_table uuid, p_public boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_table public.duel_tables;
begin
  select * into v_table from public.duel_tables where id = p_table for update;
  if not found or v_table.host <> auth.uid() then
    return 'forbidden';
  end if;
  if not public.duel_lobby_open(v_table) then
    return 'closed';
  end if;
  if coalesce(p_public, false) and public.duel_active_seats(p_table) >= public.duel_max_seats() then
    return 'full';
  end if;
  update public.duel_tables set listed = coalesce(p_public, false) where id = p_table;
  return case when coalesce(p_public, false) then 'public' else 'private' end;
end;
$$;

create or replace function public.duel_open_table_for(p_player uuid, p_lang text) returns uuid
language sql stable security definer set search_path = public as $$
  select t.id
    from public.duel_tables t
   where t.listed and t.lang = p_lang and public.duel_lobby_open(t)
     and public.duel_active_seats(t.id) < public.duel_max_seats()
     and not exists (select 1 from public.duel_seats s where s.table_id = t.id and s.player = p_player)
     and not exists (
       select 1 from public.duel_seats s join public.blocks b
         on (b.blocker = s.player and b.blocked = p_player) or (b.blocker = p_player and b.blocked = s.player)
        where s.table_id = t.id and s.left_at is null and s.kicked_at is null
     )
   order by public.duel_active_seats(t.id) desc, t.created_at
   limit 1;
$$;

create or replace function public.duel_matchmake(p_lang text, p_categories text[], p_owned integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_me public.duel_queue;
  v_other public.duel_queue;
  v_table uuid;
begin
  if not public.is_named_account() then
    raise exception 'named account required' using errcode = '42501';
  end if;
  if p_lang !~ '^[a-z]{2}$' or coalesce(cardinality(p_categories), 0) not between 1 and 60 then
    raise exception 'invalid queue entry' using errcode = '22023';
  end if;

  delete from public.duel_queue
   where (table_id is null and seen_at < now() - public.duel_queue_patience() and coalesce(away_until, now()) <= now())
      or (table_id is not null and seen_at < now() - interval '2 minutes');

  select * into v_me from public.duel_queue where player = auth.uid() for update;
  if found and v_me.table_id is not null then
    delete from public.duel_queue where player = auth.uid();
    if exists (select 1 from public.duel_tables t where t.id = v_me.table_id and public.duel_lobby_open(t)) then
      return jsonb_build_object('status', 'matched', 'table', v_me.table_id);
    end if;
  end if;

  v_table := public.duel_open_table_for(auth.uid(), p_lang);
  if v_table is not null then
    perform 1 from public.duel_tables where id = v_table for update;
    if public.duel_active_seats(v_table) < public.duel_max_seats() then
      insert into public.duel_seats (table_id, player, owned)
      values (v_table, auth.uid(), greatest(0, least(coalesce(p_owned, 0), 999)));
      delete from public.duel_queue where player = auth.uid();
      return jsonb_build_object('status', 'matched', 'table', v_table);
    end if;
  end if;

  select * into v_other from public.duel_queue q
   where q.table_id is null and q.player <> auth.uid() and q.lang = p_lang
     and not q.busy and coalesce(q.away_until, now()) <= now()
     and not exists (
       select 1 from public.blocks b
        where (b.blocker = auth.uid() and b.blocked = q.player) or (b.blocker = q.player and b.blocked = auth.uid())
     )
   order by q.joined_at
   limit 1
   for update skip locked;

  if not found then
    insert into public.duel_queue (player, lang, owned, categories)
    values (auth.uid(), p_lang, greatest(0, least(coalesce(p_owned, 0), 999)), p_categories)
    on conflict (player) do update
      set lang = excluded.lang, owned = excluded.owned, categories = excluded.categories,
          seen_at = now(), table_id = null;
    return jsonb_build_object('status', 'waiting');
  end if;

  insert into public.duel_tables (host, lang, seed, categories)
  values (v_other.player, v_other.lang, floor(random() * 4294967295)::bigint, v_other.categories)
  returning id into v_table;
  insert into public.duel_seats (table_id, player, owned, joined_at)
  values (v_table, v_other.player, v_other.owned, clock_timestamp()),
         (v_table, auth.uid(), greatest(0, least(coalesce(p_owned, 0), 999)), clock_timestamp() + interval '1 millisecond');
  update public.duel_queue set table_id = v_table, seen_at = now() where player = v_other.player;
  delete from public.duel_queue where player = auth.uid();
  return jsonb_build_object('status', 'matched', 'table', v_table);
end;
$$;

create or replace function public.duel_ready(p_table uuid, p_ready boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_table public.duel_tables;
begin
  select * into v_table from public.duel_tables where id = p_table for update;
  if not found or not public.duel_seated(p_table) then
    return 'closed';
  end if;
  if v_table.status <> 'lobby' then
    return case when v_table.status = 'playing' then 'started' else 'closed' end;
  end if;

  update public.duel_seats set ready = coalesce(p_ready, false), last_seen = now()
   where table_id = p_table and player = auth.uid();

  if public.duel_active_seats(p_table) >= 2 and not exists (
    select 1 from public.duel_seats where table_id = p_table and left_at is null and kicked_at is null and not ready
  ) then
    -- Une place d'un client d'avant le duel synchro (règles 5) ne lance plus rien.
    if exists (
      select 1 from public.duel_seats
       where table_id = p_table and not is_bot and left_at is null and kicked_at is null and rules < 5
    ) then
      return 'outdated';
    end if;
    update public.duel_seats s set seat = numbered.place
      from (
        select player, (row_number() over (order by joined_at, player) - 1)::smallint as place
          from public.duel_seats where table_id = p_table and left_at is null and kicked_at is null
      ) numbered
     where s.table_id = p_table and s.player = numbered.player;
    update public.duel_tables
       set status = 'playing', started_at = clock_timestamp(),
           rules = coalesce((
             select min(rules) from public.duel_seats
              where table_id = p_table and not is_bot and left_at is null and kicked_at is null
           ), 1)
     where id = p_table;
    update public.duel_invites set answered_at = now() where table_id = p_table and answered_at is null;
    return 'started';
  end if;
  return 'waiting';
end;
$$;

create or replace function public.duel_report(p_table uuid, p_ranking integer[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.duel_seats where table_id = p_table and player = auth.uid() and kicked_at is null and seat is not null
  ) then
    return;
  end if;
  update public.duel_tables set status = 'over', finished_at = coalesce(finished_at, now())
   where id = p_table and status = 'playing';
  if coalesce(cardinality(p_ranking), 0) between 2 and public.duel_max_seats() then
    insert into public.duel_reports (table_id, reporter, ranking)
    values (p_table, auth.uid(), p_ranking::smallint[])
    on conflict (table_id, reporter) do nothing;
  end if;
  perform public.duel_settle(p_table);
end;
$$;

create or replace function public.duel_settle(p_table uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_table public.duel_tables;
  v_seats integer;
  v_ranking smallint[];
  v_distinct integer;
  v_waiting integer;
  v_players uuid[] := '{}';
  v_ratings integer[] := '{}';
  v_games integer[] := '{}';
  v_deltas integer[];
  v_player uuid;
  v_row public.duel_ratings;
  v_valid boolean := true;
  v_after integer;
  v_boost integer;
begin
  select * into v_table from public.duel_tables where id = p_table for update;
  if not found or not v_table.ranked or v_table.settled_at is not null or v_table.status not in ('over', 'closed') then
    return;
  end if;

  select count(*) into v_seats from public.duel_seats where table_id = p_table and seat is not null;
  -- Un joueur encore là dont le rapport manque : on l'attend, un temps.
  select count(*) into v_waiting
    from public.duel_seats s
   where s.table_id = p_table and s.seat is not null and not s.is_bot and s.player is not null
     and s.left_at is null and s.kicked_at is null
     and not exists (select 1 from public.duel_reports r where r.table_id = p_table and r.reporter = s.player)
     and not exists (select 1 from public.duel_moves m where m.table_id = p_table and m.seat = s.seat and m.kind = 'resign');
  if v_waiting > 0 and coalesce(v_table.finished_at, now()) > now() - interval '30 seconds' then
    return;
  end if;

  select count(distinct ranking) into v_distinct from public.duel_reports where table_id = p_table;
  if v_distinct = 0 then
    -- Personne n'a rien rapporté : rien à classer. La table ne s'attend plus
    -- qu'une heure, le temps qu'un appareil revenu rapporte.
    if coalesce(v_table.finished_at, v_table.started_at) < now() - interval '1 hour' then
      update public.duel_tables set settled_at = now(), voided = true where id = p_table;
    end if;
    return;
  end if;
  select ranking into v_ranking from public.duel_reports where table_id = p_table limit 1;

  -- Le rapport doit être une permutation des places, et le journal le soutenir.
  if v_distinct > 1 or cardinality(v_ranking) <> v_seats or v_seats < 2
     or (select count(distinct x) from unnest(v_ranking) x where x between 0 and v_seats - 1) <> v_seats then
    v_valid := false;
  end if;
  if v_valid and exists (
    select 1 from public.duel_moves m where m.table_id = p_table and m.seat = v_ranking[1] and m.kind = 'resign'
  ) then
    v_valid := false;
  end if;
  if v_valid and exists (
    select 1 from unnest(v_ranking[2:]) loser
     where not exists (select 1 from public.duel_moves m where m.table_id = p_table and m.seat = loser and m.kind in ('timeout', 'resign', 'end'))
       and not exists (
         select 1 from public.duel_seats s
          where s.table_id = p_table and s.seat = loser and (s.left_at is not null or s.player is null)
       )
  ) then
    v_valid := false;
  end if;

  if v_valid then
    for i in 1 .. v_seats loop
      select player into v_player from public.duel_seats where table_id = p_table and seat = v_ranking[i];
      if v_player is null or exists (select 1 from public.duel_seats where table_id = p_table and seat = v_ranking[i] and is_bot) then
        v_valid := false;
        exit;
      end if;
      v_players := v_players || v_player;
    end loop;
  end if;

  -- Les mêmes comptes, trois parties classées en un jour : la suivante ne compte plus.
  if v_valid and (
    select count(*) from public.duel_tables t
     where t.ranked and t.settled_at > now() - interval '24 hours' and not t.voided and t.id <> p_table
       and (select array_agg(player order by player) from public.duel_rating_changes c where c.table_id = t.id)
           = (select array_agg(p order by p) from unnest(v_players) p)
  ) >= 3 then
    v_valid := false;
  end if;

  if not v_valid then
    update public.duel_tables set settled_at = now(), voided = true where id = p_table;
    return;
  end if;

  -- Toujours dans le même ordre, pour que deux règlements simultanés ne se bloquent pas.
  perform 1 from public.duel_ratings where player = any(v_players) order by player for update;
  foreach v_player in array v_players loop
    v_row := public.duel_rating_of(v_player);
    -- L'inactivité se fige ici : la partie repart de l'Elo qui restait.
    v_ratings := v_ratings || public.duel_effective_rating(v_row.rating, v_row.last_played_at);
    v_games := v_games || v_row.games;
  end loop;
  v_deltas := public.duel_elo_deltas(v_ratings, v_games);
  -- Tant que moins de dix joueurs sont Diamant, le pas est doublé.
  v_boost := public.duel_k_boost();
  for i in 1 .. cardinality(v_deltas) loop
    v_deltas[i] := v_deltas[i] * v_boost;
  end loop;

  for i in 1 .. cardinality(v_players) loop
    v_after := public.duel_settled_rating(v_ratings[i] + v_deltas[i], v_games[i] + 1);
    update public.duel_ratings
       set rating = v_after,
           games = games + 1,
           wins = wins + case when i = 1 then 1 else 0 end,
           peak = greatest(peak, v_after),
           last_played_at = now(),
           updated_at = now()
     where player = v_players[i];
    insert into public.duel_rating_changes (table_id, player, place, before, after)
    values (p_table, v_players[i], i, v_ratings[i], v_after);
  end loop;
  update public.duel_tables set settled_at = now() where id = p_table;
end;
$$;

-- Renoncer au départ ne vaut qu'avant que la partie ait vraiment commencé :
-- au vote, sans mot ni passe déclarés — le duel synchro n'a plus de choix de
-- draft qui le disait.
create or replace function public.duel_unstart(p_table uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_table public.duel_tables;
begin
  select * into v_table from public.duel_tables where id = p_table for update;
  if not found or not public.duel_seated(p_table) then
    return 'forbidden';
  end if;
  if v_table.status <> 'playing' then
    return 'closed';
  end if;
  if exists (select 1 from public.duel_moves where table_id = p_table and kind in ('pick', 'word', 'skip', 'cast', 'end'))
     or (v_table.rules >= 5 and v_table.started_at < now() - interval '12 seconds') then
    return 'started';
  end if;

  delete from public.duel_moves where table_id = p_table;
  update public.duel_seats set seat = null where table_id = p_table;
  update public.duel_seats set ready = false
   where table_id = p_table and not is_bot and left_at is null and kicked_at is null;
  update public.duel_tables set status = 'lobby', started_at = null where id = p_table;
  return 'back';
end;
$$;
