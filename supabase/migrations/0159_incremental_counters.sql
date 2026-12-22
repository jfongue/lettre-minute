-- Deux relevés horaires de moins sur l'instance Micro (1 Go), qui vit en
-- swap : 1,7 Go de mémoire engagée, 400 à 600 Mo de swap en permanence
-- (mesuré le 17 décembre 2026). Faute de cache, tout ce qui relit une table
-- entière la lit sur le disque, et le budget d'entrées-sorties y passe : le
-- 17 décembre, `refresh_discoveries` a démarré à 12:41 UTC et tenu 45 s,
-- les checkpoints ont mis 60 à 75 s pour écrire 600 pages, puis l'API a
-- répondu en 504 de 12:45 à 13:10. Sur vingt-quatre heures, auto_explain a
-- noté 18 passages de `refresh_discoveries` au-delà de 15 s (médiane 20 s,
-- jusqu'à 54 s) et `refresh_word_popularity`, un simple `count(*)` des
-- parties, à 16 et 22 s.
--
-- 1. `discoveries_all` suit chaque insertion de `run_words` : un mot que
--    personne n'a joué dans la catégorie pendant les sept jours qui précèdent
--    sa partie ajoute une découverte au joueur, ce que l'index
--    `(category_id, word, played_at)` (0153) dit sans relire la table. Une
--    partie supprimée ou passée à un autre compte (fusion, 0133) fait
--    recompter les joueurs qu'elle touche. Restent approchés jusqu'au
--    recomptage de la nuit : une partie arrivée en retard (0112), datée avant
--    un mot déjà joué, qui lui retire sa découverte, et deux parties qui
--    jouent le même mot neuf au même instant. Le recomptage complet passe
--    d'horaire à quotidien, à l'heure creuse.
-- 2. `word_popularity_total.runs` suit les insertions et suppressions de
--    `runs` ; le passage horaire qui recomptait toutes les parties devient un
--    recalage quotidien.
--
-- Rien de ce qu'un client lit ne change de forme. `refresh_boards` et
-- `leaderboard_values` ne sont pas touchés (0158 les réécrit).

-- ----------------------------------------------------------- discoveries --

-- Les découvertes de toujours d'un joueur, comptées dans l'index de 0153.
create function public.discoveries_of(p_player uuid) returns integer
language sql stable security definer set search_path = public as $$
  select count(*)::integer
    from public.runs r
    join public.run_words w on w.run_id = r.id
   where r.player_id = p_player
     and not exists (
       select 1
         from public.run_words w2
        where w2.category_id = w.category_id
          and w2.word = w.word
          and w2.played_at < w.played_at
          and w2.played_at >= w.played_at - interval '7 days'
     );
$$;
revoke execute on function public.discoveries_of(uuid) from public, anon, authenticated;

create function public.discoveries_recount(p_players uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  -- Dans l'ordre des joueurs : deux recomptages concurrents prennent leurs
  -- verrous dans le même ordre.
  insert into public.discoveries_all (player_id, value)
  select p, public.discoveries_of(p)
    from (select distinct unnest(p_players) as p) d
   where p is not null
   order by p
  on conflict (player_id) do update set value = excluded.value, built_at = now();
  delete from public.discoveries_all where player_id = any (p_players) and value = 0;
end;
$$;
revoke execute on function public.discoveries_recount(uuid[]) from public, anon, authenticated;

create function public.run_words_discoveries_added() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.discoveries_all (player_id, value)
  select r.player_id, count(*)::integer
    from added a
    join public.runs r on r.id = a.run_id
   where not exists (
     select 1
       from public.run_words w2
      where w2.category_id = a.category_id
        and w2.word = a.word
        and w2.played_at < a.played_at
        and w2.played_at >= a.played_at - interval '7 days'
   )
   group by r.player_id
   order by r.player_id
  on conflict (player_id) do update
    set value = discoveries_all.value + excluded.value, built_at = now();
  return null;
end;
$$;
revoke execute on function public.run_words_discoveries_added() from public, anon, authenticated;
create trigger run_words_discoveries_added after insert on public.run_words
  referencing new table as added for each statement execute function public.run_words_discoveries_added();

-- Une partie supprimée emporte ses mots (cascade), une partie fusionnée
-- change de joueur : les deux joueurs se recomptent.
create function public.runs_discoveries_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.discoveries_recount(array(select distinct o.player_id from removed o));
  return null;
end;
$$;
create function public.runs_discoveries_moved() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.discoveries_recount(array(
    select o.player_id from moved_from o join moved_to n on n.id = o.id where o.player_id <> n.player_id
    union
    select n.player_id from moved_from o join moved_to n on n.id = o.id where o.player_id <> n.player_id));
  return null;
end;
$$;
revoke execute on function public.runs_discoveries_removed() from public, anon, authenticated;
revoke execute on function public.runs_discoveries_moved() from public, anon, authenticated;
create trigger runs_discoveries_removed after delete on public.runs
  referencing old table as removed for each statement execute function public.runs_discoveries_removed();
-- Sur toute mise à jour : une table de transition n'accepte pas de liste de
-- colonnes. La fonction ne garde que les parties qui ont changé de joueur.
create trigger runs_discoveries_moved after update on public.runs
  referencing old table as moved_from new table as moved_to
  for each statement execute function public.runs_discoveries_moved();

-- Le recomptage complet (0107) reste, une fois par nuit : il corrige ce que
-- les déclencheurs laissent approché.
select cron.schedule('discoveries-all', '41 2 * * *', 'set statement_timeout = ''120s''; select public.refresh_discoveries()');

-- ------------------------------------------------------- word popularity --

create function public.runs_total_added() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.word_popularity_total set runs = runs + (select count(*) from added) where id;
  return null;
end;
$$;
create function public.runs_total_removed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.word_popularity_total set runs = greatest(runs - (select count(*) from removed), 0) where id;
  return null;
end;
$$;
revoke execute on function public.runs_total_added() from public, anon, authenticated;
revoke execute on function public.runs_total_removed() from public, anon, authenticated;
create trigger runs_total_added after insert on public.runs
  referencing new table as added for each statement execute function public.runs_total_added();
create trigger runs_total_removed after delete on public.runs
  referencing old table as removed for each statement execute function public.runs_total_removed();

select cron.schedule('word-popularity', '23 2 * * *', 'set statement_timeout = ''120s''; select public.refresh_word_popularity()');

-- Les deux compteurs partent de leur valeur exacte.
select public.refresh_word_popularity();
select public.refresh_discoveries();
