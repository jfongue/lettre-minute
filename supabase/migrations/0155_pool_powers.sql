-- Une partie de file classée en différé se joue avec les pouvoirs portés,
-- sauf Permutation, qui changerait la liste des couples que tous tirent de la
-- même graine (décision du 11 décembre 2026). Chacun voit ceux de son
-- adversaire : pendant la course (le fantôme), au bilan et dans l'historique
-- classé. La place les garde comme `runs.powers` (0025) garde ceux d'une
-- partie seule : des identifiants que le serveur ne juge pas.
--
-- `duel_pool_submit` gagne `p_powers` ; l'ancienne signature reste pour les
-- versions livrées, qui jouent sans pouvoir.

alter table public.duel_pool_entries add column powers text[] not null default '{}';
alter table public.duel_pool_entries add constraint duel_pool_entries_powers_count check (cardinality(powers) <= 8);

-- Ce que le client envoie, sans doublon ni Permutation, et borné.
create function public.duel_pool_powers(p_powers text[]) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(power order by first), '{}')
    from (
      select power, min(n) as first
        from unnest(coalesce(p_powers, '{}')) with ordinality as u(power, n)
       where power ~ '^[a-z][a-z-]{0,23}$' and power <> 'permutation'
       group by power
       order by first
       limit 8
    ) kept
$$;

-- Le fantôme montre les pouvoirs de mon adversaire dès la course.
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
        'player', o.player, 'name', pr.display_name, 'avatar', pr.avatar, 'score', o.score, 'powers', to_jsonb(o.powers),
        'words', coalesce((select jsonb_agg(jsonb_build_object('points', w->'points', 'at', w->'at')) from jsonb_array_elements(o.words) w), '[]'::jsonb)
      ))
      from public.duel_pool_entries mine
      join public.duel_pool_entries o on o.id = mine.opponent
      join public.profiles pr on pr.id = o.player
      where mine.pool = p.id and mine.player = auth.uid() and mine.played_at is null
    ), '[]'::jsonb),
    'fresh', not exists (
      select 1 from public.duel_pool_entries e
       where e.pool = p.id and e.player = auth.uid() and e.played_at is not null
    )
  )
  from public.duel_pools p where p.id = p_pool
$$;

create function public.duel_pool_submit(p_pool uuid, p_score integer, p_words jsonb, p_powers text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_entry uuid;
begin
  if not public.is_named_account() then
    return jsonb_build_object('status', 'forbidden');
  end if;
  update public.duel_pool_entries
     set played_at = now(), score = greatest(0, coalesce(p_score, 0)), words = coalesce(p_words, '[]'::jsonb),
         powers = public.duel_pool_powers(p_powers), seen_at = now()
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

-- Les versions livrées n'envoient pas de pouvoirs : elles n'en jouent pas.
create or replace function public.duel_pool_submit(p_pool uuid, p_score integer, p_words jsonb) returns jsonb
language sql security definer set search_path = public as $$
  select public.duel_pool_submit(p_pool, p_score, p_words, '{}'::text[])
$$;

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
        -- Ses mots, lettres comprises : ma partie est jouée. Et ses pouvoirs.
        'words', (select o_e.words from public.duel_pool_entries o_e where o_e.id = case when p.first_entry = e.id then p.second_entry else p.first_entry end),
        'powers', (select to_jsonb(o_e.powers) from public.duel_pool_entries o_e where o_e.id = case when p.first_entry = e.id then p.second_entry else p.first_entry end)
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

create or replace function public.duel_ranked_history(p_limit integer default 30) returns jsonb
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
            'words', (select e.words from public.duel_pool_entries e where e.id = case when p.first = auth.uid() then p.second_entry else p.first_entry end),
            'powers', (select to_jsonb(e.powers) from public.duel_pool_entries e where e.id = case when p.first = auth.uid() then p.second_entry else p.first_entry end)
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
            'score', e.score,
            -- Someone took the seat against it and is on the clock now.
            'playing', exists (
              select 1 from public.duel_pool_entries x
               where x.opponent = e.id and x.played_at is null and not x.forfeited
                 and x.joined_at > now() - interval '5 minutes'
            )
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

revoke execute on function public.duel_pool_powers(text[]), public.duel_pool_submit(uuid, integer, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.duel_pool_submit(uuid, integer, jsonb, text[]) to authenticated;
