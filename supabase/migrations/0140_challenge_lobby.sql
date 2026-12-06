-- Le salon d'un défi : qui est en train de jouer. Une place note l'heure où
-- son joueur lance sa partie (`challenge_begin`), et `challenge_detail` dit
-- `playing` tant que cette partie n'est pas rendue et a moins de deux minutes
-- — une partie quittée sans être envoyée ne reste pas « en partie » pour
-- toujours. Le serveur fait le calcul : l'horloge d'un téléphone ment.

alter table public.challenge_players add column started_at timestamptz;

create or replace function public.challenge_begin(p_challenge uuid) returns void
language sql security definer set search_path = public as $$
  update public.challenge_players
     set started_at = now()
   where challenge_id = p_challenge
     and player_id = auth.uid()
     and played_at is null
     and not public.challenge_finished(p_challenge);
$$;

revoke execute on function public.challenge_begin(uuid) from public, anon;
grant execute on function public.challenge_begin(uuid) to authenticated;

-- Identique à 0133, `playing` (par joueur) en plus.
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
                 'playing', cp.played_at is null and cp.started_at > now() - interval '2 minutes',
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
