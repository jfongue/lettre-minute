-- A delayed ranked game, told as it happens (0130, 0148):
-- - whoever waited on their grid gets a push once someone has played it and
--   the duel is settled (`pool`), saying won, drawn or lost, never the rating;
-- - the ranked history says when a waiting grid is being played right now
--   (`playing`): someone took the seat against it less than five minutes ago.
-- - the home screen asks `duel_pool_watched` for the same thing, in one cheap
--   read: the score of my grid someone is playing now, or null.
-- The Edge function `push` must be redeployed with this migration.

alter table public.push_outbox add column pool_entry uuid references public.duel_pool_entries on delete cascade;

-- A push points at one thing: a challenge, a duel table, or now a pool entry.
alter table public.push_outbox drop constraint push_outbox_target_check;
alter table public.push_outbox add constraint push_outbox_target_check
  check (num_nonnulls(challenge_id, table_id, pool_entry) = 1);

alter table public.push_outbox drop constraint push_outbox_kind_check;
alter table public.push_outbox add constraint push_outbox_kind_check
  check (kind in ('invite', 'recap', 'duel', 'duel_cancel', 'match', 'joined', 'passed', 'pool'));

create or replace function public.duel_pool_settle(p_entry uuid) returns void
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
    -- Its player had been waiting: the result reaches the phone (0152).
    if v_their_counts then
      insert into public.push_outbox (player_id, kind, actor, pool_entry)
      values (v_other.player, 'pool', v_me.player, v_other.id);
    end if;
  end loop;
  -- Une partie, une victoire au plus : celle qui fait monter.
  if v_net > 0 then
    update public.duel_ratings set wins = wins + 1 where player = v_me.player;
  end if;
end;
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

-- Identique à 0133, plus `pool` : `owner_name` nomme qui a joué la grille et
-- `score` dit l'issue pour celui qui attendait.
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
returning o.id, o.kind, o.challenge_id, o.table_id, o.player_id, o.actor, o.pool_entry
)
select c.id, c.kind, c.challenge_id, c.table_id, t.token, coalesce(t.lang, 'fr'),
case when c.kind = 'match' then coalesce((
  select p.display_name from public.duel_seats s join public.profiles p on p.id = s.player
   where s.table_id = c.table_id and s.player <> c.player_id limit 1
), '')
when c.kind in ('joined', 'passed', 'pool') then coalesce((
  select p.display_name from public.profiles p
   where p.id = c.actor and not exists (select 1 from auth.users u where u.id = c.actor and u.is_anonymous)
), '')
else coalesce(host.display_name, owner.display_name, '') end,
case when c.table_id is null
then (select count(*) from public.challenge_players a where a.challenge_id = c.challenge_id)::integer
else public.duel_active_seats(c.table_id)
end,
case when c.kind = 'pool' then (
  -- The waiting player's result: 1 won, 0 drawn, -1 lost. The rating itself is never told.
  select sign(p.first_score - p.second_score)::integer from public.duel_pool_pairs p
   where p.first_entry = c.pool_entry and p.first_counts order by p.settled_at desc limit 1
) else (select a.score from public.challenge_players a where a.challenge_id = c.challenge_id and a.player_id = c.actor) end
from claimed c
left join public.challenges ch on ch.id = c.challenge_id
left join public.profiles owner on owner.id = ch.owner
left join public.duel_tables dt on dt.id = c.table_id
left join public.profiles host on host.id = dt.host
left join public.push_tokens t on t.player_id = c.player_id;
end;
$$;

revoke execute on function public.claim_push_batch(integer) from public, anon, authenticated;
grant execute on function public.claim_push_batch(integer) to service_role;

create function public.duel_pool_watched() returns integer
language sql stable security definer set search_path = public as $$
  select e.score from public.duel_pool_entries e
   where e.player = auth.uid() and e.played_at is not null and not e.forfeited
     and exists (
       select 1 from public.duel_pool_entries x
        where x.opponent = e.id and x.played_at is null and not x.forfeited
          and x.joined_at > now() - interval '5 minutes'
     )
   order by e.played_at desc
   limit 1
$$;

revoke execute on function public.duel_pool_watched() from public, anon;
grant execute on function public.duel_pool_watched() to authenticated;
