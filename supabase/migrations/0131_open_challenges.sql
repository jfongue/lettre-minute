-- Défis ouverts : un défi qu'on rejoint par un lien, sans être l'ami de
-- personne et sans compte nommé — un compte anonyme suffit, et c'est sous
-- « Anonyme » qu'il apparaît jusqu'à ce que son joueur se nomme.
--
-- Un défi ouvert porte un code de six caractères (`code`), lisible à voix
-- haute : ni 0, ni O, ni 1, ni I. Il tient trente joueurs au lieu de huit, et
-- ne se clôt plus quand chacun a joué — un lien qui circule amène encore du
-- monde — mais seulement vingt-quatre heures après la dernière partie jouée,
-- l'échéance qu'avaient déjà tous les défis (`challenge_expires_at`).
--
-- Un défi entre amis devient ouvert dès qu'un de ses joueurs en demande le
-- lien (`share_challenge`) ; un défi neuf l'est d'emblée quand il part sans
-- invité (`create_open_challenge`), d'un bilan de partie ou de l'accueil.
--
-- Deux pushs de plus, pour les seuls défis ouverts, qu'un lien peut remplir
-- de trente joueurs : `joined` dit au chef qu'un premier joueur a relevé son
-- défi, `passed` dit à chacun qu'on vient de le dépasser — au plus un par
-- heure et par défi pour un même joueur.

alter table public.challenges
  add column open boolean not null default false,
  add column code text unique check (code is null or code ~ '^[A-HJ-NP-Z2-9]{6}$');

-- Qui a déclenché le push, pour `joined` et `passed` : la fonction Edge
-- l'écrit sous son nom et son score.
alter table public.push_outbox add column actor uuid references public.profiles on delete cascade;

alter table public.push_outbox drop constraint push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check
  check (kind in ('invite', 'recap', 'duel', 'duel_cancel', 'match', 'joined', 'passed'));

-- ---------------------------------------------------------------- état --

create function public.challenge_capacity(p_challenge uuid) returns integer
language sql stable security definer set search_path = public as $$
  select case when open then 30 else 8 end from public.challenges where id = p_challenge;
$$;

-- Identique à 0008 pour un défi entre amis ; un défi ouvert attend son
-- échéance. Vrai pour un défi inconnu, comme avant.
create or replace function public.challenge_finished(p_challenge uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select (not c.open and not exists (
              select 1 from public.challenge_players
               where challenge_id = c.id and played_at is null
            ))
        or now() >= public.challenge_expires_at(c.id)
      from public.challenges c
     where c.id = p_challenge
  ), true);
$$;

create function public.new_challenge_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * 32)::integer, 1);
    end loop;
    exit when not exists (select 1 from public.challenges where code = v_code);
  end loop;
  return v_code;
end;
$$;

-- ------------------------------------------------------------- écrire --

