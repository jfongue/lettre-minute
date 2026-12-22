-- Les lectures de la planche debug (0025, 0026) ne sont plus appelées par aucun
-- écran, et chacune relit toutes les parties : elles restent en base pour qui
-- ouvre un SQL, plus pour chaque compte.
revoke execute on function public.debug_activity(text), public.debug_powers(), public.debug_pairs(text)
  from public, anon, authenticated;
