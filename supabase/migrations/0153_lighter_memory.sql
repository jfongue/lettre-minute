-- La base (instance Micro, 1 Go) tenait sa mémoire au plafond et a redémarré
-- le 11 décembre 2026 à 04:10 UTC. Trois lectures y pesaient le plus :
--
-- 1. La ligne « Moi » du classement des découvertes (`player_board_value`,
--    lue à chaque `leaderboard_board('discoveries')`) cherchait, pour chaque mot
--    joué dans la semaine, toutes les parties qui l'avaient déjà joué, puis
--    leur date dans `runs` : 80 000 lectures de `runs` et 2 à 6 s par appel
--    pour un joueur assidu. `run_words.played_at` recopie désormais la date de
--    sa partie (posée par le serveur, jamais par le client), et l'index
--    `(category_id, word)` la porte en troisième colonne : la même question se
--    règle dans l'index seul. `discoveries_since`, que refont les passages
--    horaires, ne trie plus que `run_words`.
-- 2. `refresh_word_popularity` recomptait chaque heure tous les mots joués
--    (26 s, jusqu'à 108 s). Les compteurs de `word_popularity_cache` suivent
--    maintenant chaque insertion et chaque suppression de `run_words` ; le
--    passage horaire ne recompte plus que le nombre de parties, dont la vue
--    tire la part de chaque mot. Les colonnes de la vue ne changent pas.
-- 3. `refresh_boards` relisait les parties de la période une fois par
--    statistique : meilleure partie, points, parties, mots et combo se
--    comptent maintenant en un seul passage.

-- ------------------------------------------------------------- played_at --

alter table public.run_words add column played_at timestamptz;
update public.run_words w set played_at = r.created_at from public.runs r where r.id = w.run_id;
alter table public.run_words alter column played_at set not null;

create function public.run_words_played_at() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select r.created_at into new.played_at from public.runs r where r.id = new.run_id;
  return new;
end;
$$;
revoke execute on function public.run_words_played_at() from public, anon, authenticated;
create trigger run_words_played_at before insert on public.run_words
  for each row execute function public.run_words_played_at();

drop index public.run_words_category_word_idx;
create index run_words_category_word_idx on public.run_words (category_id, word, played_at);

create or replace function public.discoveries_since(p_since timestamptz)
returns table (player_id uuid, value integer)
language sql stable security definer set search_path = public as $$
  with seen as (
    select w.run_id, w.played_at,
      lag(w.played_at) over (partition by w.category_id, w.word order by w.played_at) as prev
    from public.run_words w
    where w.played_at >= p_since - interval '7 days'
  )
  select r.player_id, count(*)::integer
  from seen s
  join public.runs r on r.id = s.run_id
  where s.played_at >= p_since
    and (s.prev is null or s.prev < s.played_at - interval '7 days')
  group by r.player_id;
$$;

-- Corps de 0143, seule la branche des découvertes du jour et de la semaine change.
create or replace function public.player_board_value(p_stat text, p_since timestamptz, p_player uuid)
returns integer
language plpgsql stable security definer set search_path = public as $$
declare
  v_value integer;
begin
  if p_player is null then
    return null;
  end if;
  if p_stat = 'discoveries' then
    if p_since = '-infinity'::timestamptz then
      select d.value into v_value from public.discoveries_all d where d.player_id = p_player;
    else
      select count(*)::integer into v_value
        from public.runs r
        join public.run_words w on w.run_id = r.id
       where r.player_id = p_player and r.created_at >= p_since
         and not exists (
           select 1
             from public.run_words w2
            where w2.category_id = w.category_id
              and w2.word = w.word
              and w2.played_at < w.played_at
              and w2.played_at >= w.played_at - interval '7 days'
         );
    end if;
  elsif p_stat = 'added' then
    select count(*)::integer into v_value
      from public.word_submissions s
      left join public.word_reviews v on v.category_id = s.category_id and v.word = s.word
     where s.player_id = p_player and s.status = 'accepted'
       and coalesce(v.decided_at, s.created_at) >= p_since;
  elsif p_stat = 'moderation' then
    if not public.lax_moderator(p_player) then
      select count(*)::integer into v_value
        from public.moderation_rewards r
       where r.moderator_id = p_player and r.agreed and r.settled_at >= p_since;
    end if;
  else
    select (case p_stat
              when 'best' then max(r.score)
              when 'points' then sum(r.score)
              when 'runs' then count(*)
              when 'words' then sum(r.words)
              when 'combo' then max(r.best_combo)
            end)::integer into v_value
      from public.runs r
     where r.player_id = p_player and r.created_at >= p_since;
  end if;
  return v_value;
end;
$$;
revoke execute on function public.player_board_value(text, timestamptz, uuid) from public, anon, authenticated;

-- ------------------------------------------------------- word popularity --

create table public.word_popularity_total (
  id boolean primary key default true check (id),
  runs integer not null default 0
);
alter table public.word_popularity_total enable row level security;
create policy word_popularity_total_read on public.word_popularity_total for select to authenticated using (true);
insert into public.word_popularity_total (runs) select count(*) from public.runs;

-- Un mot ne compte qu'une fois par partie (clé primaire de `run_words`) : ses
-- usages sont donc aussi le nombre de parties qui l'ont joué.
create or replace view public.word_popularity
with (security_invoker = true) as
select c.word, c.uses::double precision / greatest(t.runs, 1) as share, c.uses, c.lang
  from public.word_popularity_cache c
  cross join public.word_popularity_total t
 where c.uses >= 3;

alter table public.word_popularity_cache drop column share;
drop index public.word_popularity_cache_lang_idx;
create index word_popularity_cache_lang_idx on public.word_popularity_cache (lang, word);

delete from public.word_popularity_cache where true;
insert into public.word_popularity_cache (word, lang, uses)
select w.word, public.category_lang(w.word), count(*)::integer from public.run_words w group by w.word;

-- Les mots dans l'ordre : deux parties qui partagent des mots prennent leurs
-- verrous dans le même ordre, sans s'interbloquer.
create function public.word_uses_added() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.word_popularity_cache (word, lang, uses)
  select a.word, public.category_lang(a.word), count(*)::integer from added a group by a.word order by a.word
  on conflict (word) do update set uses = word_popularity_cache.uses + excluded.uses;
  return null;
end;
$$;
create function public.word_uses_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.word_popularity_cache c set uses = c.uses - d.n
    from (select r.word, count(*)::integer as n from removed r group by r.word) d
   where c.word = d.word;
  delete from public.word_popularity_cache c where c.uses <= 0 and c.word in (select r.word from removed r);
  return null;
end;
$$;
revoke execute on function public.word_uses_added() from public, anon, authenticated;
revoke execute on function public.word_uses_removed() from public, anon, authenticated;
create trigger run_words_uses_added after insert on public.run_words
  referencing new table as added for each statement execute function public.word_uses_added();
create trigger run_words_uses_removed after delete on public.run_words
  referencing old table as removed for each statement execute function public.word_uses_removed();

create or replace function public.refresh_word_popularity() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.word_popularity_total set runs = (select count(*) from public.runs) where id;
end;
$$;
revoke execute on function public.refresh_word_popularity() from public, anon, authenticated;

-- --------------------------------------------------------- refresh_boards --

-- Corps de 0142 ; les cinq statistiques tirées de `runs` se comptent en un
-- passage par période, les trois autres comme avant.
create or replace function public.refresh_boards(p_heavy boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_stat text;
  v_period text;
  v_since timestamptz;
  v_top jsonb;
  v_values integer[];
begin
  if not pg_try_advisory_xact_lock(hashtext('refresh_boards'), case when p_heavy then 1 else 0 end) then
    return;
  end if;
  foreach v_period in array array['day', 'week', 'all'] loop
    v_since := case when v_period = 'all' then '-infinity'::timestamptz else public.period_start(v_period) end;
    -- À l'heure : tout ce qui se compte depuis toujours, qui relit toutes les
    -- parties ; toutes les cinq minutes, le jour et la semaine.
    if (v_period = 'all') = p_heavy then
      with agg as (
        select r.player_id,
               max(r.score)::bigint as best, sum(r.score)::bigint as points, count(*)::bigint as runs,
               sum(r.words)::bigint as words, max(r.best_combo)::bigint as combo
          from public.runs r
         where r.created_at >= v_since
           and not exists (select 1 from public.bots b where b.id = r.player_id)
         group by r.player_id
      ),
      ranked as (
        select s.stat, p.id, p.display_name, p.avatar, s.value::integer as value,
               row_number() over (partition by s.stat order by s.value desc, p.display_name) as rn
          from agg a
          join public.profiles p on p.id = a.player_id
          join auth.users u on u.id = p.id and not u.is_anonymous
          cross join lateral (values ('best', a.best), ('points', a.points), ('runs', a.runs),
                                     ('words', a.words), ('combo', a.combo)) s (stat, value)
         where s.value > 0
      ),
      built as (
        select st.stat,
               coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.display_name, 'avatar', t.avatar, 'value', t.value)
                        order by t.value desc, t.display_name) filter (where t.rn <= 60), '[]'::jsonb) as top,
               coalesce(array_agg(t.value order by t.value desc) filter (where t.id is not null), '{}') as board_values
          from unnest(array['best', 'points', 'runs', 'words', 'combo']) st (stat)
          left join ranked t on t.stat = st.stat
         group by st.stat
      )
      insert into public.board_cache (stat, period, top, board_values)
      select b.stat, v_period, b.top, b.board_values from built b
      on conflict (stat, period) do update
        set top = excluded.top, board_values = excluded.board_values, built_at = now()
        where board_cache.top is distinct from excluded.top
           or board_cache.board_values is distinct from excluded.board_values;
    end if;
    foreach v_stat in array array['discoveries', 'added', 'moderation'] loop
      -- Les découvertes du jour et de la semaine relisent quinze jours de mots :
      -- à l'heure ; celles de toujours viennent de `discoveries_all`.
      continue when ((v_period = 'all') <> (v_stat = 'discoveries')) <> p_heavy;
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.display_name, 'avatar', t.avatar, 'value', t.value)
               order by t.value desc, t.display_name) filter (where t.rn <= 60), '[]'::jsonb),
             coalesce(array_agg(t.value order by t.value desc), '{}')
        into v_top, v_values
        from (
          select p.id, p.display_name, p.avatar, x.value,
                 row_number() over (order by x.value desc, p.display_name) as rn
            from public.leaderboard_values(v_stat, v_since) x
            join public.profiles p on p.id = x.player_id
            join auth.users u on u.id = p.id and not u.is_anonymous
           where x.value > 0
        ) t;
      insert into public.board_cache (stat, period, top, board_values)
      values (v_stat, v_period, v_top, v_values)
      on conflict (stat, period) do update
        set top = excluded.top, board_values = excluded.board_values, built_at = now()
        where board_cache.top is distinct from excluded.top
           or board_cache.board_values is distinct from excluded.board_values;
    end loop;
  end loop;
end;
$$;
revoke execute on function public.refresh_boards(boolean) from public, anon, authenticated;
