-- Accès en lecture seule pour un agent (rôle `ops_ro`), par l'API REST de
-- db.fongue.net. À lancer une fois, sur le serveur :
--
--   cd /opt/supabase && docker compose exec -T db psql -U supabase_admin -d postgres < server/ops-readonly.sql
--
-- Le rôle ne lit que ce qui est listé ici : aucune adresse e-mail, aucun jeton,
-- aucune écriture. `auth.users` n'est lu que par `ops_auth_stats()`.
-- Jeton à fabriquer ensuite (valable un an, jamais commité) :
--
--   . /opt/supabase/.env
--   h=$(printf '{"alg":"HS256","typ":"JWT"}' | openssl base64 -A | tr '+/' '-_' | tr -d '=')
--   p=$(printf '{"role":"ops_ro","iss":"supabase","iat":%s,"exp":%s}' "$(date +%s)" "$(( $(date +%s) + 31536000 ))" | openssl base64 -A | tr '+/' '-_' | tr -d '=')
--   s=$(printf '%s.%s' "$h" "$p" | openssl dgst -sha256 -hmac "$JWT_SECRET" -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=')
--   echo "$h.$p.$s"
--
-- Pour tout révoquer : `drop owned by ops_ro; drop role ops_ro;`
-- (un jeton déjà émis ne sert alors plus à rien). Ce n'est pas une
-- migration : le projet hébergé ne l'a pas, et le script se relance sans mal.

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ops_ro') then
    create role ops_ro nologin noinherit;
  end if;
end $$;

grant ops_ro to authenticator;
grant usage on schema public to ops_ro;

-- Tables lisibles, et une politique par table : le RLS de `public` refuserait
-- sinon toutes les lignes à un rôle qui n'est ni `anon` ni `authenticated`.
do $$
declare
  t text;
begin
  foreach t in array array['runs', 'run_words', 'profiles', 'challenges', 'duel_tables', 'game_config']
  loop
    if to_regclass('public.' || t) is null then
      raise notice 'table absente, ignorée : %', t;
      continue;
    end if;
    execute format('grant select on public.%I to ops_ro', t);
    execute format('drop policy if exists ops_ro_select on public.%I', t);
    execute format('create policy ops_ro_select on public.%I for select to ops_ro using (true)', t);
  end loop;
end $$;

-- Les comptes, sans rien de personnel : combien, quand, de quelle sorte.
create or replace function public.ops_auth_stats(p_days int default 7)
returns table (day date, accounts bigint, anonymous bigint, last_at timestamptz)
language sql
security definer
set search_path = ''
as $$
  select (created_at at time zone 'Europe/Paris')::date,
         count(*),
         count(*) filter (where is_anonymous),
         max(created_at)
  from auth.users
  where created_at > now() - make_interval(days => least(greatest(p_days, 1), 60))
  group by 1
  order by 1 desc
$$;

revoke all on function public.ops_auth_stats(int) from public, anon, authenticated;
grant execute on function public.ops_auth_stats(int) to ops_ro;

-- Contrôle : le rôle lit les parties de la dernière heure.
set role ops_ro;
select count(*) as parties_derniere_heure from public.runs where created_at > now() - interval '1 hour';
reset role;
