-- Focus Nature (animaux et plantes) avance au 13 décembre 2026, la semaine qui
-- suit la course, au lieu du 21 février 2027 (`WEEKLY_SPECIALTIES`,
-- `src/domain/weekly.ts`, à tenir aligné).

create or replace function public.weekly_mode(p_week_id date) returns text
language sql immutable as $$
  select e.mode from (values
    (date '2026-12-13', 'specialist'),
    (date '2026-12-20', 'specialist'),
    (date '2027-01-10', 'specialist'),
    (date '2027-01-31', 'specialist')
  ) e (week_id, mode) where e.week_id = p_week_id
$$;

revoke execute on function public.weekly_mode(date) from public, anon, authenticated;
