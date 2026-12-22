-- Le pouls d'une table de duel, pour la façade Cloudflare (worker/api) :
-- `duel_sync` recompte à chaque appel la population du classement et le rang
-- de chaque place, et chaque joueur assis la relit toutes les 450 ms. La
-- façade garde une relecture complète par table et ne demande entre deux que
-- ce pouls : ce qui peut changer d'un coup à l'autre, lu par les seules clés
-- primaires de la table, de ses places, de ses invitations et de ses coups.
-- Rien n'y est écrit, pas même la présence : la façade la tient par
-- `duel_seen`. Seul un joueur assis le lit, comme `duel_sync`.

create function public.duel_pulse(p_table uuid, p_after integer) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_table public.duel_tables;
begin
  select * into v_table from public.duel_tables where id = p_table;
  if not found or not exists (select 1 from public.duel_seats where table_id = p_table and player = auth.uid()) then
    return null;
  end if;

  return jsonb_build_object(
    'now', extract(epoch from clock_timestamp()),
    'table', jsonb_build_object(
      'status', case when v_table.status = 'lobby' and not public.duel_lobby_open(v_table) then 'closed' else v_table.status end,
      'host', v_table.host,
      'started_at', extract(epoch from v_table.started_at),
      'rematch', v_table.rematch,
      'public', v_table.listed,
      'ranked', v_table.ranked,
      'settled', v_table.settled_at is not null,
      'voided', v_table.voided
    ),
    'seats', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player', s.player,
        'owned', s.owned,
        'ready', s.ready,
        'seat', s.seat,
        'left', s.left_at is not null,
        'kicked', s.kicked_at is not null,
        'seen', extract(epoch from s.last_seen)
      ) order by s.joined_at, s.player)
      from public.duel_seats s where s.table_id = p_table
    ), '[]'::jsonb),
    'invites', (select count(*) from public.duel_invites i where i.table_id = p_table and i.answered_at is null),
    'move_count', (select count(*) from public.duel_moves m where m.table_id = p_table),
    'last_seq', (select coalesce(max(m.seq), 0) from public.duel_moves m where m.table_id = p_table),
    'moves', coalesce((
      select jsonb_agg(jsonb_build_object(
        'seq', m.seq, 'seat', m.seat, 'kind', m.kind, 'payload', m.payload, 'at', extract(epoch from m.at)
      ) order by m.seq)
      from public.duel_moves m where m.table_id = p_table and m.seq > coalesce(p_after, 0)
    ), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.duel_pulse(uuid, integer) from public, anon;
grant execute on function public.duel_pulse(uuid, integer) to authenticated;
