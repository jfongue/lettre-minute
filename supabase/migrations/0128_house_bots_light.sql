-- Les joueurs maison rallumés sans peser sur l'instance. Leurs deux tâches
-- étaient éteintes à la main depuis la nuit du 27 novembre : elles ne coûtaient
-- que 0,3 s en temps normal, mais pg_cron ne parvenait plus à les démarrer
-- (« job startup timeout », près de neuf cents fois) quand la base saturait, et
-- une fois démarrée, la mise à jour des défis a attendu ses verrous jusqu'à la
-- limite de la requête. Sans elles, un défi contre Maxitoon ou Terretciel ne
-- se clôt qu'à son expiration.
--
-- 1. La partie due d'un joueur maison se joue dans `push_tick`, qui passe déjà
--    toutes les deux minutes : une tâche de moins, donc une connexion de moins
--    à ouvrir et 720 lignes de moins par jour dans le journal de pg_cron, le
--    plus gros poste d'écriture relevé le 24 novembre (0113). Elle passe avant
--    les notifications, pour que le bilan qu'elle déclenche parte au même tour.
-- 2. Rien à jouer, le cas de presque chaque passage, se lit sur un index
--    partiel et s'arrête là. Sinon la mise à jour n'attend pas un verrou plus
--    de deux secondes : un défi occupé se joue au tour suivant, et l'échec
--    reste dans `bots_play_challenges` sans emporter les notifications.
-- 3. La partie horaire des joueurs maison (`bots_play`) a les mêmes limites.

create index if not exists challenge_players_bot_due_idx
  on public.challenge_players (bot_play_at) where played_at is null;

create or replace function public.bots_play_challenges() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_lock text := current_setting('lock_timeout');
begin
  if not exists (select 1 from public.challenge_players where played_at is null and bot_play_at <= now()) then
    return;
  end if;
  perform set_config('lock_timeout', '2s', true);
  begin
    update public.challenge_players cp
       set played_at = now()
     where cp.played_at is null
       and cp.bot_play_at <= now()
       and not public.challenge_finished(cp.challenge_id);
  exception when lock_not_available or query_canceled then
    raise warning 'bots_play_challenges: %', sqlerrm;
  end;
  perform set_config('lock_timeout', v_lock, true);
end;
$$;

revoke execute on function public.bots_play_challenges() from public, anon, authenticated;

create or replace function public.push_tick() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.bots_play_challenges();
  perform public.queue_recaps();
  perform public.queue_duel_cancels();
  perform public.kick_push();
end;
$$;

create or replace function public.bots_play() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_bot record;
  v_score integer;
  v_words integer;
  v_combo integer;
begin
  if extract(hour from now() at time zone 'Europe/Paris') between 1 and 7 then
    return;
  end if;
  perform set_config('statement_timeout', '10s', true);
  perform set_config('lock_timeout', '2s', true);

  for v_bot in select * from public.bots loop
    continue when random() >= v_bot.play_chance;

    v_score := v_bot.min_score + floor(random() * (v_bot.max_score - v_bot.min_score + 1))::integer;
    v_words := greatest(1, round(v_score / 12.0 + random() * 2 - 1)::integer);
    v_combo := least(v_words, 1 + floor(random() * 5)::integer);

    insert into public.runs (player_id, seed, score, words, best_combo, skips)
      values (v_bot.id, floor(random() * 2147483647)::bigint, v_score, v_words, v_combo,
              floor(random() * 5)::integer);

    update public.profiles
       set xp = xp + v_score,
           runs = runs + 1,
           best_score = greatest(best_score, v_score),
           words_found = words_found + v_words,
           best_combo = greatest(best_combo, v_combo),
           updated_at = now()
     where id = v_bot.id;
  end loop;
end;
$$;

revoke execute on function public.bots_play() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'house-bots-challenges') then
    perform cron.unschedule('house-bots-challenges');
  end if;
  -- Éteinte à la main : seul le vrai pg_cron connaît `active` et `alter_job`.
  if to_regprocedure('cron.alter_job(bigint,text,text,text,text,boolean)') is not null then
    perform cron.alter_job(jobid, active := true) from cron.job where jobname = 'house-bots';
  end if;
end $$;
