-- Le classement d'un défi ouvert, lisible par son code sous le rôle `anon` :
-- la page d'un lien (invite.html?d=…) le montre avant même qu'on ait le jeu.
--
-- Les points sont réglés comme le client les règle (`settleChallenge`,
-- src/domain/challenge.ts) : un mot que personne d'autre n'a trouvé rapporte
-- un quart de plus, dès qu'il y a deux parties ; à égalité, le meilleur score
-- brut, puis le premier à avoir joué. Aucun mot ne sort d'ici : qui n'a pas
-- encore joué ne doit rien apprendre des réponses. Dix lignes au plus, et le
-- nombre de parties jouées.

create function public.challenge_board(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  with challenge as (
    select id from public.challenges where code = upper(btrim(coalesce(p_code, '')))
  ),
  runs as (
    select cp.player_id, cp.played_at, cp.score as raw, coalesce(cp.words, '[]'::jsonb) as words
      from public.challenge_players cp
      join challenge c on c.id = cp.challenge_id
     where cp.played_at is not null
  ),
  found as (
    select r.player_id, w ->> 'categoryId' as category, w ->> 'key' as key,
           coalesce((w ->> 'points')::integer, 0) as points
      from runs r, jsonb_array_elements(r.words) w
  ),
  finders as (
    select category, key, count(distinct player_id) as players from found group by category, key
  ),
  settled as (
    select f.player_id,
           sum(case when n.players > 1 or (select count(*) from runs) < 2 then f.points
                    else round(f.points * 1.25) end)::integer as score
      from found f
      join finders n using (category, key)
     group by f.player_id
  ),
  ranked as (
    select r.player_id, coalesce(s.score, 0) as score, r.raw,
           row_number() over (order by coalesce(s.score, 0) desc, r.raw desc, r.played_at) as rank
      from runs r
      left join settled s using (player_id)
  )
  select case when not exists (select 1 from challenge) then null else jsonb_build_object(
    'played', (select count(*) from runs),
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
               'rank', k.rank,
               'name', case when u.is_anonymous then null else p.display_name end,
               'score', k.score
             ) order by k.rank)
        from ranked k
        join public.profiles p on p.id = k.player_id
        left join auth.users u on u.id = k.player_id
       where k.rank <= 10
    ), '[]'::jsonb)
  ) end;
$$;

revoke execute on function public.challenge_board(text) from public;
grant execute on function public.challenge_board(text) to anon, authenticated;
