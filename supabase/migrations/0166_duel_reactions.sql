-- Les réactions sur les mots du récap du duel synchro (règles 5) : un coup
-- `react` du journal, posé par le joueur de sa place, que la table accepte
-- encore une fois jouée (`over`). La charge est la même que celle des autres
-- coups : JSON, 240 caractères au plus, que le serveur ne lit pas.

alter table public.duel_moves drop constraint if exists duel_moves_kind_check;
alter table public.duel_moves add constraint duel_moves_kind_check check (kind in (
  'pick', 'word', 'pass', 'timeout', 'cheer', 'resign', 'echo',
  'vote', 'powers', 'skip', 'cast', 'end', 'react'
));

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
  -- Une réaction sur un mot du récap arrive après la partie : la table jouée la prend encore.
  if v_table.status <> 'playing' and not (p_kind = 'react' and v_table.status = 'over' and v_table.rules >= 5) then
    return 'closed';
  end if;
  if char_length(coalesce(p_payload, '')) > 240 then
    return 'forbidden';
  end if;
  if v_table.rules >= 5 then
    if p_kind not in ('vote', 'powers', 'word', 'skip', 'cast', 'end', 'timeout', 'react') then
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
  if p_kind in ('cheer', 'echo', 'vote', 'powers', 'skip', 'cast', 'end', 'react') and (v_seat.is_bot or v_seat.player is distinct from auth.uid()) then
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
