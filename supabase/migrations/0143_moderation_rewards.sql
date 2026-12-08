-- La modération récompense l'accord avec le verdict, jamais le volume.
--
-- Jusqu'ici, le seul compteur d'un modérateur était le nombre de sessions
-- (`moderation_sessions`, 0068), qui paie autant cinq glissements bâclés que
-- cinq réfléchis. Désormais, quand un mot est tranché, chaque vote « correct »
-- ou « incorrect » qui allait dans son sens rapporte de l'XP — ajouter ou
-- refuser, à égalité : le score d'exigence (0116), qui pèse plus lourd un
-- refus partagé, n'entre pas ici, sans quoi on fabriquerait des refuseurs. Un
-- « je ne sais pas » ne rapporte ni ne coûte : c'est l'honnêteté qu'on garde.
--
-- La récompense arrive après coup, et un plafond par jour de Paris (compté sur
-- le jour du vote, pas du verdict) retire l'intérêt d'enchaîner les sessions.
-- L'XP du profil s'écrit depuis l'appareil (`pushProfile`) : le serveur ne la
-- verse donc pas, il la tient à réclamer (`claim_moderation_rewards`), et
-- l'appareil l'ajoute à son profil en même temps qu'il en montre le bilan.
--
-- Le classement de modération (même identifiant `moderation`) compte ces votes
-- confirmés au lieu des sessions, sans les modérateurs dont la voix ne pèse
-- plus qu'une demie (`lax_moderator`).

insert into public.game_config (key, value, min, max, note) values
  ('moderation.xpPerVerdict', 10, 0, 200, 'Modération : XP d’un vote que le verdict final confirme'),
  ('moderation.rewardedPerDay', 15, 0, 200, 'Modération : votes récompensés au plus par jour de Paris (jour du vote)');

create table public.moderation_rewards (
  id bigserial primary key,
  moderator_id uuid not null references public.profiles on delete cascade,
  review_id uuid not null references public.word_reviews on delete cascade,
  agreed boolean not null,
  xp integer not null check (xp >= 0),
  voted_at timestamptz not null,
  settled_at timestamptz not null default now(),
  claimed_at timestamptz,
  unique (review_id, moderator_id)
);

create index moderation_rewards_unclaimed on public.moderation_rewards (moderator_id) where claimed_at is null;
create index moderation_rewards_agreed_at on public.moderation_rewards (settled_at) where agreed;

alter table public.moderation_rewards enable row level security;

