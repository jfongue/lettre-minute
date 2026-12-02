-- Les files classées en différé : ce qui remplace le bot de la file classée
-- quand personne n'est venu (docs/defi-asynchrone-classe.md).
--
-- Une file est une graine que des joueurs de niveau proche jouent tour à
-- tour, chacun contre les parties déjà jouées des autres. Chaque partie qui
-- arrive se règle contre chaque partie déjà arrivée qui ne l'a pas encore
-- été contre elle, par paires et une fois pour toutes, et bouge l'Elo du duel
-- classé (`duel_ratings`). Le serveur ne juge aucun mot : il compare les mots
-- que chaque client a envoyés, comme `settleChallenge` les compare.
-- `src/domain/pool.ts` est le double exact de `duel_pool_pair_scores` et de
-- `duel_pool_deltas` : `pool.test.ts` et `supabase/tests/52_ranked_pools.sql`
-- tiennent les mêmes cas.

create table public.duel_pools (
  id uuid primary key default gen_random_uuid(),
  lang text not null check (lang ~ '^[a-z]{2}$'),
  seed bigint not null,
  categories text[] not null check (cardinality(categories) between 1 and 100),
  -- La cote de l'ouvreur à l'ouverture : la référence fixe de l'appariement.
  rating integer not null,
  opened_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create index duel_pools_open_idx on public.duel_pools (lang, created_at) where closed_at is null;

create table public.duel_pool_entries (
  pool uuid not null references public.duel_pools on delete cascade,
  player uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default now(),
  played_at timestamptz,
  -- Une place prise et pas jouée à temps se règle comme une partie à 0 point.
  forfeited boolean not null default false,
  score integer check (score is null or score between 0 and 100000),
  words jsonb not null default '[]'::jsonb check (jsonb_typeof(words) = 'array' and jsonb_array_length(words) <= 200),
  -- Le dernier règlement de cette partie que le joueur a lu.
  seen_at timestamptz,
  primary key (pool, player)
);

create index duel_pool_entries_player_idx on public.duel_pool_entries (player, joined_at desc);

create table public.duel_pool_pairs (
  pool uuid not null references public.duel_pools on delete cascade,
  -- `first` arrivé avant `second` : c'est l'arrivée de `second` qui règle la paire.
  first uuid not null references public.profiles on delete cascade,
  second uuid not null references public.profiles on delete cascade,
  first_score integer not null,
  second_score integer not null,
  first_before integer not null,
  first_after integer not null,
  second_before integer not null,
  second_after integer not null,
  settled_at timestamptz not null default now(),
  primary key (pool, first, second),
  check (first <> second)
);

alter table public.duel_pools enable row level security;
alter table public.duel_pool_entries enable row level security;
alter table public.duel_pool_pairs enable row level security;
-- Aucune politique : tout passe par les fonctions ci-dessous.

-- Une file reçoit dix joueurs, vit vingt-quatre heures ; une place se joue en
-- cinq minutes.
create function public.duel_pool_size() returns integer language sql immutable as $$ select 10 $$;
create function public.duel_pool_hours() returns integer language sql immutable as $$ select 24 $$;
create function public.duel_pool_play_minutes() returns integer language sql immutable as $$ select 5 $$;

-- L'écart de cote qu'une file accepte : 150, plus 50 par heure qu'elle attend.
create function public.duel_pool_window(p_seconds numeric) returns integer
language sql immutable as $$
  select 150 + 50 * floor(greatest(coalesce(p_seconds, 0), 0) / 3600)::int
$$;

-- Le score réglé de chacun dans une paire : un mot que l'autre n'a pas trouvé
-- (même catégorie, même clé) vaut ×1,25, arrondi mot par mot. Une même clé
-- jouée deux fois ne paie qu'une fois, comme dans la partie.
create function public.duel_pool_pair_scores(p_mine jsonb, p_theirs jsonb) returns integer[]
language sql immutable as $$
  with mine as (
    select distinct on (w->>'categoryId', w->>'key') w->>'categoryId' as cat, w->>'key' as key, coalesce((w->>'points')::int, 0) as points
      from jsonb_array_elements(coalesce(p_mine, '[]'::jsonb)) w
  ), theirs as (
    select distinct on (w->>'categoryId', w->>'key') w->>'categoryId' as cat, w->>'key' as key, coalesce((w->>'points')::int, 0) as points
      from jsonb_array_elements(coalesce(p_theirs, '[]'::jsonb)) w
  )
  select array[
    coalesce((select sum(case when exists (select 1 from theirs t where t.cat = m.cat and t.key = m.key) then m.points else round(m.points * 1.25) end) from mine m), 0)::int,
    coalesce((select sum(case when exists (select 1 from mine m where m.cat = t.cat and m.key = t.key) then t.points else round(t.points * 1.25) end) from theirs t), 0)::int
  ]
$$;

-- Ce qu'une paire fait bouger : `K × (résultat − attendu) / n` pour chacun,
-- `n` étant le nombre d'adversaires que la partie qui arrive rencontre.
-- `p_result` : 1 si le premier gagne, 0,5 à égalité, 0 s'il perd.
create function public.duel_pool_deltas(p_first integer, p_second integer, p_first_k integer, p_second_k integer, p_result numeric, p_n integer)
returns integer[]
language sql immutable as $$
  select array[
    round(p_first_k * (p_result - 1 / (1 + power(10::numeric, (p_second - p_first) / 400.0))) / greatest(p_n, 1))::int,
    round(p_second_k * ((1 - p_result) - 1 / (1 + power(10::numeric, (p_first - p_second) / 400.0))) / greatest(p_n, 1))::int
  ]
$$;

-- Le serveur ne connaît ni Premium ni le défaut du code : il ne refuse que la
-- fonctionnalité fermée à tous les publics, et l'écran garde le reste.
create function public.duel_pools_closed() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.feature_flags
     where feature = 'rankedPools' and everyone = 'off' and moderator = 'off' and premium = 'off' and super_moderator = 'off'
  )
