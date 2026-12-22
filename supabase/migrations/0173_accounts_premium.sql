-- Comptes et Premium : quatre portes trop larges.
--
-- --------------------------------------------- l'adresse prise par un autre
--
-- L'inscription par e-mail ne vérifie pas l'adresse (confirmation d'office) :
-- n'importe qui peut ouvrir un compte sous celle d'un autre. Quand le vrai
-- propriétaire passe ensuite par Google, GoTrue rattache Google à ce compte
-- et, l'adresse comptant déjà comme confirmée, y laisse le mot de passe et les
-- sessions de l'inconnu. Google, lui, prouve l'adresse : ce qui a été ouvert
-- avant cette preuve tombe. Un joueur qui avait vraiment choisi ce mot de
-- passe continue par Google, ou s'en refait un par le code reçu par e-mail.
create function public.trust_proven_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update auth.users set encrypted_password = ''
   where id = new.user_id and coalesce(encrypted_password, '') <> '';
  -- La session de la connexion en cours n'existe pas encore : GoTrue l'ouvre
  -- après avoir rattaché l'identité. Les jetons de rafraîchissement suivent.
  delete from auth.sessions where user_id = new.user_id;
  return null;
end;
$$;

revoke execute on function public.trust_proven_identity() from public, anon, authenticated;

create trigger on_auth_identity_proven
  after insert on auth.identities
  for each row when (new.provider not in ('email', 'phone'))
  execute function public.trust_proven_identity();

-- ---------------------------------------------------- un achat qui se prouve
--
-- `record_purchase` croit le jeton que le téléphone rapporte, et tout ce qui
-- n'était pas `refused` comptait : un jeton inventé valait Premium pour
-- toujours. Un achat vérifié compte ; un achat qui attend sa vérification
-- compte trois jours à partir du premier que le compte ait rapporté, le temps
-- d'une panne, sans qu'un nouveau jeton inventé relance le délai. Le
-- téléphone qui a acheté garde Premium de toute façon : il le lit du store.
alter table public.purchases add column checked_at timestamptz;

create function public.premium_bought(p_account uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
      select 1 from public.purchases
       where account = p_account and product = 'premium_lifetime' and state = 'verified')
    or coalesce((
      select bool_or(state in ('pending', 'unverified')) and min(created_at) > now() - interval '3 days'
        from public.purchases
       where account = p_account and product = 'premium_lifetime'), false);
$$;

revoke execute on function public.premium_bought(uuid) from public, anon, authenticated;

create or replace function public.my_premium() returns boolean
language sql stable security definer set search_path = public as $$
  select public.premium_bought(auth.uid());
$$;

create or replace function public.my_premium_origin() returns text
language sql stable security definer set search_path = public as $$
  select case
    when public.premium_bought(auth.uid()) then 'purchase'
    when exists (select 1 from public.premium_grants where account = auth.uid()) then 'grant'
  end;
$$;

-- Vingt jetons par compte : un joueur en a un, deux s'il change de store.
create or replace function public.record_purchase(p_product text, p_token text, p_order_id text) returns text
language plpgsql security definer set search_path = public as $$
declare
  state_now text;
begin
  if auth.uid() is null then
    return 'forbidden';
  end if;
  if p_product is null or p_product !~ '^[a-z][a-z0-9_]{1,63}$' or p_token is null or length(p_token) not between 10 and 2000
     or length(coalesce(p_order_id, '')) > 200 then
    return 'invalid';
  end if;

  if (select count(*) from public.purchases where account = auth.uid()) < 20 then
    insert into public.purchases (account, product, token, order_id)
    values (auth.uid(), p_product, p_token, coalesce(p_order_id, ''))
    on conflict (token) do nothing;
  end if;

  if public.is_named_account() then
    update public.purchases p set account = auth.uid()
     where p.token = p_token and p.account <> auth.uid()
       and exists (select 1 from auth.users u where u.id = p.account and u.is_anonymous);
  end if;

  select state into state_now from public.purchases where token = p_token and account = auth.uid();
  return coalesce(state_now, 'forbidden');
end;
$$;

-- La relecture de la nuit : un achat remboursé reste `verified` pour qui ne
-- redemande jamais à Google, et un achat resté sans réponse n'a personne
-- d'autre pour la redemander. Une fois par jour ce qui attend, une fois par
-- semaine ce qui est vérifié. Le secret et l'adresse suivent 0010 : la
-- fonction Edge inscrit la sienne à son premier appel.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'premium_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'premium_secret');
  end if;
end;
$$;

create function public.premium_config(p_url text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'premium_url';
  if v_id is null then
    perform vault.create_secret(p_url, 'premium_url');
  elsif (select decrypted_secret from vault.decrypted_secrets where id = v_id) is distinct from p_url then
    perform vault.update_secret(v_id, p_url);
  end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = 'premium_secret');
end;
$$;

create function public.premium_due() returns setof public.purchases
language sql stable security definer set search_path = public as $$
  select * from public.purchases
   where provider = 'play'
     and ((state in ('pending', 'unverified') and created_at > now() - interval '90 days'
           and coalesce(checked_at, '-infinity') < now() - interval '20 hours')
       or (state = 'verified' and coalesce(checked_at, verified_at, '-infinity') < now() - interval '7 days'))
   order by checked_at nulls first, created_at
   limit 200;
$$;

create function public.claim_premium_checks() returns table (id uuid, product text, token text, state text)
language sql security definer set search_path = public as $$
  update public.purchases p set checked_at = now()
    from public.premium_due() d
   where p.id = d.id
  returning p.id, p.product, p.token, p.state;
$$;

create function public.kick_premium() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.premium_due()) then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'premium_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'premium_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-premium-secret', v_secret),
    body := '{}'::jsonb
  );