-- Un défi sans invité, ouvert d'emblée : n'importe quel compte, anonyme
-- compris, le lance, vingt par jour au plus. Rend `{id, code}`, ou null.
create function public.create_open_challenge(
  p_lang text, p_seed bigint, p_categories text[], p_powers boolean default true, p_name text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_code text;
begin
  if auth.uid() is null then
    return null;
  end if;
  if (select count(*) from public.challenges
       where owner = auth.uid() and open and created_at > now() - interval '1 day') >= 20 then
    return null;
  end if;
  v_id := public.open_challenge(p_lang, p_seed, p_categories, '{}', null);
  v_code := public.new_challenge_code();
  update public.challenges
     set open = true,
         code = v_code,
         powers_allowed = coalesce(p_powers, true),
         name = nullif(left(btrim(coalesce(p_name, '')), 40), '')
   where id = v_id;
  return jsonb_build_object('id', v_id, 'code', v_code);
end;
$$;

-- Le lien d'un défi qui court, pour quiconque en est : le premier qui le
-- demande ouvre le défi. Null quand le défi est clos ou qu'on n'en est pas.
create function public.share_challenge(p_challenge uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_code text;
begin
  if not exists (
    select 1 from public.challenge_players where challenge_id = p_challenge and player_id = auth.uid()
  ) then
    return null;
  end if;
  select code into v_code from public.challenges where id = p_challenge for update;
  if v_code is not null then
    return v_code;
  end if;
  if public.challenge_finished(p_challenge) then
    return null;
  end if;
  v_code := public.new_challenge_code();
  update public.challenges set open = true, code = v_code where id = p_challenge;
  return v_code;
end;
$$;

-- Prendre place par le code. Répond `{status, id}` : `joined`, `already`,
-- `finished`, `full`, `unknown`, `forbidden` (aucun compte). Un joueur que le
-- chef a bloqué lit `full` : un blocage ne se dit jamais au bloqué (0014).
create function public.join_challenge(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_challenge public.challenges;
begin
  if auth.uid() is null then
    return jsonb_build_object('status', 'forbidden');
  end if;
  select * into v_challenge from public.challenges where code = upper(btrim(coalesce(p_code, ''))) for update;
  if v_challenge.id is null then
    return jsonb_build_object('status', 'unknown');
  end if;
  if exists (
    select 1 from public.challenge_players where challenge_id = v_challenge.id and player_id = auth.uid()
  ) then
    return jsonb_build_object('status', 'already', 'id', v_challenge.id);
  end if;
  if public.challenge_finished(v_challenge.id) then
    return jsonb_build_object('status', 'finished', 'id', v_challenge.id);
  end if;
  if exists (select 1 from public.blocks where blocker = v_challenge.owner and blocked = auth.uid())
     or (select count(*) from public.challenge_players where challenge_id = v_challenge.id)
        >= public.challenge_capacity(v_challenge.id) then
    return jsonb_build_object('status', 'full', 'id', v_challenge.id);
  end if;
  -- Venu de lui-même : il n'a pas d'invitation à recevoir.
  insert into public.challenge_players (challenge_id, player_id, seen_invite_at)
  values (v_challenge.id, auth.uid(), now());
  return jsonb_build_object('status', 'joined', 'id', v_challenge.id);
end;
$$;

-- Identique à 0008, la capacité du défi au lieu de huit.
create or replace function public.invite_to_challenge(p_challenge uuid, p_friends uuid[]) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_count integer;
  v_friends uuid[];
begin
  select owner into v_owner from public.challenges where id = p_challenge for update;
  if v_owner is null or v_owner <> auth.uid() then
    return 'forbidden';
  end if;
  if public.challenge_finished(p_challenge) then
    return 'finished';
  end if;

  select coalesce(array_agg(distinct friend), '{}') into v_friends
    from unnest(p_friends) as friend
   where public.challengeable(friend)
     and not exists (
       select 1 from public.challenge_players
        where challenge_id = p_challenge and player_id = friend
     );
  select count(*) into v_count from public.challenge_players where challenge_id = p_challenge;
  if v_count + cardinality(v_friends) > public.challenge_capacity(p_challenge) then
    return 'full';
  end if;

  insert into public.challenge_players (challenge_id, player_id)
  select p_challenge, friend from unnest(v_friends) as friend;
  return 'sent';
end;
$$;

-- Identique à 0008 ; la revanche d'un défi ouvert est ouverte, sous un code neuf.
create or replace function public.rematch_challenge(p_challenge uuid, p_seed bigint, p_categories text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_challenge public.challenges;
  v_players uuid[];
  v_id uuid;
begin
  select * into v_challenge from public.challenges where id = p_challenge for update;
  if v_challenge.id is null then
    return null;
  end if;
  if v_challenge.next_id is not null then
    return v_challenge.next_id;
  end if;
  if not public.challenge_finished(p_challenge) or not exists (
    select 1 from public.challenge_players
     where challenge_id = p_challenge and player_id = auth.uid() and played_at is not null
  ) then
    return null;
  end if;

  select array_agg(player_id) into v_players
    from public.challenge_players
   where challenge_id = p_challenge and played_at is not null;

  v_id := public.open_challenge(v_challenge.lang, p_seed, p_categories, v_players, p_challenge);
  if v_challenge.open then
    update public.challenges set open = true, code = public.new_challenge_code() where id = v_id;
  end if;
  update public.challenges set next_id = v_id where id = p_challenge;
  return v_id;
end;
$$;

-- Identique à 0003, les places de défi en plus : un joueur anonyme qui se
-- connecte pour afficher son nom garde ses défis, ses réactions et ceux
-- qu'il a lancés, au lieu de les perdre avec le compte effacé.
create or replace function public.complete_merge(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_from uuid;
begin
  if auth.uid() is null then
    return;
  end if;

  delete from public.account_merges
   where token = p_token and created_at > now() - interval '1 hour'
  returning anon_id into v_from;

  if v_from is null or v_from = auth.uid() then
    return;
  end if;
  if not exists (select 1 from auth.users where id = v_from and is_anonymous) then
    return;
  end if;

  update public.runs set player_id = auth.uid() where player_id = v_from;

  delete from public.word_submissions s
   where s.player_id = v_from
     and exists (
       select 1 from public.word_submissions t
        where t.player_id = auth.uid() and t.category_id = s.category_id and t.word = s.word
     );
  update public.word_submissions set player_id = auth.uid() where player_id = v_from;

  update public.challenge_players s set player_id = auth.uid()
   where s.player_id = v_from
     and not exists (
       select 1 from public.challenge_players t where t.challenge_id = s.challenge_id and t.player_id = auth.uid()
     );
  update public.challenge_reactions s set player_id = auth.uid()
   where s.player_id = v_from
     and not exists (
       select 1 from public.challenge_reactions t
        where t.challenge_id = s.challenge_id and t.player_id = auth.uid() and t.target = s.target
     );
  update public.challenges set owner = auth.uid() where owner = v_from;

  update public.profiles p
     set xp = p.xp + a.xp,
         runs = p.runs + a.runs,
         best_score = greatest(p.best_score, a.best_score),
         words_found = p.words_found + a.words_found,
         best_combo = greatest(p.best_combo, a.best_combo),
         updated_at = now()
    from public.profiles a
   where p.id = auth.uid() and a.id = v_from;

  delete from auth.users where id = v_from;
end;
$$;

-- ---------------------------------------------------------------- push --

-- La partie d'un défi ouvert : le chef apprend la première arrivée, chacun
-- apprend qu'on l'a dépassé. Un joueur n'en reçoit qu'un par heure et par
-- défi, quel qu'il soit : trente joueurs ne font pas trente notifications.
create function public.queue_open_challenge_pushes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_challenge public.challenges;
  v_first boolean;
begin
  select * into v_challenge from public.challenges where id = new.challenge_id;
  if not coalesce(v_challenge.open, false) then
    return new;
  end if;
  -- La première partie d'un autre que le chef.
  v_first := v_challenge.owner is not null and new.player_id <> v_challenge.owner and not exists (
    select 1 from public.challenge_players
     where challenge_id = new.challenge_id and played_at is not null
       and player_id not in (new.player_id, v_challenge.owner)
  );

  insert into public.push_outbox (player_id, kind, challenge_id, actor)
  select cp.player_id,
         case when v_first and cp.player_id = v_challenge.owner then 'joined' else 'passed' end,
         new.challenge_id,
         new.player_id
    from public.challenge_players cp
   where cp.challenge_id = new.challenge_id
     and cp.player_id <> new.player_id
     and cp.played_at is not null
     and ((v_first and cp.player_id = v_challenge.owner) or cp.score < new.score)
     and not exists (select 1 from public.bots b where b.id = cp.player_id)
     and not exists (
       select 1 from public.push_outbox o
        where o.challenge_id = new.challenge_id and o.player_id = cp.player_id
          and o.kind in ('joined', 'passed') and o.created_at > now() - interval '1 hour'
     );
  return new;
exception when others then
  return new;
end;
$$;

create trigger challenge_players_push_open
  after update of played_at on public.challenge_players
  for each row when (new.played_at is not null and old.played_at is null)
  execute function public.queue_open_challenge_pushes();

-- Identique à 0122 ; pour `joined` et `passed`, `owner_name` est le nom de
-- celui qui a joué (vide s'il est anonyme) et `score` ses points.
drop function public.claim_push_batch(integer);
create function public.claim_push_batch(p_limit integer default 200)
returns table (id bigint, kind text, challenge_id uuid, table_id uuid, token text, lang text, owner_name text, players integer, score integer)
language plpgsql security definer set search_path = public as $$
begin
return query
with claimed as (
update public.push_outbox o
set claimed_at = now(), attempts = o.attempts + 1
where o.id in (
select q.id from public.push_outbox q
where q.sent_at is null
and q.attempts < 5
and (q.claimed_at is null or q.claimed_at < now() - interval '2 minutes')
order by q.id
limit p_limit
for update skip locked
)
returning o.id, o.kind, o.challenge_id, o.table_id, o.player_id, o.actor
)
select c.id, c.kind, c.challenge_id, c.table_id, t.token, coalesce(t.lang, 'fr'),
case when c.kind = 'match' then coalesce((
  select p.display_name from public.duel_seats s join public.profiles p on p.id = s.player
   where s.table_id = c.table_id and s.player <> c.player_id limit 1
), '')
when c.kind in ('joined', 'passed') then coalesce((
  select p.display_name from public.profiles p
   where p.id = c.actor and not exists (select 1 from auth.users u where u.id = c.actor and u.is_anonymous)
), '')
else coalesce(host.display_name, owner.display_name, '') end,
case when c.table_id is null
then (select count(*) from public.challenge_players a where a.challenge_id = c.challenge_id)::integer
else public.duel_active_seats(c.table_id)
end,
(select a.score from public.challenge_players a where a.challenge_id = c.challenge_id and a.player_id = c.actor)
from claimed c
left join public.challenges ch on ch.id = c.challenge_id
left join public.profiles owner on owner.id = ch.owner
left join public.duel_tables dt on dt.id = c.table_id
left join public.profiles host on host.id = dt.host
left join public.push_tokens t on t.player_id = c.player_id;
end;
$$;

-- ---------------------------------------------------------------- lire --

-- Ce que montre la carte d'invitation avant qu'on rejoigne, au rôle `anon`
-- compris : l'invité d'un portail, sans compte, la lit et joue la partie
-- avant de se connecter pour inscrire son score. La graine n'est pas un
-- secret : chaque joueur d'un défi la reçoit avant de jouer.
create function public.challenge_preview(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'id', c.id,
           'code', c.code,
           'owner_name', coalesce(o.display_name, ''),
           'name', c.name,
           'lang', c.lang,
           'seed', c.seed,
           'category_ids', to_jsonb(c.category_ids),
           'powers_allowed', c.powers_allowed,
           'tuning', c.tuning,
           'created_at', c.created_at,
           'expires_at', public.challenge_expires_at(c.id),
           'finished', public.challenge_finished(c.id),
           'players', (select count(*) from public.challenge_players a where a.challenge_id = c.id),
           'played', (select count(*) from public.challenge_players a where a.challenge_id = c.id and a.played_at is not null),
           'capacity', public.challenge_capacity(c.id),
           'owner_score', (select a.score from public.challenge_players a
                            where a.challenge_id = c.id and a.player_id = c.owner and a.played_at is not null),
           'best_score', (select max(a.score) from public.challenge_players a where a.challenge_id = c.id and a.played_at is not null),
           'member', exists (select 1 from public.challenge_players a where a.challenge_id = c.id and a.player_id = auth.uid())
         )
    from public.challenges c
    left join public.profiles o on o.id = c.owner
   where c.code = upper(btrim(coalesce(p_code, '')));
$$;

-- Identique à 0125, `open`, `code` et `anonymous` (par joueur) en plus.
create or replace function public.challenge_detail(p_challenge uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_open boolean;
begin
  if not exists (
    select 1 from public.challenge_players where challenge_id = p_challenge and player_id = auth.uid()
  ) then
    return null;
  end if;
  v_open := public.challenge_finished(p_challenge) or exists (
    select 1 from public.challenge_players
     where challenge_id = p_challenge and player_id = auth.uid() and played_at is not null
  );

  return (
    select jsonb_build_object(
      'id', c.id,
      'owner_name', coalesce(o.display_name, ''),
      'owned', c.owner = auth.uid(),
      'lang', c.lang,
      'seed', c.seed,
      'category_ids', to_jsonb(c.category_ids),
      'created_at', c.created_at,
      'expires_at', public.challenge_expires_at(c.id),
      'finished', public.challenge_finished(c.id),
      'next_id', c.next_id,
      'powers_allowed', c.powers_allowed,
      'tuning', c.tuning,
      'name', c.name,
      'open', c.open,
      'code', c.code,
      'players', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'id', p.id,
                 'name', p.display_name,
                 'avatar', p.avatar,
                 'me', p.id = auth.uid(),
                 'bot', exists (select 1 from public.bots b where b.id = p.id),
                 'anonymous', exists (select 1 from auth.users u where u.id = p.id and u.is_anonymous),
                 'played_at', cp.played_at,
                 'score', cp.score,
                 'skips', cp.skips,
                 'best_combo', cp.best_combo,
                 'words', case
                   when cp.words is null then '[]'::jsonb
                   when v_open or p.id = auth.uid() then cp.words
                   else (select coalesce(jsonb_agg(jsonb_build_object('at', w -> 'at', 'points', w -> 'points')), '[]'::jsonb)
                           from jsonb_array_elements(cp.words) w)
                 end
               ) order by cp.played_at nulls last, cp.invited_at), '[]'::jsonb)
          from public.challenge_players cp
          join public.profiles p on p.id = cp.player_id
         where cp.challenge_id = c.id
      )
    )
    from public.challenges c
    left join public.profiles o on o.id = c.owner
   where c.id = p_challenge
  );
end;
$$;

-- Identique à 0041, `open` et `code` en plus : une colonne de sortie ne
-- s'ajoute qu'en recréant la fonction.
drop function public.my_challenges();
create function public.my_challenges()
returns table (
  id uuid, owner_name text, owned boolean, lang text, category_ids text[], created_at timestamptz,
  players integer, played integer, me_played boolean, my_score integer, finished boolean,
  expires_at timestamptz, seen_invite boolean, seen_recap boolean, next_id uuid, name text,
  hidden_stamp text, open boolean, code text
)
language sql stable security definer set search_path = public as $$
  select c.id,
         coalesce(o.display_name, ''),
         c.owner = auth.uid(),
         c.lang,
         c.category_ids,
         c.created_at,
         (select count(*) from public.challenge_players a where a.challenge_id = c.id)::integer,
         (select count(*) from public.challenge_players a where a.challenge_id = c.id and a.played_at is not null)::integer,
         me.played_at is not null,
         me.score,
         public.challenge_finished(c.id),
         public.challenge_expires_at(c.id),
         me.seen_invite_at is not null,
         me.seen_recap_at is not null,
         c.next_id,
         c.name,
         me.hidden_stamp,
         c.open,
         c.code
    from public.challenge_players me
    join public.challenges c on c.id = me.challenge_id
    left join public.profiles o on o.id = c.owner
   where me.player_id = auth.uid()
     and (not public.challenge_finished(c.id) or public.challenge_expires_at(c.id) > now() - interval '3 days')
   order by c.created_at desc
   limit 30;
$$;

revoke execute on function
  public.challenge_capacity(uuid),
  public.new_challenge_code(),
  public.queue_open_challenge_pushes()
  from public, anon, authenticated;
revoke execute on function
  public.create_open_challenge(text, bigint, text[], boolean, text),
  public.share_challenge(uuid),
  public.join_challenge(text),
  public.my_challenges()
  from public, anon;
grant execute on function
  public.create_open_challenge(text, bigint, text[], boolean, text),
  public.share_challenge(uuid),
  public.join_challenge(text),
  public.my_challenges()
  to authenticated;
revoke execute on function public.challenge_preview(text) from public;
grant execute on function public.challenge_preview(text) to anon, authenticated;
revoke execute on function public.claim_push_batch(integer) from public, anon, authenticated;
grant execute on function public.claim_push_batch(integer) to service_role;