$$;

-- Règle la partie de `p_player` contre chaque partie arrivée de la file qui ne
-- l'a pas encore été contre elle.
create function public.duel_pool_settle(p_pool uuid, p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me public.duel_pool_entries;
  v_other public.duel_pool_entries;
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
begin
  select * into v_me from public.duel_pool_entries where pool = p_pool and player = p_player;
  if not found or v_me.played_at is null then return; end if;
  select count(*) into v_n
    from public.duel_pool_entries e
   where e.pool = p_pool and e.player <> p_player and e.played_at is not null
     and not exists (
       select 1 from public.duel_pool_pairs p
        where p.pool = p_pool and ((p.first = e.player and p.second = p_player) or (p.first = p_player and p.second = e.player))
     );
  if v_n = 0 then return; end if;
  for v_other in
    select e.* from public.duel_pool_entries e
     where e.pool = p_pool and e.player <> p_player and e.played_at is not null
       and not exists (
         select 1 from public.duel_pool_pairs p
          where p.pool = p_pool and ((p.first = e.player and p.second = p_player) or (p.first = p_player and p.second = e.player))
       )
     order by e.played_at, e.player
  loop
    v_mine := public.duel_rating_of(p_player);
    v_theirs := public.duel_rating_of(v_other.player);
    perform 1 from public.duel_ratings where player in (p_player, v_other.player) order by player for update;
    v_my_before := public.duel_effective_rating(v_mine.rating, v_mine.last_played_at);
    v_their_before := public.duel_effective_rating(v_theirs.rating, v_theirs.last_played_at);
    v_scores := public.duel_pool_pair_scores(v_other.words, v_me.words);
    v_result := case when v_scores[1] > v_scores[2] then 1 when v_scores[1] < v_scores[2] then 0 else 0.5 end;
    v_deltas := public.duel_pool_deltas(
      v_their_before, v_my_before,
      public.duel_k_factor(v_theirs.games) * v_boost, public.duel_k_factor(v_mine.games) * v_boost,
      v_result, v_n
    );
    -- L'autre ne joue pas de partie de plus : ni partie comptée, ni victoire,
    -- et son déclin reste où il était.
    update public.duel_ratings
       set rating = public.duel_settled_rating(v_their_before + v_deltas[1], games),
           peak = greatest(peak, v_their_before + v_deltas[1]), updated_at = now()
     where player = v_other.player;
    update public.duel_ratings
       set rating = public.duel_settled_rating(v_my_before + v_deltas[2], games + case when v_counted then 0 else 1 end),
           games = games + case when v_counted then 0 else 1 end,
           peak = greatest(peak, v_my_before + v_deltas[2]), last_played_at = now(), updated_at = now()
     where player = p_player;
    v_counted := true;
    v_net := v_net + v_deltas[2];
    insert into public.duel_pool_pairs (pool, first, second, first_score, second_score, first_before, first_after, second_before, second_after)
    values (
      p_pool, v_other.player, p_player, v_scores[1], v_scores[2],
      v_their_before, (select rating from public.duel_ratings where player = v_other.player),
      v_my_before, (select rating from public.duel_ratings where player = p_player)
    );
  end loop;
  -- Une partie, une victoire au plus : celle qui fait monter.
  if v_net > 0 then
    update public.duel_ratings set wins = wins + 1 where player = p_player;
  end if;
end;
$$;

-- Les places prises et pas jouées à temps : une partie à 0 point, réglée
-- contre ceux déjà là. Une file dont l'ouvreur n'a jamais joué se ferme.
create function public.duel_pool_expire() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_late record;
begin
  for v_late in
    select e.pool, e.player from public.duel_pool_entries e
     where e.played_at is null and e.joined_at < now() - make_interval(mins => public.duel_pool_play_minutes())
     for update skip locked
  loop
    update public.duel_pool_entries set played_at = now(), forfeited = true, score = 0, words = '[]'::jsonb
     where pool = v_late.pool and player = v_late.player;
    perform public.duel_pool_settle(v_late.pool, v_late.player);
  end loop;
  update public.duel_pools p set closed_at = now()
   where p.closed_at is null
     and (p.created_at < now() - make_interval(hours => public.duel_pool_hours())
          or (select count(*) from public.duel_pool_entries e where e.pool = p.id) >= public.duel_pool_size()
          or exists (select 1 from public.duel_pool_entries e where e.pool = p.id and e.player = p.opened_by and e.forfeited));
end;
$$;

-- Ce qu'un joueur voit d'une file : sa graine, ses catégories et les parties
-- déjà arrivées des autres (les fantômes). D'un mot, seulement ses points et
-- son heure, ce que la course montre : ses lettres donneraient les réponses
-- de la grille à qui ne l'a pas encore jouée.
create function public.duel_pool_json(p_pool uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'status', 'joined',
    'pool', p.id,
    'seed', p.seed,
    'lang', p.lang,
    'categories', to_jsonb(p.categories),
    'ghosts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player', e.player, 'name', pr.display_name, 'avatar', pr.avatar, 'score', e.score,
        'words', coalesce((select jsonb_agg(jsonb_build_object('points', w->'points', 'at', w->'at')) from jsonb_array_elements(e.words) w), '[]'::jsonb)
      ) order by e.played_at)
      from public.duel_pool_entries e join public.profiles pr on pr.id = e.player
      where e.pool = p.id and e.player <> auth.uid() and e.played_at is not null and not e.forfeited
    ), '[]'::jsonb)
  )
  from public.duel_pools p where p.id = p_pool
