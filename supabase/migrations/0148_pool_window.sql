-- Les files classées en différé deviennent des duels un contre un qui
-- glissent (décisions du 9 décembre 2026) :
-- - une file ne garde que ses quatre dernières parties jouées ; un joueur la
--   rejoue dès que sa dernière partie en est sortie, quatre parties plus tard ;
-- - chaque place prise tire **un seul adversaire**, la partie gardée la plus
--   récente d'un autre joueur, contre qui l'on court et se règle (n = 1) ;
-- - **chaque partie n'a qu'un duel** : celui de son adversaire tiré, ou, pour
--   l'ouvreur d'une file, celui du premier qui la joue. Les arrivants suivants
--   qui la tirent se règlent contre elle sans la faire bouger ni la montrer à
--   son joueur (`duel_pool_pairs.first_counts`) : chacun ne voit qu'un
--   adversaire par grille ;
-- - plus de quart de plus pour un mot que l'autre n'a pas : chacun compte ses
--   points, une même clé jouée deux fois ne payant qu'une fois ;
-- - le bilan rend les mots de l'adversaire, lettres comprises : on ne les voit
--   qu'une fois sa propre partie jouée ;
-- - la cote de la file est la moyenne des quatre parties gardées (la cote de
--   chacun à sa place prise) et glisse avec ceux qui la jouent ; plus de
--   plafond de joueurs ni de durée de vie, une file se ferme après
--   vingt-quatre heures sans partie. Elle reste d'une seule langue.
--
-- Un joueur pouvant jouer plusieurs fois une même file, places et paires se
-- désignent désormais par la partie (`duel_pool_entries.id`). Les fonctions
-- que les versions livrées appellent gardent leur signature, la file en
-- paramètre : elles visent la dernière place du joueur dans cette file.

-- ---------------------------------------------------------------- tables --

alter table public.duel_pool_entries drop constraint duel_pool_entries_pkey;
alter table public.duel_pool_entries add column id uuid not null default gen_random_uuid();
alter table public.duel_pool_entries add primary key (id);
-- La cote du joueur à la place prise : ce qu'il apporte à la moyenne de la file.
alter table public.duel_pool_entries add column rating integer;
-- La partie contre qui cette place court et se règle ; nulle pour l'ouvreur,
-- que réglera la partie suivante.
alter table public.duel_pool_entries add column opponent uuid references public.duel_pool_entries on delete set null;
create index duel_pool_entries_pool_idx on public.duel_pool_entries (pool, played_at desc);
-- Une seule place pas encore jouée par joueur et par file.
create unique index duel_pool_entries_open_idx on public.duel_pool_entries (pool, player) where played_at is null;

alter table public.duel_pool_pairs drop constraint duel_pool_pairs_pkey;
alter table public.duel_pool_pairs
  add column first_entry uuid references public.duel_pool_entries on delete cascade,
  add column second_entry uuid references public.duel_pool_entries on delete cascade;
update public.duel_pool_pairs p
   set first_entry = (select e.id from public.duel_pool_entries e where e.pool = p.pool and e.player = p.first),
       second_entry = (select e.id from public.duel_pool_entries e where e.pool = p.pool and e.player = p.second);
alter table public.duel_pool_pairs alter column first_entry set not null, alter column second_entry set not null;
alter table public.duel_pool_pairs add primary key (first_entry, second_entry);
create index duel_pool_pairs_second_idx on public.duel_pool_pairs (second_entry);
-- La paire compte-t-elle aussi pour la partie déjà là (`first_entry`) ? Oui
-- seulement si c'est son seul duel ; l'arrivant, lui, compte toujours.
alter table public.duel_pool_pairs add column first_counts boolean not null default true;

-- La dernière partie jouée : c'est d'elle que se comptent l'inactivité qui
-- ferme la file et l'attente qui élargit son écart de cote.
alter table public.duel_pools add column active_at timestamptz not null default now();
update public.duel_pools p
   set active_at = coalesce((select max(e.played_at) from public.duel_pool_entries e where e.pool = p.id), p.created_at);
comment on column public.duel_pools.rating is
  'La cote de la file : la moyenne des cotes de ses parties gardées (duel_pool_kept), celle de l''ouvreur tant qu''aucune n''est jouée.';
drop index public.duel_pools_open_idx;
create index duel_pools_open_idx on public.duel_pools (lang, active_at) where closed_at is null;

-- -------------------------------------------------------------- réglages --

