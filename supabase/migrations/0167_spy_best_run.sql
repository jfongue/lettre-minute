-- « Espionner une partie » (fonctionnalité `spyRun`) : depuis un classement de
-- meilleure partie, n'importe qui lit la partie qui y place un joueur, avec ses
-- mots, contre une pub récompensée que le client seul fait regarder.
--
-- Depuis 0057 les parties d'un compte ne se lisent plus d'un autre ; `spy_runs`
-- (0079) ouvre tout l'historique, au super modérateur seul. Celle-ci n'ouvre
-- qu'une partie par période, celle que le classement montre déjà par son
-- score : la meilleure du jour, de la semaine ou de toujours, la plus ancienne
-- à score égal. Ouverte au rôle `anon` comme les classements, qu'un invité du
-- portail lit sans compte.
--
-- `p_player` est un nom, le seul que porte une ligne de classement ;
-- « Anonyme », partagé par tous ceux qui ne se sont pas nommés, ne désigne
-- personne. Null pour un nom introuvable, une période inconnue ou sans partie.
create function public.spy_best_run(p_player text, p_period text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_profile public.profiles;
  v_run jsonb;
begin
  if coalesce(p_period not in ('day', 'week', 'all'), true) then
    return null;
  end if;

  select p.* into v_profile
    from public.profiles p
   where lower(p.display_name) = lower(trim(p_player))
     and p.display_name <> 'Anonyme';
  if not found then
    return null;
  end if;

  select to_jsonb(best) into v_run
    from (
      select r.id, r.created_at, r.score, r.best_combo, r.skips, r.record,
             coalesce((
               select jsonb_agg(jsonb_build_object('word', w.word, 'category_id', w.category_id, 'points', w.points))
                 from public.run_words w
                where w.run_id = r.id
             ), '[]'::jsonb) as run_words
        from public.runs r
       where r.player_id = v_profile.id
         and r.created_at >= case when p_period = 'all' then '-infinity'::timestamptz else public.period_start(p_period) end
       order by r.score desc, r.created_at
       limit 1
    ) best;
  if v_run is null then
    return null;
  end if;

  return jsonb_build_object('name', v_profile.display_name, 'avatar', v_profile.avatar, 'run', v_run);
end;
$$;

revoke execute on function public.spy_best_run(text, text) from public;
grant execute on function public.spy_best_run(text, text) to anon, authenticated;
