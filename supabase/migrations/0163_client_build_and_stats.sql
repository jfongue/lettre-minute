-- Ce que le serveur sait d'une partie sans écrire une ligne de plus.
--
-- 1. La version qui a joué : le client ajoute `build=<commit>` à
--    `X-Client-Info` (src/lib/supabase.ts) et un déclencheur le range sur la
--    partie, comme `platform` (0072). Le commit se retrouve dans les tags
--    (`crazygames-v1.10.10` → 0349c45b) : on voit quelle version régresse, et
--    quelle part des joueurs a bien reçu un build sorti.
-- 2. `runs.stats`, quelques compteurs que le client plie dans la partie qu'il
--    envoie de toute façon (src/lib/clientStats.ts) : pubs montrées ou
--    indisponibles, appels sans réponse, erreurs JavaScript. Aucune requête en
--    plus, rien d'écrit par événement — c'est ce qui avait coûté cher (0115).
-- 3. Y8 compte enfin pour lui-même : `platform=y8` était ignoré, ses parties
--    restaient sans plateforme.
-- 4. `retention_daily`, un instantané quotidien (pg_cron, 04:10) : de chaque
--    jour d'arrivée, combien de joueurs reviennent au jour 1, 7 et 30.
--    Grafana lit cette petite table, jamais `runs`.
--
-- Les clients plus anciens ne disent rien de tout cela : les colonnes restent
-- `null`. Un client plus récent que cette migration retombe sur l'envoi sans
-- `stats` au premier refus et n'y revient plus : l'appliquer avant de publier.

-- ------------------------------------------------------------- plateforme --

create or replace function public.client_platform() returns text
language sql stable as $$
  select substring(
    coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-client-info', '')
    from 'platform=(android|web|crazygames|playgama|y8|reddit)'
  );
$$;

alter table public.runs drop constraint if exists runs_platform_check;
alter table public.runs add constraint runs_platform_check
  check (platform in ('android', 'web', 'crazygames', 'playgama', 'y8', 'reddit'));
alter table public.duel_tables drop constraint if exists duel_tables_platform_check;
alter table public.duel_tables add constraint duel_tables_platform_check
  check (platform in ('android', 'web', 'crazygames', 'playgama', 'y8', 'reddit'));
alter table public.weekly_attempts drop constraint if exists weekly_attempts_platform_check;
alter table public.weekly_attempts add constraint weekly_attempts_platform_check
  check (platform in ('android', 'web', 'crazygames', 'playgama', 'y8', 'reddit'));

-- ---------------------------------------------------------------- version --

create function public.client_build() returns text
language sql stable as $$
  select substring(
    coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-client-info', '')
    from 'build=([0-9a-f]{7,12})'
  );
$$;

-- Nullable et sans défaut : ajouter ces colonnes ne réécrit pas la table.
alter table public.runs add column build text check (build ~ '^[0-9a-f]{7,12}$');
alter table public.runs add column stats jsonb
  check (jsonb_typeof(stats) = 'object' and pg_column_size(stats) <= 200);

create function public.tag_run_client() returns trigger
language plpgsql as $$
begin
  new.platform := coalesce(new.platform, public.client_platform());
  new.build := coalesce(new.build, public.client_build());
  return new;
end;
$$;

drop trigger runs_tag_platform on public.runs;
create trigger runs_tag_client before insert on public.runs
  for each row execute function public.tag_run_client();

-- ------------------------------------------------------------- rétention --

create table public.retention_daily (
  cohort date not null,
  platform text not null,
  new_players integer not null,
  d1 integer not null,
  d7 integer not null,
  d30 integer not null,
  primary key (cohort, platform)
);

-- Aucune politique : personne ne la lit par l'API, seul Grafana (rôle de
-- lecture) et la fonction ci-dessous, qui l'écrit une fois par jour.
alter table public.retention_daily enable row level security;

-- Les 40 derniers jours d'arrivée, recalculés d'un bloc : un joueur « arrive »
-- le jour de sa première partie, « revient » s'il rejoue exactement N jours
-- plus tard (jours UTC). Une lecture de `runs` par jour, à l'heure creuse,
-- et une table de quelques centaines de lignes : rien de ce que Grafana lit
-- toutes les cinq minutes ne touche `runs`.
create function public.refresh_retention() returns void
language plpgsql security definer set search_path = public as $$
declare
  since date := (now() at time zone 'UTC')::date - 40;
begin
  delete from public.retention_daily where cohort >= since;
  insert into public.retention_daily (cohort, platform, new_players, d1, d7, d30)
  with first_run as (
    select player_id, min(created_at) as at
    from public.runs
    where not coalesce(test, false)
    group by player_id
    having min(created_at) >= since::timestamp at time zone 'UTC'
  ),
  arrivals as (
    select f.player_id, (f.at at time zone 'UTC')::date as cohort,
           coalesce((select r.platform from public.runs r where r.player_id = f.player_id and r.created_at = f.at limit 1), 'inconnue') as platform
    from first_run f
  ),
  back as (
    select a.player_id,
           bool_or((r.created_at at time zone 'UTC')::date = a.cohort + 1) as d1,
           bool_or((r.created_at at time zone 'UTC')::date = a.cohort + 7) as d7,
           bool_or((r.created_at at time zone 'UTC')::date = a.cohort + 30) as d30
    from arrivals a
    join public.runs r on r.player_id = a.player_id
      and r.created_at >= (a.cohort + 1)::timestamp at time zone 'UTC'
      and not coalesce(r.test, false)
    group by a.player_id
  )
  select a.cohort, a.platform, count(*),
         count(*) filter (where b.d1),
         count(*) filter (where b.d7),
         count(*) filter (where b.d30)
  from arrivals a left join back b using (player_id)
  group by a.cohort, a.platform;
end;
$$;

revoke all on function public.refresh_retention() from public, anon, authenticated;

select cron.schedule('refresh-retention', '10 4 * * *', 'select public.refresh_retention()');

-- ----------------------------------------------------------- Grafana (lecture) --

-- `grant pg_read_all_stats to grafana_mon` (pour lm_slow_calls) demande
-- supabase_admin, pas postgres : il se donne à part, sur le serveur.
-- Le rôle de lecture n'existe que sur le serveur : les bases de test et un
-- projet neuf n'ont rien à lui accorder.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'grafana_mon') then
    grant select on public.retention_daily to grafana_mon;
  end if;
end $$;
