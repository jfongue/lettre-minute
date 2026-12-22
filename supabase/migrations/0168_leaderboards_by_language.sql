-- Les classements d'une langue : « Tous / FR » sur la page des classements, le
-- joueur à sa place parmi les parties jouées dans cette langue.
--
-- Une partie ne porte pas sa langue en colonne, mais son relevé (`record.lang`)
-- la dit ; les plus anciennes, sans relevé, la tiennent de leurs mots, dont la
-- catégorie s'écrit `de:animaux` hors du français. Une colonne générée aurait
-- réécrit la table, et une mise à jour relancé le recompte des découvertes.
--
-- Tout vit à côté des classements d'ensemble, qui ne changent pas : un cache
-- par langue, rempli au même rythme qu'eux et décalé de deux minutes. Les
-- verdicts de modération n'ont pas de langue.

create table public.board_lang_cache (
  stat text not null,
  period text not null,
  lang text not null,
  -- Mêmes contenus que `board_cache` : les soixante premiers, puis toutes les
  -- valeurs, qui donnent son rang à n'importe qui.
  top jsonb not null,
  board_values integer[] not null,
  built_at timestamptz not null default now(),
  primary key (stat, period, lang)
);
alter table public.board_lang_cache enable row level security;

create function public.scoped_lang(p_value text) returns text
language sql immutable as $$
  select case when position(':' in p_value) > 0 then split_part(p_value, ':', 1) else 'fr' end;
$$;

create function public.run_lang(p_record jsonb, p_run uuid) returns text
language sql stable set search_path = public as $$
  select coalesce(
    p_record ->> 'lang',
    (select public.scoped_lang(w.category_id) from public.run_words w where w.run_id = p_run limit 1)
  );
$$;

-- Les valeurs de tous les joueurs, langue par langue, mesurées comme
-- `leaderboard_values` les mesure toutes langues confondues.
create function public.lang_board_values(p_stats text[], p_since timestamptz)
returns table (stat text, lang text, player_id uuid, value integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_stats && array['best', 'points', 'runs', 'words', 'combo'] then
    return query
    with agg as (
      select public.run_lang(r.record, r.id) as l, r.player_id as p,
             max(r.score)::bigint as best, sum(r.score)::bigint as points, count(*)::bigint as runs,
             sum(r.words)::bigint as words, max(r.best_combo)::bigint as combo
        from public.runs r
       where r.created_at >= p_since
       group by 1, 2
    )
    select s.stat, a.l, a.p, s.value::integer
      from agg a
      cross join lateral (values ('best', a.best), ('points', a.points), ('runs', a.runs),
                                 ('words', a.words), ('combo', a.combo)) s (stat, value)
     where s.stat = any (p_stats);
  end if;
  if 'discoveries' = any (p_stats) then
    return query
    with seen as (
      select w.run_id, w.category_id, w.played_at,
             lag(w.played_at) over (partition by w.category_id, w.word order by w.played_at) as prev
        from public.run_words w
       where w.played_at >= p_since - interval '7 days'
    )
    select 'discoveries'::text, public.scoped_lang(s.category_id), r.player_id, count(*)::integer
      from seen s
      join public.runs r on r.id = s.run_id
     where s.played_at >= p_since
       and (s.prev is null or s.prev < s.played_at - interval '7 days')
     group by 2, 3;
  end if;
  if 'added' = any (p_stats) then
    return query
    select 'added'::text, public.scoped_lang(s.category_id), s.player_id, count(*)::integer
      from public.word_submissions s
      left join public.word_reviews v on v.category_id = s.category_id and v.word = s.word
     where s.status = 'accepted' and coalesce(v.decided_at, s.created_at) >= p_since
     group by 2, 3;
  end if;
end;
$$;

create function public.refresh_lang_boards(p_heavy boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_period text;
  v_stats text[];
begin
  if not pg_try_advisory_xact_lock(hashtext('refresh_lang_boards'), case when p_heavy then 1 else 0 end) then
    return;
  end if;
  foreach v_period in array array['day', 'week', 'all'] loop
    -- À l'heure, ce qui relit toutes les parties ou des jours de mots ; toutes
    -- les cinq minutes, le reste du jour et de la semaine.
    v_stats := case
      when not p_heavy and v_period = 'all' then null
      when not p_heavy then array['best', 'points', 'runs', 'words', 'combo', 'added']
      when v_period = 'all' then array['best', 'points', 'runs', 'words', 'combo', 'added', 'discoveries']
      else array['discoveries']
    end;
    continue when v_stats is null;
    with ranked as (
      select x.stat, x.lang, p.id, p.display_name, p.avatar, x.value,
             row_number() over (partition by x.stat, x.lang order by x.value desc, p.display_name) as rn
        from public.lang_board_values(
               v_stats, case when v_period = 'all' then '-infinity'::timestamptz else public.period_start(v_period) end) x
        join public.profiles p on p.id = x.player_id
        join auth.users u on u.id = p.id and not u.is_anonymous
       where x.value > 0
         and not exists (select 1 from public.bots b where b.id = p.id)
         and not exists (select 1 from public.board_bans k where k.player_id = p.id)
    ),
    -- Toutes les cases, vides comprises : au changement de jour, une langue sans
    -- partie encore ne garde pas le tableau de la veille.
    built as (
      select st.stat, la.lang,
             coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.display_name, 'avatar', t.avatar, 'value', t.value)
                      order by t.value desc, t.display_name) filter (where t.rn <= 60), '[]'::jsonb) as top,
             coalesce(array_agg(t.value order by t.value desc) filter (where t.id is not null), '{}') as board_values
        from unnest(v_stats) st (stat)
        cross join unnest(array['fr', 'en', 'es', 'de', 'it', 'nl', 'pt']) la (lang)
        left join ranked t on t.stat = st.stat and t.lang = la.lang
       group by st.stat, la.lang
    )
    insert into public.board_lang_cache (stat, period, lang, top, board_values)
    select b.stat, v_period, b.lang, b.top, b.board_values from built b
    on conflict (stat, period, lang) do update
      set top = excluded.top, board_values = excluded.board_values, built_at = now()
      where board_lang_cache.top is distinct from excluded.top
         or board_lang_cache.board_values is distinct from excluded.board_values;
  end loop;