-- Le score de chacun dans une paire : ses points, une même clé jouée deux
-- fois ne payant qu'une fois. Plus de quart de plus pour un mot seul.
create or replace function public.duel_pool_pair_scores(p_mine jsonb, p_theirs jsonb) returns integer[]
language sql immutable as $$
  with mine as (
    select distinct on (w->>'categoryId', w->>'key') coalesce((w->>'points')::int, 0) as points
      from jsonb_array_elements(coalesce(p_mine, '[]'::jsonb)) w
  ), theirs as (
    select distinct on (w->>'categoryId', w->>'key') coalesce((w->>'points')::int, 0) as points
      from jsonb_array_elements(coalesce(p_theirs, '[]'::jsonb)) w
  )
  select array[coalesce((select sum(points) from mine), 0)::int, coalesce((select sum(points) from theirs), 0)::int]
$$;

drop function public.duel_pool_size();
-- Les parties qu'une file garde : sa cote, ses adversaires, et qui ne peut pas la rejouer encore.
create function public.duel_pool_kept_size() returns integer language sql immutable as $$ select 4 $$;
-- `duel_pool_hours` : vingt-quatre heures sans partie ferment une file.

-- Les parties gardées d'une file, la plus récente d'abord : jouées, pas abandonnées.
create function public.duel_pool_kept(p_pool uuid) returns setof public.duel_pool_entries
language sql stable security definer set search_path = public as $$
  select e.* from public.duel_pool_entries e
   where e.pool = p_pool and e.played_at is not null and not e.forfeited
   order by e.played_at desc, e.id
   limit public.duel_pool_kept_size()
$$;

-- La cote de la file suit ses parties gardées.
create function public.duel_pool_rerate(p_pool uuid) returns void
language sql security definer set search_path = public as $$
  update public.duel_pools p
     set rating = coalesce((select round(avg(coalesce(k.rating, p.rating)))::int from public.duel_pool_kept(p_pool) k), p.rating),
         active_at = now()
   where p.id = p_pool
$$;

-- ------------------------------------------------------------- règlement --

drop function public.duel_pool_settle(uuid, uuid);