$$;

-- Rejoindre une file de mon niveau, ou en ouvrir une. `p_seed` et
-- `p_categories` ne servent qu'à une file neuve, comme pour un défi.
create function public.duel_pool_join(p_lang text, p_seed bigint, p_categories text[]) returns jsonb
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
     and p.created_at > now() - make_interval(hours => public.duel_pool_hours())
     and abs(p.rating - v_rating) <= public.duel_pool_window(extract(epoch from now() - p.created_at))
     and not exists (select 1 from public.duel_pool_entries e where e.pool = p.id and e.player = auth.uid())
     and (select count(*) from public.duel_pool_entries e where e.pool = p.id) < public.duel_pool_size()
     and not exists (
       select 1 from public.duel_pool_entries e join public.blocks b
         on (b.blocker = auth.uid() and b.blocked = e.player) or (b.blocker = e.player and b.blocked = auth.uid())
        where e.pool = p.id
     )
   order by p.created_at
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
  insert into public.duel_pool_entries (pool, player) values (v_pool, auth.uid());
  return public.duel_pool_json(v_pool);
end;
$$;

-- Le bilan de ma partie dans une file : chaque paire réglée, avec le nom de
-- l'autre, nos scores réglés et mon Elo avant et après (que l'écran traduit
-- en rang, jamais en chiffre).
create function public.duel_pool_result(p_pool uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'pool', e.pool,
    'score', e.score,
    'playedAt', extract(epoch from e.played_at),
    'pairs', coalesce((
      select jsonb_agg(jsonb_build_object(
        'player', o.id, 'name', o.display_name, 'avatar', o.avatar,
        'mine', case when p.first = auth.uid() then p.first_score else p.second_score end,
        'theirs', case when p.first = auth.uid() then p.second_score else p.first_score end,
        'before', case when p.first = auth.uid() then p.first_before else p.second_before end,
        'after', case when p.first = auth.uid() then p.first_after else p.second_after end,
        'at', extract(epoch from p.settled_at)
      ) order by p.settled_at)
      from public.duel_pool_pairs p
      join public.profiles o on o.id = case when p.first = auth.uid() then p.second else p.first end
      where p.pool = e.pool and auth.uid() in (p.first, p.second)
    ), '[]'::jsonb),
    'unseen', exists (
      select 1 from public.duel_pool_pairs p
       where p.pool = e.pool and auth.uid() in (p.first, p.second) and p.settled_at > coalesce(e.seen_at, '-infinity'::timestamptz)
    )
  ) || public.duel_rating_json(auth.uid())
  from public.duel_pool_entries e
  where e.pool = p_pool and e.player = auth.uid()
