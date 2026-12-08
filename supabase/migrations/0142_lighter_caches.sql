-- Deux lectures qui recomptaient toute la base pour presque rien.
--
-- 1. Le passage de cinq minutes de `refresh_boards` (0110) recalculait aussi
--    les classements « depuis toujours », qui relisent chaque partie jamais
--    jouée : mesurés le 8 décembre 2026, de dix à trente secondes à eux seuls,
--    contre moins de deux pour le jour et la semaine. Ils passent au passage
--    horaire, avec les découvertes de la semaine ; la ligne du joueur qui lit,
--    elle, reste comptée en direct (`player_board_value`).
-- 2. `word_popularity` agrégeait tout `run_words` à chaque lancement de l'app
--    (quatre secondes l'appel), et le client n'en gardait que 5 000 lignes sans
--    ordre, toutes langues mêlées : un peu plus de la moitié des mots fréquents
--    du français. La vue lit désormais un cache refait toutes les heures, avec
--    la langue de chaque mot, que le client filtre ; ses trois premières
--    colonnes restent celles d'avant pour les versions livrées.

create or replace function public.refresh_boards(p_heavy boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_stat text;
  v_period text;
  v_top jsonb;
  v_values integer[];
begin
  if not pg_try_advisory_xact_lock(hashtext('refresh_boards'), case when p_heavy then 1 else 0 end) then
    return;
  end if;
  foreach v_stat in array array['best', 'points', 'runs', 'words', 'discoveries', 'combo', 'added', 'moderation'] loop
    foreach v_period in array array['day', 'week', 'all'] loop
      -- À l'heure : les découvertes du jour et de la semaine, qui relisent quinze
      -- jours de mots, et tout ce qui se compte depuis toujours, qui relit toutes
      -- les parties ; les découvertes de toujours viennent de `discoveries_all`.
      continue when ((v_period = 'all') <> (v_stat = 'discoveries')) <> p_heavy;
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.display_name, 'avatar', t.avatar, 'value', t.value)
               order by t.value desc, t.display_name) filter (where t.rn <= 60), '[]'::jsonb),
             coalesce(array_agg(t.value order by t.value desc), '{}')
        into v_top, v_values
        from (
          select p.id, p.display_name, p.avatar, x.value,
                 row_number() over (order by x.value desc, p.display_name) as rn
            from public.leaderboard_values(
              v_stat,
              case when v_period = 'all' then '-infinity'::timestamptz else public.period_start(v_period) end
            ) x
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

create table public.word_popularity_cache (
  word text primary key,
  lang text not null,
  share double precision not null,
  uses integer not null
);
create index word_popularity_cache_lang_idx on public.word_popularity_cache (lang);
alter table public.word_popularity_cache enable row level security;
create policy word_popularity_cache_read on public.word_popularity_cache for select to authenticated using (true);

create function public.refresh_word_popularity() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not pg_try_advisory_xact_lock(hashtext('refresh_word_popularity')) then
    return;
  end if;
  delete from public.word_popularity_cache where true;
  insert into public.word_popularity_cache (word, lang, share, uses)
  select r.word, public.category_lang(r.word), r.share, r.uses from public.word_popularity_rows() r;
end;
$$;

revoke execute on function public.refresh_word_popularity() from public, anon, authenticated;
-- Plus aucun client ne doit pouvoir relancer l'agrégation entière.
revoke execute on function public.word_popularity_rows() from authenticated;

create or replace view public.word_popularity
with (security_invoker = true) as
select c.word, c.share, c.uses, c.lang from public.word_popularity_cache c;

select public.refresh_word_popularity();
select cron.schedule('word-popularity', '23 * * * *', 'set statement_timeout = ''120s''; select public.refresh_word_popularity()');