-- Règle une partie qui arrive contre son adversaire, s'il en a un et que la
-- paire n'est pas déjà réglée.
create function public.duel_pool_settle(p_entry uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me public.duel_pool_entries;
  v_other public.duel_pool_entries;
  v_ids uuid[];
  v_n integer;
  v_scores integer[];
  v_result numeric;
  v_mine public.duel_ratings;
  v_theirs public.duel_ratings;
  v_my_before integer;
  v_their_before integer;
  v_deltas integer[];
  v_boost integer := public.duel_k_boost();
  v_counted boolean := false;
  v_net integer := 0;
  v_their_counts boolean;
begin
  select * into v_me from public.duel_pool_entries where id = p_entry;
  if not found or v_me.played_at is null then return; end if;
  v_ids := array(
    select o.id from public.duel_pool_entries o
     where o.id = v_me.opponent and o.played_at is not null and o.player <> v_me.player
       and not exists (
         select 1 from public.duel_pool_pairs p
          where (p.first_entry = o.id and p.second_entry = v_me.id) or (p.first_entry = v_me.id and p.second_entry = o.id)
       )
  );
  v_n := cardinality(v_ids);
  if v_n = 0 then return; end if;
  for v_other in select * from public.duel_pool_entries where id = any(v_ids) order by played_at, id loop
    v_mine := public.duel_rating_of(v_me.player);
    v_theirs := public.duel_rating_of(v_other.player);
    perform 1 from public.duel_ratings where player in (v_me.player, v_other.player) order by player for update;
    v_my_before := public.duel_effective_rating(v_mine.rating, v_mine.last_played_at);
    v_their_before := public.duel_effective_rating(v_theirs.rating, v_theirs.last_played_at);
    -- La partie déjà là n'a qu'un duel : si elle a le sien, celui-ci ne la touche pas.
    v_their_counts := not exists (
      select 1 from public.duel_pool_pairs p
       where p.second_entry = v_other.id or (p.first_entry = v_other.id and p.first_counts)
    );
    v_scores := public.duel_pool_pair_scores(v_other.words, v_me.words);
    v_result := case when v_scores[1] > v_scores[2] then 1 when v_scores[1] < v_scores[2] then 0 else 0.5 end;
    v_deltas := public.duel_pool_deltas(
      v_their_before, v_my_before,
      public.duel_k_factor(v_theirs.games) * v_boost, public.duel_k_factor(v_mine.games) * v_boost,
      v_result, v_n
    );
    -- L'autre ne joue pas de partie de plus : ni partie comptée, ni victoire,
    -- et son déclin reste où il était.
    if v_their_counts then
      update public.duel_ratings
         set rating = public.duel_settled_rating(v_their_before + v_deltas[1], games),
             peak = greatest(peak, v_their_before + v_deltas[1]), updated_at = now()
       where player = v_other.player;
    end if;
    update public.duel_ratings
       set rating = public.duel_settled_rating(v_my_before + v_deltas[2], games + case when v_counted then 0 else 1 end),
           games = games + case when v_counted then 0 else 1 end,
           peak = greatest(peak, v_my_before + v_deltas[2]), last_played_at = now(), updated_at = now()
     where player = v_me.player;
    v_counted := true;
    v_net := v_net + v_deltas[2];
    insert into public.duel_pool_pairs (pool, first, second, first_entry, second_entry, first_score, second_score, first_before, first_after, second_before, second_after, first_counts)
    values (
      v_me.pool, v_other.player, v_me.player, v_other.id, v_me.id, v_scores[1], v_scores[2],
      v_their_before, case when v_their_counts then (select rating from public.duel_ratings where player = v_other.player) else v_their_before end,
      v_my_before, (select rating from public.duel_ratings where player = v_me.player), v_their_counts
    );
  end loop;
  -- Une partie, une victoire au plus : celle qui fait monter.
  if v_net > 0 then
    update public.duel_ratings set wins = wins + 1 where player = v_me.player;
  end if;
end;
$$;

-- Les places prises et pas jouées à temps : une partie à 0 point, réglée
-- contre les parties gardées. Une file se ferme après vingt-quatre heures sans
-- partie, ou quand il ne lui reste ni partie gardée ni place en cours (son
-- ouvreur a abandonné).
create or replace function public.duel_pool_expire() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_late record;
begin
  for v_late in
    select e.id from public.duel_pool_entries e
     where e.played_at is null and e.joined_at < now() - make_interval(mins => public.duel_pool_play_minutes())
     for update skip locked
  loop
    update public.duel_pool_entries set played_at = now(), forfeited = true, score = 0, words = '[]'::jsonb where id = v_late.id;
    perform public.duel_pool_settle(v_late.id);
  end loop;
  update public.duel_pools p set closed_at = now()
   where p.closed_at is null
     and not exists (select 1 from public.duel_pool_entries e where e.pool = p.id and e.played_at is null)
     and (p.active_at < now() - make_interval(hours => public.duel_pool_hours())
          or not exists (select 1 from public.duel_pool_entries e where e.pool = p.id and e.played_at is not null and not e.forfeited));
end;
$$;

-- -------------------------------------------------------------- l'écran --

-- Le fantôme : l'adversaire de ma place en cours. D'un mot, seulement ses
-- points et son heure (ses lettres donneraient les réponses de la grille).
create or replace function public.duel_pool_json(p_pool uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'status', 'joined',
    'pool', p.id,
    'seed', p.seed,
    'lang', p.lang,
    'categories', to_jsonb(p.categories),
    'ghosts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player', o.player, 'name', pr.display_name, 'avatar', pr.avatar, 'score', o.score,
        'words', coalesce((select jsonb_agg(jsonb_build_object('points', w->'points', 'at', w->'at')) from jsonb_array_elements(o.words) w), '[]'::jsonb)
      ))
      from public.duel_pool_entries mine
      join public.duel_pool_entries o on o.id = mine.opponent
      join public.profiles pr on pr.id = o.player
      where mine.pool = p.id and mine.player = auth.uid() and mine.played_at is null
    ), '[]'::jsonb)
  )
  from public.duel_pools p where p.id = p_pool
$$;

