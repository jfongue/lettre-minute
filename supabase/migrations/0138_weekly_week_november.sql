-- La prolongation du défi du 8 novembre (0106_weekly_extend_november) n'a
-- jamais atteint le serveur : une autre 0106, `duel_unstart_draft`, y était
-- déjà écrite sous ce numéro, et `db push` a tenu celle-ci pour appliquée.
-- Du 15 au 22 novembre, `weekly_window` ouvrait donc le dimanche 15 quand les
-- clients jouaient le 8 : `weekly_start` refusait leurs tentatives, et seuls
-- deux clients plus anciens ont joué un défi fantôme sous le 15. Ses deux
-- tentatives restent en base ; le palmarès de l'app le tait (`WEEKLY_HALL_HIDDEN`).
--
-- La liste doit rester celle de `WEEKLY_EXTENDED` (`src/domain/weekly.ts`).

create or replace function public.weekly_week(p_week_id date) returns date
language sql immutable as $$
  select coalesce(
    (select e.week_id from (values (date '2026-10-11', 2), (date '2026-11-08', 2)) e (week_id, weeks)
     where p_week_id > e.week_id and p_week_id < e.week_id + 7 * e.weeks),
    p_week_id)
$$;

revoke execute on function public.weekly_week(date) from public, anon, authenticated;
