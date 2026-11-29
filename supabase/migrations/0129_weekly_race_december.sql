-- La course ouvre le dimanche 6 décembre 2026 à 21 h (`WEEKLY_EXCEPTIONS`,
-- `src/domain/weekly.ts`), une semaine après les versions Android et
-- CrazyGames qui la connaissent. Un client plus ancien jouerait le mode de sa
-- boucle, dont `weekly_finish` (0117) refuse le résultat cette semaine-là.

create or replace function public.weekly_metric(p_week_id date) returns text
language sql immutable as $$
  select e.metric from (values (date '2026-12-06', 'race')) e (week_id, metric) where e.week_id = p_week_id
$$;

revoke execute on function public.weekly_metric(date) from public, anon, authenticated;
