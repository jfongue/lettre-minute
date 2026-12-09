-- Un seul défi (décision du 9 décembre 2026) : le défi entre amis et le défi
-- ouvert par lien n'en font plus qu'un.
-- - chaque défi a son code, donc son lien, dès sa création ; le chef y invite
--   ses amis, et n'importe qui y entre par le lien, anonymes compris ;
-- - trente places pour tous ;
-- - il se ferme vingt-quatre heures après sa création ; son bilan sort plus
--   tôt quand tous ses invités ont joué et que personne n'est entré par le
--   lien — un lien qui circule attend son échéance ;
-- - jamais de pouvoirs.
-- `challenges.open` reste, toujours vrai, pour les versions livrées qui le
-- lisent ; les fonctions qu'elles appellent gardent leur signature.

-- ------------------------------------------------------- un seul genre --

-- Toute ligne nouvelle — défi avec ou sans invité, revanche — est ouverte,
-- porte un code et refuse les pouvoirs. Nommé pour passer après les
-- déclencheurs `challenges_carry_*`, qui recopient ceux du défi précédent.
create function public.challenges_one_kind() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.open := true;
  -- Un défi qui court déjà garde ses pouvoirs : ses premiers joueurs les ont eus.
  new.powers_allowed := tg_op = 'UPDATE' and old.powers_allowed and new.powers_allowed;
  if new.code is null then
    new.code := public.new_challenge_code();
  end if;
  return new;
end;
$$;

revoke execute on function public.challenges_one_kind() from public, anon, authenticated;

create trigger challenges_zz_one_kind
  before insert or update of open, powers_allowed, code on public.challenges
  for each row execute function public.challenges_one_kind();

-- Les défis qui courent encore prennent leur code et leur lien.
update public.challenges
   set open = true
 where created_at > now() - interval '3 days';

-- Une place prise par le lien : celle que `join_challenge` ouvre, déjà vue, à
-- un autre que le chef. Les invités l'ont sans l'avoir vue, le chef l'a vue,
-- un joueur maison invité l'accepte aussitôt.
alter table public.challenge_players add column by_link boolean not null default false;

create function public.challenge_players_by_link() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Un joueur maison invité accepte d'emblée : il n'est pas venu par le lien.
  new.by_link := new.seen_invite_at is not null
    and new.player_id <> (select owner from public.challenges where id = new.challenge_id)
    and not exists (select 1 from public.bots where id = new.player_id);
  return new;
end;
$$;

revoke execute on function public.challenge_players_by_link() from public, anon, authenticated;

create trigger challenge_players_by_link
  before insert on public.challenge_players
  for each row execute function public.challenge_players_by_link();

-- ---------------------------------------------------------------- état --

create or replace function public.challenge_capacity(p_challenge uuid) returns integer
language sql stable security definer set search_path = public as $$
  select 30;
$$;

-- Vingt-quatre heures après la création, que des parties arrivent ou non.
create or replace function public.challenge_expires_at(p_challenge uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select created_at + interval '24 hours' from public.challenges where id = p_challenge;
$$;

-- Clos à l'échéance, ou quand tous ceux qui y sont assis ont joué — deux au
-- moins, pour qu'un chef seul ne referme pas son défi en jouant le premier —
-- sans que personne y soit entré par le lien. Vrai pour un défi inconnu.
create or replace function public.challenge_finished(p_challenge uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select now() >= c.created_at + interval '24 hours'
        or (
          (select count(*) from public.challenge_players where challenge_id = c.id) >= 2
          and not exists (
            select 1 from public.challenge_players
             where challenge_id = c.id and (played_at is null or by_link)
          )
        )
      from public.challenges c
     where c.id = p_challenge
  ), true);
$$;

-- ------------------------------------------------------------- écrire --

-- Identique à 0017, de zéro à vingt-neuf amis : sans invité, le défi attend
-- ceux qui viendront par son lien. Les pouvoirs demandés sont ignorés.
create or replace function public.create_challenge(
  p_lang text, p_seed bigint, p_categories text[], p_friends uuid[], p_powers boolean default true, p_name text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_friends uuid[];
  v_id uuid;
begin
  if not public.is_named_account() then
    return null;
  end if;
  select coalesce(array_agg(distinct friend), '{}') into v_friends
    from unnest(coalesce(p_friends, '{}')) as friend
   where public.challengeable(friend);
  if cardinality(v_friends) > 29 then
    return null;
  end if;
  v_id := public.open_challenge(p_lang, p_seed, p_categories, v_friends, null);
  update public.challenges
     set name = nullif(left(btrim(coalesce(p_name, '')), 40), '')
   where id = v_id;
  return v_id;
end;
$$;
