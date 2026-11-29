-- Le duel sonne de nouveau par Realtime, cette fois avec le client qui écoute
-- (`src/lib/realtime.ts`, fonctionnalité `realtime`) : les neuf déclencheurs
-- de 0121, que 0126 avait retirés, reviennent tels quels.
--
-- Le 27 novembre, `realtime.messages` n'avait aucune partition : le service
-- Realtime ne les crée (la veille, le jour et trois jours d'avance) que tant
-- qu'un client se connecte au projet, et aucun ne le faisait. Chaque coup
-- payait alors une sous-transaction et un avertissement pour un envoi refusé.
-- La sonnette regarde donc d'abord si la partition du jour existe, ce qui ne
-- coûte qu'une lecture du catalogue : sans elle, personne n'écoute, et elle se
-- tait sans rien tenter. La table des tests, elle, n'est pas partitionnée.

create or replace function public.duel_ring(p_topic text, p_event text, p_payload jsonb default '{}')
returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from pg_class where oid = 'realtime.messages'::regclass and relkind = 'p')
     and to_regclass('realtime.messages_' || to_char(now() at time zone 'utc', 'YYYY_MM_DD')) is null then
    return;
  end if;
  begin
    perform realtime.send(p_payload, p_event, p_topic, true);
  exception when others then
    -- Une sonnerie manquée ne coûte qu'une lecture ; un coup refusé coûterait la partie.
    raise warning 'duel_ring %: %', p_topic, sqlerrm;
  end;
end;
$$;

revoke execute on function public.duel_ring(text, text, jsonb) from public, anon, authenticated;

create trigger duel_moves_ring_insert after insert on public.duel_moves
  referencing new table as fresh for each statement execute function public.duel_ring_moves();
create trigger duel_moves_ring_delete after delete on public.duel_moves
  referencing old table as gone for each statement execute function public.duel_ring_moves();

create trigger duel_tables_ring after update on public.duel_tables
  referencing new table as fresh old table as gone for each statement execute function public.duel_ring_tables();

create trigger duel_seats_ring_insert after insert on public.duel_seats
  referencing new table as fresh for each statement execute function public.duel_ring_seats();
create trigger duel_seats_ring_update after update on public.duel_seats
  referencing new table as fresh old table as gone for each statement execute function public.duel_ring_seats();
create trigger duel_seats_ring_delete after delete on public.duel_seats
  referencing old table as gone for each statement execute function public.duel_ring_seats();

create trigger duel_invites_ring_insert after insert on public.duel_invites
  referencing new table as fresh for each statement execute function public.duel_ring_invites();
create trigger duel_invites_ring_update after update on public.duel_invites
  referencing new table as fresh old table as gone for each statement execute function public.duel_ring_invites();
create trigger duel_invites_ring_delete after delete on public.duel_invites
  referencing old table as gone for each statement execute function public.duel_ring_invites();