-- Rejoindre une file de mon niveau, ou en ouvrir une. Une file où j'ai une
-- partie gardée m'est fermée : je la rejoue quand elle en est sortie.
create or replace function public.duel_pool_join(p_lang text, p_seed bigint, p_categories text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_me public.duel_ratings;
  v_rating integer;
  v_pool uuid;
begin
  if not public.is_named_account() then
    return jsonb_build_object('status', 'forbidden');
  end if;
  if public.duel_pools_closed() then
    return jsonb_build_object('status', 'closed');
  end if;
  if public.duel_cooldown_until(auth.uid()) > now() then
    return jsonb_build_object('status', 'cooldown', 'until', extract(epoch from public.duel_cooldown_until(auth.uid())));
  end if;
  perform public.duel_pool_expire();
  -- Une place déjà prise et pas jouée : la même file, plutôt qu'une deuxième.
  select e.pool into v_pool from public.duel_pool_entries e
   where e.player = auth.uid() and e.played_at is null
   order by e.joined_at desc limit 1;
  if v_pool is not null then
    return public.duel_pool_json(v_pool);
  end if;
  if exists (
    select 1 from public.duel_pool_entries e
     where e.player = auth.uid() and e.played_at > now() - interval '1 minute'
  ) then
    return jsonb_build_object('status', 'too_soon');
  end if;
  v_me := public.duel_rating_of(auth.uid());
  v_rating := public.duel_effective_rating(v_me.rating, v_me.last_played_at);
  select p.id into v_pool
    from public.duel_pools p
   where p.closed_at is null
     and p.lang = p_lang
     and abs(p.rating - v_rating) <= public.duel_pool_window(extract(epoch from now() - p.active_at))
     and not exists (select 1 from public.duel_pool_kept(p.id) k where k.player = auth.uid())
     and not exists (
       select 1 from public.duel_pool_entries e join public.blocks b
         on (b.blocker = auth.uid() and b.blocked = e.player) or (b.blocker = e.player and b.blocked = auth.uid())
        where e.pool = p.id
          and (e.played_at is null or e.id in (select k.id from public.duel_pool_kept(p.id) k))
     )
   order by p.active_at
   limit 1
   for update skip locked;
  if v_pool is null then
    if p_seed is null or coalesce(cardinality(p_categories), 0) = 0 then
      return jsonb_build_object('status', 'invalid');
    end if;
    insert into public.duel_pools (lang, seed, categories, rating, opened_by)
    values (p_lang, p_seed, p_categories, v_rating, auth.uid())
    returning id into v_pool;
  end if;
  -- Ce que j'ai lu de mes parties passées dans cette file ne m'attend plus.
  update public.duel_pool_entries set seen_at = now() where pool = v_pool and player = auth.uid();
  -- Mon adversaire : la partie gardée la plus récente d'un autre joueur.
  insert into public.duel_pool_entries (pool, player, rating, opponent)
  values (v_pool, auth.uid(), v_rating, (
    select k.id from public.duel_pool_kept(v_pool) k where k.player <> auth.uid() order by k.played_at desc, k.id limit 1
  ));
  return public.duel_pool_json(v_pool);
end;
$$;

-- Le bilan de ma dernière partie dans une file : chaque paire réglée, avec le
-- nom de l'autre, ses mots, nos scores et mon Elo avant et après.
create or replace function public.duel_pool_result(p_pool uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pool', e.pool,
    'score', e.score,
    'playedAt', extract(epoch from e.played_at),
    'pairs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player', o.id, 'name', o.display_name, 'avatar', o.avatar,
        'mine', case when p.first_entry = e.id then p.first_score else p.second_score end,
        'theirs', case when p.first_entry = e.id then p.second_score else p.first_score end,
        'before', case when p.first_entry = e.id then p.first_before else p.second_before end,
        'after', case when p.first_entry = e.id then p.first_after else p.second_after end,
        'at', extract(epoch from p.settled_at),
        -- Ses mots, lettres comprises : ma partie est jouée.
        'words', (select o_e.words from public.duel_pool_entries o_e where o_e.id = case when p.first_entry = e.id then p.second_entry else p.first_entry end)
      ) order by p.settled_at)
      from public.duel_pool_pairs p
      join public.profiles o on o.id = case when p.first_entry = e.id then p.second else p.first end
      where p.second_entry = e.id or (p.first_entry = e.id and p.first_counts)
    ), '[]'::jsonb),
    'unseen', exists (
      select 1 from public.duel_pool_pairs p
       where (p.second_entry = e.id or (p.first_entry = e.id and p.first_counts)) and p.settled_at > coalesce(e.seen_at, '-infinity'::timestamptz)
    )
  ) || public.duel_rating_json(auth.uid())
  from (
    select * from public.duel_pool_entries
     where pool = p_pool and player = auth.uid() and played_at is not null
     order by played_at desc limit 1
  ) e
$$;

