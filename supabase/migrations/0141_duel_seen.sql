-- Un battement de présence pour la table de duel, sans relecture.
--
-- Sous Realtime, la relecture de `duel_sync` n'est plus qu'un filet : chaque
-- coup sonne, l'appareil relit alors. Mais `last_seen`, qui désigne le meneur
-- (`driverOf`) et dit qui s'est absenté, ne se rafraîchissait qu'à la lecture,
-- si bien que le filet ne pouvait s'étirer au-delà d'une seconde sans que la
-- table croie ses joueurs partis. `duel_seen` ne fait que cette écriture-là,
-- toutes les deux secondes, et laisse le filet passer à trois.
--
-- Elle n'écrit pas plus d'une fois par seconde, ni pour qui n'est plus assis,
-- et ne sonne jamais : `last_seen` n'entre pas dans `duel_ring_seats` (0121).

create function public.duel_seen(p_table uuid) returns void
language sql security definer set search_path = public as $$
  update public.duel_seats set last_seen = now()
   where table_id = p_table and player = auth.uid() and left_at is null and kicked_at is null
     and last_seen < clock_timestamp() - interval '1 second';
$$;

revoke execute on function public.duel_seen(uuid) from public, anon;
grant execute on function public.duel_seen(uuid) to authenticated;
