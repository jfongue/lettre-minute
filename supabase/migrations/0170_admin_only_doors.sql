-- Le super modérateur garde la modération, l'administrateur reprend le reste.
--
-- Depuis 0116 un modérateur au score excellent devient super modérateur sans
-- que personne ne le nomme, et trois comptes complices y suffisent. Le rôle
-- ouvrait pourtant les fonctionnalités du jeu entier, Premium offert, la
-- nomination des modérateurs, les parties des autres et les ajouts, retraits et
-- corrections d'office. Le 18 décembre 2026, un joueur promu ainsi a changé
-- trente-cinq fonctionnalités en huit minutes.
--
-- Ces portes demandent donc `is_admin()` (0028). La promotion reste ouverte, et
-- le super modérateur garde ce qui fait son rôle : sa voix double, les cas
-- spéciaux, les graphies, et les profils à juger.

-- Corps de 0045, la porte seule change.
create or replace function public.set_feature_flag(p_feature text, p_audience text, p_value text) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    return 'forbidden';
  end if;
  if p_feature is null or p_feature !~ '^[a-zA-Z][a-zA-Z0-9]{1,40}$'
     or p_audience not in ('everyone', 'moderator', 'premium', 'super_moderator')
     or p_value not in ('on', 'off', 'neutral') then
    return 'invalid';
  end if;

  insert into public.feature_flags (feature, updated_by) values (p_feature, auth.uid())
  on conflict (feature) do nothing;
  execute format('update public.feature_flags set %I = $1, updated_at = now(), updated_by = $2 where feature = $3', p_audience)
    using p_value, auth.uid(), p_feature;
  return 'saved';
end;
$$;

-- Corps de 0091, la porte seule change.
create or replace function public.grant_premium(p_player uuid, p_on boolean) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    return 'forbidden';
  end if;
  if p_player is null or p_on is null or not exists (select 1 from public.profiles where id = p_player) then
    return 'missing';
  end if;
  if p_on then
    insert into public.premium_grants (account, granted_by) values (p_player, auth.uid())
    on conflict (account) do nothing;
  else
    delete from public.premium_grants where account = p_player;
  end if;
  return 'ok';
end;
$$;

-- Corps de 0091, la porte seule change.
create or replace function public.set_moderator(p_player uuid, p_on boolean) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    return 'forbidden';
  end if;
  if p_player is null or p_on is null or not exists (select 1 from public.profiles where id = p_player) then
    return 'missing';
  end if;
  if p_on then
    if exists (select 1 from auth.users u where u.id = p_player and u.is_anonymous) then
      return 'anonymous';
    end if;
    insert into public.moderators (id, invited_by) values (p_player, auth.uid())
    on conflict (id) do nothing;
    update public.moderator_offers set answered = true where player_id = p_player;
  else
    if public.is_super_moderator(p_player) then
      return 'super';
    end if;
    delete from public.moderators where id = p_player;
    insert into public.moderator_offers (player_id, reason, answered)
    select p_player, reason, true from unnest(array['level', 'words', 'friend']) as reason
    on conflict (player_id, reason) do update set answered = true;
  end if;
  return 'ok';
end;
$$;

