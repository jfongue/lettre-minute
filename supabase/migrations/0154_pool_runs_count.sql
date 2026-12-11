-- Une partie classée en différé suit les règles d'une partie seule : 60 s,
-- sans pouvoir, sur une graine du catalogue partagé. Elle compte donc aussi
-- aux classements solo, que le client lui fait rejoindre par `runs` comme
-- toute partie seule (`pushRun`) : rien ne change aux classements eux-mêmes,
-- ni au cache qui les tient (0153).
--
-- Sauf une grille déjà jouée : le bilan d'une file montre les mots de
-- l'adversaire, lettres comprises, et un joueur la rejoue quatre parties plus
-- tard. Sa place dit donc si c'est sa première partie sur cette file
-- (`fresh`), et seule celle-là rejoint les classements et le record.
-- Une place abandonnée compte comme jouée : sa grille a pu être vue.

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
    ), '[]'::jsonb),
    'fresh', not exists (
      select 1 from public.duel_pool_entries e
       where e.pool = p.id and e.player = auth.uid() and e.played_at is not null
    )
  )
  from public.duel_pools p where p.id = p_pool
$$;