-- Les votes tranchés d'une revue qui vient de se régler, chacun avec son XP.
-- Appelée par `settle_review` une fois le statut écrit.
create function public.reward_review_votes(p_review uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_per integer := public.game_config_value('moderation.xpPerVerdict', 10)::integer;
  v_cap integer := public.game_config_value('moderation.rewardedPerDay', 15)::integer;
  v_vote record;
  v_agreed boolean;
  v_day_start timestamptz;
  v_paid integer;
begin
  for v_vote in
    select v.moderator_id, v.verdict, v.created_at
      from public.moderation_votes v
     where v.review_id = p_review and v.verdict in ('correct', 'incorrect')
  loop
    v_agreed := (v_vote.verdict = 'correct') = (p_status = 'accepted');
    v_paid := 0;
    if v_agreed then
      v_day_start := date_trunc('day', v_vote.created_at at time zone 'Europe/Paris') at time zone 'Europe/Paris';
      select count(*) into v_paid
        from public.moderation_rewards r
       where r.moderator_id = v_vote.moderator_id and r.xp > 0
         and r.voted_at >= v_day_start and r.voted_at < v_day_start + interval '1 day';
    end if;
    insert into public.moderation_rewards (moderator_id, review_id, agreed, xp, voted_at)
    values (v_vote.moderator_id, p_review, v_agreed,
            case when v_agreed and v_paid < v_cap then v_per else 0 end, v_vote.created_at)
    on conflict (review_id, moderator_id) do nothing;
  end loop;
end;
$$;

revoke execute on function public.reward_review_votes(uuid, text) from public, anon, authenticated;

-- Corps de 0132, plus les récompenses une fois le mot tranché.
create or replace function public.settle_review(p_review uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_review public.word_reviews;
  v_yes numeric;
  v_no numeric;
  v_unsure integer;
  v_voters integer;
  v_super_correct boolean;
  v_super_incorrect boolean;
  v_base integer;
  v_yes_needed integer;
  v_no_needed numeric;
  v_status text;
  v_voter uuid;
begin
  select * into v_review from public.word_reviews where id = p_review for update;
  if v_review.status <> 'pending' then
    return v_review.status;
  end if;

  select
    coalesce(sum(case when verdict = 'correct' then weight else 0 end), 0),
    coalesce(sum(case when verdict = 'incorrect' then weight else 0 end), 0),
    count(*) filter (where verdict = 'unsure'),
    count(distinct moderator_id),
    coalesce(bool_or(verdict = 'correct' and weight = 2), false),
    coalesce(bool_or(verdict = 'incorrect' and weight = 2), false)
  into v_yes, v_no, v_unsure, v_voters, v_super_correct, v_super_incorrect
  from (
    select verdict, moderator_id,
           case when public.is_super_moderator(moderator_id) then 2
                when verdict = 'correct' and public.lax_moderator(moderator_id) then 0.5
                else 1 end as weight
    from public.moderation_votes
    where review_id = p_review
  ) votes;

  -- Le stock se lit revue comprise : le mot qu'on juge attend encore.
  v_base := public.stock_yes_needed(public.category_lang(v_review.category_id));
  if public.thin_language(v_review.category_id) then
    v_base := least(v_base, 2);
  end if;
  v_yes_needed := least(v_base + case when v_review.respelled then 1 else 0 end + 2 * v_unsure, 15);
  v_no_needed := least(2 + 0.5 * v_unsure, 7);

  if (v_review.special and v_super_correct)
     or (not v_review.special and v_yes >= v_yes_needed and v_voters >= 2) then
    v_status := 'accepted';
    update public.word_reviews set status = 'accepted', decided_at = now() where id = p_review;
    if v_review.kind = 'add' then
      perform public.accept_word(v_review.category_id, v_review.word);
    else
      -- Un mot de la communauté vit dans `dictionary_words`, que l'app recharge à
      -- chaque lancement : sans ce retrait, il restait jouable après son ban,
      -- comme le retrait d'office (`force_ban`, 0059) le fait déjà.
      delete from public.dictionary_words d
      where d.category_id = v_review.category_id
        and d.word = case when position(':' in v_review.category_id) > 0
                          then split_part(v_review.category_id, ':', 1) || ':' || v_review.word
                          else v_review.word end;
    end if;
  elsif (v_review.special and v_super_incorrect) or (not v_review.special and v_no >= v_no_needed) then
    v_status := 'rejected';
    update public.word_reviews set status = 'rejected', decided_at = now() where id = p_review;
    if v_review.kind = 'add' then
      perform public.reject_word(v_review.category_id, v_review.word);
    end if;
  else
    return case when v_review.special then 'special' else 'pending' end;
  end if;

  perform public.reward_review_votes(p_review, v_status);
  for v_voter in select moderator_id from public.moderation_votes where review_id = p_review loop
    perform public.refresh_moderator_score(v_voter);
  end loop;
  return v_status;
end;
$$;

-- Le bilan de ce qui s'est tranché depuis la dernière visite, marqué réclamé
-- d'un même geste : l'appareil ajoute `xp` à son profil. Une réponse perdue en
-- route perd cette XP, jamais ne la double.
create function public.claim_moderation_rewards() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_settled integer;
  v_agreed integer;
  v_xp integer;
begin
  if auth.uid() is null then
    return jsonb_build_object('settled', 0, 'agreed', 0, 'xp', 0);
  end if;
  with claimed as (
    update public.moderation_rewards
       set claimed_at = now()
     where moderator_id = auth.uid() and claimed_at is null
    returning agreed, xp
  )
  select count(*)::integer, (count(*) filter (where agreed))::integer, coalesce(sum(xp), 0)::integer
    into v_settled, v_agreed, v_xp
    from claimed;
  return jsonb_build_object('settled', v_settled, 'agreed', v_agreed, 'xp', v_xp);
end;
$$;

revoke execute on function public.claim_moderation_rewards() from public, anon;
grant execute on function public.claim_moderation_rewards() to authenticated;

-- ------------------------------------------------------------- classement --

-- Corps de 0107 ; seule la mesure `moderation` change.
create or replace function public.leaderboard_values(p_stat text, p_since timestamptz)
returns table (player_id uuid, value integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_stat = 'discoveries' then
    if p_since = '-infinity'::timestamptz then
      return query select c.player_id, c.value from public.discoveries_all c;
    else
      return query select d.player_id, d.value from public.discoveries_since(p_since) d;
    end if;
  elsif p_stat = 'added' then
    return query
    select s.player_id, count(*)::integer
    from public.word_submissions s
    left join public.word_reviews v on v.category_id = s.category_id and v.word = s.word
    where s.status = 'accepted'
      and coalesce(v.decided_at, s.created_at) >= p_since
      and not exists (select 1 from public.bots b where b.id = s.player_id)
    group by s.player_id;
  elsif p_stat = 'moderation' then
    return query
    select r.moderator_id, count(*)::integer
    from public.moderation_rewards r
    where r.agreed and r.settled_at >= p_since
      and not public.lax_moderator(r.moderator_id)
    group by r.moderator_id;
  else
    return query
    select r.player_id,
      (case p_stat
        when 'best' then max(r.score)
        when 'points' then sum(r.score)
        when 'runs' then count(*)
        when 'words' then sum(r.words)
        when 'combo' then max(r.best_combo)
      end)::integer
    from public.runs r
    where r.created_at >= p_since
      and not exists (select 1 from public.bots b where b.id = r.player_id)
    group by r.player_id;
  end if;
end;
$$;
revoke execute on function public.leaderboard_values(text, timestamptz) from public, anon, authenticated;

-- Corps de 0110 ; seule la mesure `moderation` change.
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
             join public.runs r2 on r2.id = w2.run_id
            where w2.category_id = w.category_id
              and w2.word = w.word
              and r2.created_at < r.created_at
              and r2.created_at >= r.created_at - interval '7 days'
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

-- Le cache se refait au prochain passage ; autant le vider de l'ancienne mesure.
delete from public.board_cache where stat = 'moderation';