$$;

create function public.duel_pool_submit(p_pool uuid, p_score integer, p_words jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_named_account() then
    return jsonb_build_object('status', 'forbidden');
  end if;
  update public.duel_pool_entries
     set played_at = now(), score = greatest(0, coalesce(p_score, 0)), words = coalesce(p_words, '[]'::jsonb), seen_at = now()
   where pool = p_pool and player = auth.uid() and played_at is null;
  if not found then
    return jsonb_build_object('status', 'unknown');
  end if;
  perform public.duel_pool_settle(p_pool, auth.uid());
  update public.duel_pool_entries set seen_at = now() where pool = p_pool and player = auth.uid();
  return jsonb_build_object('status', 'settled') || public.duel_pool_result(p_pool);
end;
$$;

-- Mes files de la semaine dont un règlement attend d'être lu : le premier
-- arrivé y retrouve le bilan de ceux qui ont joué après lui.
create function public.duel_pool_results() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_named_account() then
    return '[]'::jsonb;
  end if;
  perform public.duel_pool_expire();
  return coalesce((
    select jsonb_agg(public.duel_pool_result(e.pool) order by e.joined_at desc)
      from public.duel_pool_entries e
     where e.player = auth.uid() and e.played_at is not null and not e.forfeited
       and e.joined_at > now() - interval '7 days'
       and exists (
         select 1 from public.duel_pool_pairs p
          where p.pool = e.pool and auth.uid() in (p.first, p.second) and p.settled_at > coalesce(e.seen_at, '-infinity'::timestamptz)
       )
  ), '[]'::jsonb);
end;
$$;

create function public.duel_pool_seen(p_pool uuid) returns void
language sql security definer set search_path = public as $$
  update public.duel_pool_entries set seen_at = now() where pool = p_pool and player = auth.uid()
$$;

revoke execute on function
  public.duel_pool_size(), public.duel_pool_hours(), public.duel_pool_play_minutes(),
  public.duel_pool_window(numeric), public.duel_pool_pair_scores(jsonb, jsonb),
  public.duel_pool_deltas(integer, integer, integer, integer, numeric, integer),
  public.duel_pools_closed(), public.duel_pool_settle(uuid, uuid), public.duel_pool_expire(),
  public.duel_pool_json(uuid), public.duel_pool_result(uuid),
  public.duel_pool_join(text, bigint, text[]), public.duel_pool_submit(uuid, integer, jsonb),
  public.duel_pool_results(), public.duel_pool_seen(uuid)
from public, anon, authenticated;

grant execute on function
  public.duel_pool_join(text, bigint, text[]), public.duel_pool_submit(uuid, integer, jsonb),
  public.duel_pool_results(), public.duel_pool_seen(uuid)
to authenticated;