-- Corps de 0059, la porte seule change.
create or replace function public.force_ban(p_category text, p_word text, p_display text, p_note text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare
v_id uuid;
v_status text;
v_scoped text;
v_cut integer;
begin
if not public.is_admin() then
return 'forbidden';
end if;

p_category := trim(coalesce(p_category, ''));
p_word := trim(coalesce(p_word, ''));
if p_category = '' or char_length(p_word) < 2 or char_length(p_word) > 100 then
return 'forbidden';
end if;

-- Le mot d'un ban se nomme nu, sa catégorie porte le préfixe de langue
-- (`de:animaux`) ; la liste communautaire, elle, range les deux préfixés.
v_cut := position(':' in p_category);
v_scoped := case when v_cut > 0 then substring(p_category from 1 for v_cut) || p_word else p_word end;

insert into public.word_reviews (category_id, word, display, kind)
values (p_category, p_word, left(coalesce(nullif(trim(p_display), ''), p_word), 100), 'ban')
on conflict do nothing
returning id into v_id;

if v_id is null then
select id, status into v_id, v_status
from public.word_reviews
where category_id = p_category and word = p_word and kind = 'ban'
for update;
if v_status <> 'pending' then
return 'known';
end if;
end if;

insert into public.moderation_votes (review_id, moderator_id, verdict, note)
values (v_id, auth.uid(), 'correct', nullif(left(trim(coalesce(p_note, '')), 140), ''))
on conflict (review_id, moderator_id) do update set note = excluded.note;

-- Le retrait d'office tranche : sa voix vaut deux, pas les cinq qu'une revue
-- attend des autres. La revue s'écrit acceptée comme si la file l'avait réglée.
update public.word_reviews set status = 'accepted', decided_at = now() where id = v_id;

delete from public.dictionary_words d
where d.category_id = p_category and d.word = v_scoped;

return 'accepted';
end;
$$;

-- Corps de 0102, la porte seule change.
create or replace function public.add_word_direct(p_category text, p_display text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_cut integer;
  v_word text;
begin
  if not public.is_admin() then
    return 'forbidden';
  end if;

  p_category := trim(coalesce(p_category, ''));
  p_display := regexp_replace(trim(coalesce(p_display, '')), '\s+', ' ', 'g');
  if p_category = '' then
    return 'forbidden';
  end if;
  if not public.word_shape_ok(p_display) then
    return 'invalid';
  end if;

  -- La catégorie porte le préfixe de langue (`de:animaux`), le mot proposé
  -- aussi (`de:eule`) ; le français garde ses noms nus.
  v_cut := position(':' in p_category);
  v_word := case when v_cut > 0 then substring(p_category from 1 for v_cut) else '' end || lower(p_display);

  if exists (select 1 from public.dictionary_words d where d.category_id = p_category and d.word = v_word) then
    return 'known';
  end if;

  insert into public.word_reviews (category_id, word, display, kind)
  values (p_category, v_word, left(p_display, 100), 'add')
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.word_reviews
     where category_id = p_category and word = v_word and kind = 'add' for update;
  end if;

  insert into public.moderation_votes (review_id, moderator_id, verdict, note)
  values (v_id, auth.uid(), 'correct', 'Ajouté d’office depuis l’écran des mots.')
  on conflict (review_id, moderator_id) do nothing;

  update public.word_reviews set status = 'accepted', decided_at = now() where id = v_id;

  perform public.accept_word(p_category, v_word);
  insert into public.dictionary_words (category_id, word, display, source)
  values (p_category, v_word, left(p_display, 100), 'community')
  on conflict (category_id, word) do nothing;

  return 'added';
end;
$$;

-- Corps de 0102, la porte seule change.
create or replace function public.amend_word(p_category text, p_word text, p_old text, p_display text)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_cut integer;
  v_prefix text;
  v_bare text;
  v_old text;
  v_new text;
begin
  if not public.is_admin() then
    return 'forbidden';
  end if;

  p_category := trim(coalesce(p_category, ''));
  p_old := regexp_replace(trim(coalesce(p_old, '')), '\s+', ' ', 'g');
  p_display := regexp_replace(trim(coalesce(p_display, '')), '\s+', ' ', 'g');
  if p_category = '' or p_old = '' then
    return 'forbidden';
  end if;
  if not public.word_shape_ok(p_display) then
    return 'invalid';
  end if;
  if p_display = p_old then
    return 'known';
  end if;

  v_cut := position(':' in p_category);
  v_prefix := case when v_cut > 0 then substring(p_category from 1 for v_cut) else '' end;
  v_bare := trim(coalesce(p_word, ''));
  if v_prefix <> '' and left(v_bare, length(v_prefix)) = v_prefix then
    v_bare := substring(v_bare from length(v_prefix) + 1);
  end if;
  if v_bare = '' then
    return 'forbidden';
  end if;
  v_old := v_prefix || lower(p_old);
  v_new := v_prefix || lower(p_display);

  insert into public.word_amendments (category_id, word, display, old_display, by_player)
  values (p_category, v_bare, left(p_display, 100), left(p_old, 100), auth.uid())
  on conflict (category_id, word) do update
    set display = excluded.display, by_player = excluded.by_player, created_at = now();

  -- Sa copie vivante, s'il en a une, change de graphie : l'ancienne clé part,
  -- la nouvelle reste la même si une autre ligne la portait déjà.
  if exists (select 1 from public.dictionary_words d where d.category_id = p_category and d.word = v_old) then
    delete from public.dictionary_words d where d.category_id = p_category and d.word = v_old;
  end if;
  insert into public.dictionary_words (category_id, word, display, source)
  values (p_category, v_new, left(p_display, 100), 'community')
  on conflict (category_id, word) do update set display = excluded.display;

  return 'amended';
end;
$$;

-- Corps de 0079, la porte seule change.
create or replace function public.spy_runs(p_player text, p_before timestamptz, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_target uuid;
  v_profile public.profiles;
begin
  if not public.is_admin() then
    return null;
  end if;

  if p_player ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_target := p_player::uuid;
  else
    select p.id into v_target
      from public.profiles p
     where lower(p.display_name) = lower(trim(p_player))
       and p.display_name <> 'Anonyme';
  end if;

  select * into v_profile from public.profiles where id = v_target;
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_profile.id,
    'name', v_profile.display_name,
    'avatar', v_profile.avatar,
    'runs_count', v_profile.runs,
    'best', v_profile.best_score,
    'runs', coalesce((
      select jsonb_agg(to_jsonb(page) order by page.created_at desc)
        from (
          select r.id, r.created_at, r.score, r.best_combo, r.skips, r.record,
                 coalesce((
                   select jsonb_agg(jsonb_build_object('word', w.word, 'category_id', w.category_id, 'points', w.points))
                     from public.run_words w
                    where w.run_id = r.id
                 ), '[]'::jsonb) as run_words
            from public.runs r
           where r.player_id = v_target
             and r.created_at < coalesce(p_before, 'infinity'::timestamptz)
           order by r.created_at desc
           limit least(greatest(coalesce(p_limit, 30), 1), 100)
        ) page
    ), '[]'::jsonb)
  );
end;
$$;

-- Corps de 0115, la porte seule change.
create or replace function public.spy_profile(p_player text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_target uuid;
  v_profile public.profiles;
  v_user auth.users;
  v_since date := (now() at time zone 'Europe/Paris')::date - 89;
begin
  if not public.is_admin() then
    return null;
  end if;
  v_target := public.spy_target(p_player);
  select * into v_profile from public.profiles where id = v_target;
  if not found then
    return null;
  end if;
  select * into v_user from auth.users where id = v_target;

  return jsonb_build_object(
    'id', v_profile.id,
    'name', v_profile.display_name,
    'avatar', v_profile.avatar,
    'anonymous', coalesce(v_user.is_anonymous, false),
    'providers', coalesce(v_user.raw_app_meta_data -> 'providers', '[]'::jsonb),
    'created_at', v_user.created_at,
    'xp', v_profile.xp,
    'runs_count', v_profile.runs,
    'best', v_profile.best_score,
    'words_found', v_profile.words_found,
    'best_combo', v_profile.best_combo,
    'bot', exists (select 1 from public.bots b where b.id = v_target),
    'last_run_at', (select max(r.created_at) from public.runs r where r.player_id = v_target),
    'platforms', coalesce((
      select jsonb_agg(jsonb_build_object('platform', platform, 'runs', runs, 'last', last) order by last desc nulls last)
        from (select platform, count(*) as runs, max(created_at) as last
                from public.runs where player_id = v_target and platform is not null
               group by platform) r
    ), '[]'::jsonb),
    'premium', jsonb_build_object(
      'purchases', coalesce((
        select jsonb_agg(jsonb_build_object('provider', p.provider, 'state', p.state, 'at', p.created_at) order by p.created_at)
          from public.purchases p
         where p.account = v_target and p.product = 'premium_lifetime'
      ), '[]'::jsonb),
      'grant', (
        select jsonb_build_object('at', g.created_at, 'by', (select b.display_name from public.profiles b where b.id = g.granted_by))
          from public.premium_grants g where g.account = v_target
      ),
      -- Ce que la sauvegarde de l'appareil dit (`plusSince`, en millisecondes) :
      -- un Premium gagné au défi du moment, ou pris quand il était gratuit, n'a
      -- aucun achat derrière lui.
      'saved_since', coalesce((
        select case when jsonb_typeof(g.progress -> 'plusSince') = 'number' then (g.progress ->> 'plusSince')::bigint end
          from public.player_progress g where g.id = v_target
      ), 0)
    ),
    'moderator', (
      select jsonb_build_object(
               'since', m.created_at,
               'super', m.super,
               'lang', m.lang,
               'invited_by', (select i.display_name from public.profiles i where i.id = m.invited_by))
        from public.moderators m where m.id = v_target
    ),
    'friends', (
      select count(*) from public.friendships f
       where f.status = 'accepted' and v_target in (f.requester, f.addressee)
    ),
    'powers', coalesce((
      select jsonb_agg(jsonb_build_object('power', power, 'runs', runs, 'points', points) order by runs desc, power)
        from (
          select p.power, count(*) as runs, sum(r.score) as points
            from public.runs r cross join lateral unnest(r.powers) as p(power)
           where r.player_id = v_target
           group by p.power
        ) used
    ), '[]'::jsonb),
    'without_powers', (
      select jsonb_build_object('runs', count(*), 'points', coalesce(sum(r.score), 0))
        from public.runs r where r.player_id = v_target and cardinality(r.powers) = 0
    ),
    'moderation', jsonb_build_object(
      'sessions', (select count(*) from public.moderation_sessions s where s.player_id = v_target),
      'last_session', (select max(s.at) from public.moderation_sessions s where s.player_id = v_target),
      'votes', (
        select jsonb_object_agg(verdict, n)
          from (select v.verdict, count(*) as n from public.moderation_votes v
                 where v.moderator_id = v_target group by v.verdict) tally
      ),
      'last_vote', (select max(v.created_at) from public.moderation_votes v where v.moderator_id = v_target),
      'proposed', (
        select jsonb_object_agg(status, n)
          from (select s.status, count(*) as n from public.word_submissions s
                 where s.player_id = v_target group by s.status) tally
      )
    ),
    -- Les quatre-vingt-dix derniers jours à l'heure de Paris, les jours sans
    -- partie à zéro pour que le graphique montre les creux.
    'daily', (
      select jsonb_agg(jsonb_build_object('day', d.day::date, 'runs', coalesce(r.runs, 0), 'best', r.best, 'avg', r.avg) order by d.day)
        from generate_series(v_since, (now() at time zone 'Europe/Paris')::date, interval '1 day') as d(day)
        left join (
          select (created_at at time zone 'Europe/Paris')::date as day,
                 count(*) as runs, max(score) as best, round(avg(score))::integer as avg
            from public.runs
           where player_id = v_target and created_at >= v_since::timestamp at time zone 'Europe/Paris'
           group by 1
        ) r on r.day = d.day::date
    )
  );
end;
$$;

-- Corps de 0119 ; `admin` en plus, pour que l'app ne montre ces portes qu'à qui
-- elles s'ouvrent.
create or replace function public.moderation_status(p_lang text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_moderator boolean := public.is_moderator();
  v_super boolean := v_moderator and public.is_super_moderator(auth.uid());
  v_reason text;
  v_invited_by text;
  v_waiting integer;
  v_queue integer := 0;
  v_topup boolean := false;
  v_last timestamptz;
  v_self public.moderators;
begin
  v_waiting := public.moderation_stock(p_lang);
  if v_waiting >= 5 then
    select d.reason, d.invited_by into v_reason, v_invited_by from public.moderator_offer_due() d;
    if v_reason is not null
       and not exists (select 1 from public.moderator_offers o
                        where o.player_id = auth.uid() and o.reason = v_reason and not o.answered)
       and (select count(*) from public.moderators m where m.lang = p_lang) >= public.moderators_wanted(p_lang) then
      v_reason := null;
      v_invited_by := null;
    end if;
  end if;
  if v_moderator then
    select * into v_self from public.moderators where id = auth.uid();
    if public.super_offer_due() then
      v_reason := 'super';
      v_invited_by := null;
    end if;
    v_queue := (select count(*) from public.moderation_queue(p_lang, 20));
    select released_at into v_last from public.moderation_topup;
    v_topup := v_queue < 5
      and (v_last is null or now() - v_last >= interval '1 hour')
      and exists (select 1 from public.bots)
      and exists (select 1 from public.moderation_reserve r
                   where r.released_at is null and public.category_lang(r.category_id) = p_lang);
  end if;
  return jsonb_build_object(
    'moderator', v_moderator,
    'super', v_super,
    'admin', public.is_admin(),
    'validated', case when v_moderator then public.validated_count(auth.uid()) else 0 end,
    'queue', v_queue,
    'sessions', case when v_moderator then (select count(*) from public.moderation_sessions
                                            where player_id = auth.uid()) else 0 end,
    'offer', v_reason,
    'invited_by', v_invited_by,
    'topup', v_topup,
    'news', (select count(*) from public.word_submissions
              where player_id = auth.uid() and status = 'accepted' and seen_at is null),
    'score', v_self.score,
    'judged', coalesce(v_self.judged, 0),
    'profiles', case when v_super then (select count(*) from public.proposer_reviews q
                                         where q.state = 'open' and q.player_id <> auth.uid()) else 0 end,
    'banned', public.proposals_banned(auth.uid())
  );
end;
$$;

-- Le bot de niveau n'existe plus (décembre 2026) : `duel_report_bot` ne restait
-- que pour les versions d'avant, et croyait sur parole une victoire par minute.
insert into public.feature_flags (feature, everyone) values ('rankedBots', 'off')
on conflict (feature) do update
  set everyone = 'off', moderator = 'neutral', premium = 'neutral', super_moderator = 'neutral', updated_at = now();
