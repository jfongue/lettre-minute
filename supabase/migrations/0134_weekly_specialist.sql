-- Le spécialiste : un défi du moment joué sur une seule catégorie — Prénoms,
-- Pays, Métiers — aux dates de `WEEKLY_SPECIALTIES` (`src/domain/weekly.ts`,
-- à tenir aligné).
--
-- Il se compte en points, comme le retard ou le renversé : `weekly_metric` ne
-- peut donc pas le distinguer, et un client plus ancien jouerait ce
-- dimanche-là le mode de sa boucle, sur toutes les catégories, dans le même
-- classement. `weekly_mode` dit le mode qu'une semaine impose ; le client qui
-- le connaît le rend (`p_mode`), et `weekly_finish` refuse tout autre
-- résultat pour cette semaine-là — et un spécialiste rendu hors de ses semaines.

create function public.weekly_mode(p_week_id date) returns text
language sql immutable as $$
  select e.mode from (values
    (date '2026-12-20', 'specialist'),
    (date '2027-01-10', 'specialist'),
    (date '2027-01-31', 'specialist')
  ) e (week_id, mode) where e.week_id = p_week_id
$$;

revoke execute on function public.weekly_mode(date) from public, anon, authenticated;

drop function public.weekly_finish(uuid, numeric, jsonb, text, integer);

create function public.weekly_finish(p_attempt uuid, p_value numeric, p_words jsonb, p_metric text default 'score', p_combo integer default 0, p_mode text default null)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_metric not in ('score', 'survival', 'race') or p_value is null or p_value < 0 or p_value > 10000 then
    raise exception 'invalid result' using errcode = '22023';
  end if;
  if p_words is not null and (jsonb_typeof(p_words) <> 'array' or jsonb_array_length(p_words) > 200) then
    raise exception 'invalid result' using errcode = '22023';
  end if;

  update public.weekly_attempts
     set finished_at = now(), metric = p_metric, value = round(p_value, 1), words = p_words,
         best_combo = greatest(0, least(coalesce(p_combo, 0), 1000))
   where id = p_attempt
     and player_id = auth.uid()
     and finished_at is null
     and started_at > now() - interval '30 minutes'
     -- Une course ne se rend qu'en course, et la course que dans sa semaine.
     and p_metric is not distinct from coalesce(public.weekly_metric(week_id), nullif(p_metric, 'race'))
     -- Un spécialiste de même : seul le client qui le connaît nomme un mode.
     and p_mode is not distinct from public.weekly_mode(week_id);
  return found;
end;
$$;