exception when others then
  null;
end;
$$;

revoke execute on function public.premium_config(text), public.premium_due(), public.claim_premium_checks(), public.kick_premium()
  from public, anon, authenticated;
grant execute on function public.premium_config(text), public.claim_premium_checks() to service_role;

select cron.schedule('premium-recheck', '52 3 * * *', 'select public.kick_premium()');

-- ------------------------------------------------- les mails d'invitation
--
-- Cinq invitations par jour et par compte ne bornent rien quand un compte ne
-- coûte rien : la boîte du jeu enverrait à des inconnus autant de mails qu'un
-- script ouvre de comptes. Cinquante essais par jour en tout ; le reste attend
-- son tour, sept jours au plus comme avant.
alter table public.tester_invites add column tried_at timestamptz;

create or replace function public.claim_invites() returns table (
  id uuid, email text, lang text, inviter_name text, inviter_email text, inviter_code text
)
language sql security definer set search_path = public as $$
  update public.tester_invites i set attempts = i.attempts + 1, tried_at = now()
  from public.profiles p, auth.users u
  where i.id in (
      select w.id from public.tester_invites w
       where w.mailed_at is null and w.attempts < 3 and w.created_at > now() - interval '7 days'
         and w.invited_by is not null
       order by w.created_at
       limit greatest(0, 50 - (select count(*) from public.tester_invites t where t.tried_at > now() - interval '1 day')))
  and p.id = i.invited_by and u.id = i.invited_by
  returning i.id, i.email, i.lang, p.display_name, u.email,
    (select l.code from public.invite_links l where l.inviter = i.invited_by);
$$;

-- ------------------------------------------------------- les notifications
--
-- Chaque porte a son plafond, aucune ne regarde ce que le destinataire a déjà
-- reçu. Au-delà de 60 en une heure ou 200 en un jour, une notification de plus
-- se perd (le plus reçu en trois mois : 45 et 51). Un plafond par destinataire
-- et non pour le jeu entier, qu'un seul abuseur viderait pour tous. Le retrait
-- d'une invitation (`duel_cancel`) passe toujours : il efface, il ne sonne pas.
create index push_outbox_received on public.push_outbox (player_id, created_at) where kind <> 'duel_cancel';

create function public.push_outbox_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.push_outbox
       where player_id = new.player_id and kind <> 'duel_cancel' and created_at > now() - interval '1 hour') >= 60
  or (select count(*) from public.push_outbox
       where player_id = new.player_id and kind <> 'duel_cancel' and created_at > now() - interval '1 day') >= 200 then
    return null;
  end if;
  return new;
end;
$$;

revoke execute on function public.push_outbox_cap() from public, anon, authenticated;

create trigger push_outbox_cap
  before insert on public.push_outbox
  for each row when (new.kind <> 'duel_cancel')
  execute function public.push_outbox_cap();