end;
$$;

-- La valeur du joueur qui demande, en direct, par ses propres lignes.
create function public.player_lang_value(p_stat text, p_since timestamptz, p_lang text, p_player uuid)
returns integer
language plpgsql stable security definer set search_path = public as $$
declare
  v_value integer;
begin
  if p_stat = 'discoveries' then
    select count(*)::integer into v_value
      from public.runs r
      join public.run_words w on w.run_id = r.id
     where r.player_id = p_player and r.created_at >= p_since
       and public.scoped_lang(w.category_id) = p_lang
       and not exists (
         select 1
           from public.run_words w2
          where w2.category_id = w.category_id
            and w2.word = w.word
            and w2.played_at < w.played_at
            and w2.played_at >= w.played_at - interval '7 days'
       );
  elsif p_stat = 'added' then
    select count(*)::integer into v_value
      from public.word_submissions s
      left join public.word_reviews v on v.category_id = s.category_id and v.word = s.word
     where s.player_id = p_player and s.status = 'accepted'
       and public.scoped_lang(s.category_id) = p_lang
       and coalesce(v.decided_at, s.created_at) >= p_since;
  else
    select (case p_stat
              when 'best' then max(r.score)
              when 'points' then sum(r.score)
              when 'runs' then count(*)
              when 'words' then sum(r.words)
              when 'combo' then max(r.best_combo)
            end)::integer into v_value
      from public.runs r
     where r.player_id = p_player and r.created_at >= p_since
       and public.run_lang(r.record, r.id) = p_lang;
  end if;
  return v_value;
end;
$$;

revoke execute on function public.run_lang(jsonb, uuid), public.lang_board_values(text[], timestamptz),
  public.refresh_lang_boards(boolean), public.player_lang_value(text, timestamptz, text, uuid)
  from public, anon, authenticated;

-- Même sortie que `leaderboard_stat` (0110), pour une langue.
create function public.leaderboard_lang_stat(p_stat text, p_period text, p_lang text)
returns table (place integer, display_name text, avatar jsonb, value integer, mine boolean, extra boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_mine integer;
  v_top jsonb;
  v_values integer[];
begin
  select c.top, c.board_values into v_top, v_values
    from public.board_lang_cache c
   where c.stat = p_stat and c.period = p_period and c.lang = p_lang;
  if v_top is null then
    return;
  end if;
  if v_me is not null and exists (select 1 from auth.users u where u.id = v_me and not u.is_anonymous) then
    v_mine := public.player_lang_value(
      p_stat, case when p_period = 'all' then '-infinity'::timestamptz else public.period_start(p_period) end, p_lang, v_me);
  end if;
  return query
  with merged as (
    select (e ->> 'id')::uuid as id, e ->> 'name' as name, e -> 'avatar' as av, (e ->> 'value')::integer as val
      from jsonb_array_elements(v_top) e
     where (e ->> 'id')::uuid is distinct from v_me
    union all
    select p.id, p.display_name, p.avatar, v_mine
      from public.profiles p
     where p.id = v_me and coalesce(v_mine, 0) > 0
  ),
  ranked as (
    select m.*, rank() over (order by m.val desc)::integer as pl,
           row_number() over (order by m.val desc, m.name) as n
      from merged m
  )
  select r.pl, r.name, r.av, r.val, coalesce(r.id = v_me, false), false
    from ranked r
   where r.n <= 50
  union all
  select 1 + (select count(*)::integer from unnest(v_values) v where v > v_mine), r.name, r.av, r.val, true, true
    from ranked r
   where r.id = v_me and r.n > 50;
end;
$$;

-- Le rang d'un invité du portail, compté sur l'appareil (`leaderboard_rank`, 0073).
create function public.leaderboard_lang_rank(p_stat text, p_period text, p_lang text, p_value integer)
returns integer
language sql stable security definer set search_path = public as $$
  select case when p_value >= 1 then
           1 + (select count(*)::integer from unnest(c.board_values) v where v > p_value)
         end
    from public.board_lang_cache c
   where c.stat = p_stat and c.period = p_period and c.lang = p_lang;
$$;

revoke execute on function public.leaderboard_lang_stat(text, text, text),
  public.leaderboard_lang_rank(text, text, text, integer) from public;
grant execute on function public.leaderboard_lang_stat(text, text, text),
  public.leaderboard_lang_rank(text, text, text, integer) to anon, authenticated;

select cron.schedule('boards-lang-cache', '2-57/5 * * * *', 'set statement_timeout = ''50s''; select public.refresh_lang_boards(false)');
select cron.schedule('boards-lang-cache-heavy', '27 * * * *', 'set statement_timeout = ''120s''; select public.refresh_lang_boards(true)');

select public.refresh_lang_boards(false);
select public.refresh_lang_boards(true);