create or replace function public.duel_pool_submit(p_pool uuid, p_score integer, p_words jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_entry uuid;
begin
  if not public.is_named_account() then
    return jsonb_build_object('status', 'forbidden');
  end if;
  update public.duel_pool_entries
     set played_at = now(), score = greatest(0, coalesce(p_score, 0)), words = coalesce(p_words, '[]'::jsonb), seen_at = now()
   where pool = p_pool and player = auth.uid() and played_at is null
  returning id into v_entry;
  if v_entry is null then
    return jsonb_build_object('status', 'unknown');
  end if;
  perform public.duel_pool_settle(v_entry);
  perform public.duel_pool_rerate(p_pool);
  update public.duel_pool_entries set seen_at = now() where id = v_entry;
  return jsonb_build_object('status', 'settled') || public.duel_pool_result(p_pool);
end;
$$;

-- Mes files de la semaine dont ma dernière partie a un règlement à lire.
create or replace function public.duel_pool_results() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_named_account() then
    return '[]'::jsonb;
  end if;
  perform public.duel_pool_expire();
  return coalesce((
    select jsonb_agg(public.duel_pool_result(e.pool) order by e.joined_at desc)
      from (
        select distinct on (pool) * from public.duel_pool_entries
         where player = auth.uid() and played_at is not null
         order by pool, played_at desc
      ) e
     where not e.forfeited
       and e.joined_at > now() - interval '7 days'
       and exists (
         select 1 from public.duel_pool_pairs p
          where (p.second_entry = e.id or (p.first_entry = e.id and p.first_counts)) and p.settled_at > coalesce(e.seen_at, '-infinity'::timestamptz)
       )
  ), '[]'::jsonb);
end;
$$;

-- ----------------------------------------------------- l'historique classé --

-- Mes parties classées, la plus récente d'abord : les tables en direct que
-- l'Elo a réglées (ma place, mes adversaires), chaque duel en différé (nos
-- scores, ses mots, lettres comprises) et mes grilles qui attendent encore un
-- adversaire. L'Elo avant et après, que l'écran ne montre qu'en rang.
create function public.duel_ranked_history(p_limit integer default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
begin
  if not public.is_named_account() then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(h.game order by h.at desc)
      from (
        select * from (
          select coalesce(t.started_at, t.created_at) as at, jsonb_build_object(
            'kind', 'live',
            'id', t.id,
            'at', extract(epoch from coalesce(t.started_at, t.created_at)),
            'place', c.place,
            'players', (select count(*) from public.duel_rating_changes n where n.table_id = t.id),
            'before', c.before,
            'after', c.after,
            'opponents', coalesce((
              select jsonb_agg(jsonb_build_object('player', o.player, 'name', pr.display_name, 'avatar', pr.avatar, 'place', o.place) order by o.place)
                from public.duel_rating_changes o join public.profiles pr on pr.id = o.player
               where o.table_id = t.id and o.player <> auth.uid()
            ), '[]'::jsonb)
          ) as game
            from public.duel_rating_changes c join public.duel_tables t on t.id = c.table_id
           where c.player = auth.uid()
           order by t.created_at desc
           limit v_limit
        ) live
        union all
        select * from (
          select p.settled_at as at, jsonb_build_object(
            'kind', 'pool',
            'id', p.first_entry || ':' || p.second_entry,
            'at', extract(epoch from p.settled_at),
            'player', o.id,
            'name', o.display_name,
            'avatar', o.avatar,
            'mine', case when p.first = auth.uid() then p.first_score else p.second_score end,
            'theirs', case when p.first = auth.uid() then p.second_score else p.first_score end,
            'before', case when p.first = auth.uid() then p.first_before else p.second_before end,
            'after', case when p.first = auth.uid() then p.first_after else p.second_after end,
            'words', (select e.words from public.duel_pool_entries e where e.id = case when p.first = auth.uid() then p.second_entry else p.first_entry end)
          ) as game
            from public.duel_pool_pairs p
            join public.profiles o on o.id = case when p.first = auth.uid() then p.second else p.first end
           where p.second = auth.uid() or (p.first = auth.uid() and p.first_counts)
           order by p.settled_at desc
           limit v_limit
        ) pools
        union all
        select * from (
          select e.played_at as at, jsonb_build_object(
            'kind', 'waiting',
            'id', e.id,
            'at', extract(epoch from e.played_at),
            'score', e.score
          ) as game
            from public.duel_pool_entries e
           where e.player = auth.uid() and e.played_at is not null and not e.forfeited
             and not exists (select 1 from public.duel_pool_pairs p where p.second_entry = e.id or (p.first_entry = e.id and p.first_counts))
           order by e.played_at desc
           limit v_limit
        ) waiting
        order by at desc
        limit v_limit
      ) h
  ), '[]'::jsonb);
end;
$$;

revoke execute on function
  public.duel_pool_kept_size(), public.duel_pool_kept(uuid), public.duel_pool_rerate(uuid),
  public.duel_pool_settle(uuid), public.duel_ranked_history(integer)
from public, anon, authenticated;
grant execute on function public.duel_ranked_history(integer) to authenticated;
