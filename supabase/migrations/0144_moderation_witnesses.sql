-- Des cartes témoins dans les sessions de modération, sans le dire.
--
-- Le score d'un modérateur (0116) n'apprend rien tant que ses mots ne sont pas
-- tranchés, ce qui prend des jours : un juge qui glisse au hasard garde une
-- voix pleine longtemps. Environ une carte sur dix est donc un mot que la file
-- a déjà tranché à l'unanimité — au moins deux voix décisives, aucune contre,
-- aucun doute, il y a plus d'un jour : la vérité même que le score et les
-- récompenses lisent —, servi comme les autres. Le vote qu'il
-- reçoit ne touche pas au mot : il nourrit le score tout de suite, et avec lui
-- le poids du vote (`lax_moderator`) et l'offre de super modérateur. Un mot
-- accepté et un mot refusé ont autant de chances d'être tirés : glisser
-- toujours du même côté ne passe pas. Aucune XP, aucun classement : ce n'est
-- pas un verdict.
--
-- La carte n'est jamais reconnaissable à l'écran : ni raisons des votes
-- passés, ni correction d'orthographe, ni amis.

create table public.moderation_witnesses (
  moderator_id uuid not null references public.profiles on delete cascade,
  review_id uuid not null references public.word_reviews on delete cascade,
  verdict text not null check (verdict in ('correct', 'unsure', 'incorrect')),
  agreed boolean,
  voted_at timestamptz not null default now(),
  primary key (moderator_id, review_id)
);

alter table public.moderation_witnesses enable row level security;

-- Voix réelles entre deux témoins.
insert into public.game_config (key, value, min, max, note) values
  ('moderation.witnessEvery', 9, 1, 100, 'Modération : votes réels avant une carte témoin');

-- Un mot que la file a tranché sans un doute ni une voix contre.
create function public.witness_candidate(p_review uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.word_reviews r
     where r.id = p_review
       and r.status in ('accepted', 'rejected')
       and not r.special and not r.respelled
       and r.decided_at < now() - interval '1 day'
       and (select count(*) from public.moderation_votes v
             where v.review_id = r.id
               and v.verdict = case when r.status = 'accepted' then 'correct' else 'incorrect' end) >= 2
       and not exists (select 1 from public.moderation_votes v
                        where v.review_id = r.id
                          and v.verdict <> case when r.status = 'accepted' then 'correct' else 'incorrect' end)
  )
$$;

revoke execute on function public.witness_candidate(uuid) from public, anon, authenticated;

-- Zéro ou une carte, de la forme de `moderation_queue` : due quand le
-- modérateur a rendu assez de voix réelles depuis son dernier témoin.
create function public.moderation_witness(p_lang text)
returns table (id uuid, category_id text, word text, display text, proposals integer, special boolean, note text,
               can_respell boolean, friends text[], kind text, reasons jsonb)
language plpgsql volatile security definer set search_path = public as $$
declare
  v_last timestamptz;
  v_status text := case when random() < 0.5 then 'accepted' else 'rejected' end;
begin
  if not public.is_moderator() then
    return;
  end if;
  select max(w.voted_at) into v_last from public.moderation_witnesses w where w.moderator_id = auth.uid();
  if (select count(*) from public.moderation_votes v
       where v.moderator_id = auth.uid() and v.created_at > coalesce(v_last, '-infinity'))
     < public.game_config_value('moderation.witnessEvery', 9) then
    return;
  end if;

  return query
  select r.id, r.category_id, r.word, r.display,
         case when r.kind = 'ban'
              then (select count(*)::integer from public.moderation_votes v
                     where v.review_id = r.id and v.verdict = 'correct')
              else greatest(1, (select count(*)::integer from public.word_submissions s
                                 where s.category_id = r.category_id and s.word = r.word)) end,
         false, null::text, false, '{}'::text[], r.kind, '[]'::jsonb
    from public.word_reviews r
   where r.status in ('accepted', 'rejected')
     and r.decided_at < now() - interval '1 day'
     and case when p_lang = 'fr' then position(':' in r.category_id) = 0
              else r.category_id like p_lang || ':%' end
     and not exists (select 1 from public.moderation_votes v
                      where v.review_id = r.id and v.moderator_id = auth.uid())
     and not exists (select 1 from public.moderation_witnesses w
                      where w.review_id = r.id and w.moderator_id = auth.uid())
     and not exists (select 1 from public.word_submissions s
                      where s.category_id = r.category_id and s.word = r.word and s.player_id = auth.uid())
     and public.witness_candidate(r.id)
   -- Le statut tiré d'abord, l'autre s'il n'en reste aucun.
   order by (r.status = v_status) desc, random()
   limit 1;
end;
$$;

revoke execute on function public.moderation_witness(text) from public, anon;
grant execute on function public.moderation_witness(text) to authenticated;

-- Le vote sur un témoin : rien ne bouge sur le mot, le score se recalcule.
-- La réponse est celle d'un vote ordinaire qui ne tranche pas.
create function public.cast_witness_vote(p_review uuid, p_verdict text) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
begin
  if not public.is_moderator() or p_verdict is null or p_verdict not in ('correct', 'unsure', 'incorrect')
     or not public.witness_candidate(p_review)
     or exists (select 1 from public.moderation_votes v where v.review_id = p_review and v.moderator_id = auth.uid())
     or exists (select 1 from public.word_reviews r
                  join public.word_submissions s on s.category_id = r.category_id and s.word = r.word
                 where r.id = p_review and s.player_id = auth.uid()) then
    return 'gone';
  end if;
  select status into v_status from public.word_reviews where id = p_review;
  insert into public.moderation_witnesses (moderator_id, review_id, verdict, agreed)
  values (auth.uid(), p_review, p_verdict,
          case when p_verdict = 'unsure' then null else (p_verdict = 'correct') = (v_status = 'accepted') end)
  on conflict do nothing;
  perform public.refresh_moderator_score(auth.uid());
  return 'pending';
end;
$$;

revoke execute on function public.cast_witness_vote(uuid, text) from public, anon;
grant execute on function public.cast_witness_vote(uuid, text) to authenticated;

-- Corps de 0116, plus les témoins : un accord vaut un, un désaccord un, quel
-- que soit le sens — un témoin ne doit pas pousser à refuser.
create or replace function public.refresh_moderator_score(p_moderator uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_for numeric;
  v_against numeric;
  v_judged integer;
begin
  select
    coalesce(sum(case
      when r.kind = 'add' and v.verdict = 'incorrect' and r.status = 'rejected' then 2
      when v.verdict = 'correct' and r.status = 'accepted' then 1
      when r.kind = 'ban' and v.verdict = 'incorrect' and r.status = 'rejected' then 1
      else 0 end), 0),
    coalesce(sum(case
      when r.kind = 'add' and v.verdict = 'correct' and r.status = 'rejected' then 2
      when v.verdict = 'incorrect' and r.status = 'accepted' then 1
      when r.kind = 'ban' and v.verdict = 'correct' and r.status = 'rejected' then 1
      else 0 end), 0),
    count(*)::integer
  into v_for, v_against, v_judged
  from public.moderation_votes v
  join public.word_reviews r on r.id = v.review_id
  where v.moderator_id = p_moderator
    and v.verdict in ('correct', 'incorrect')
    and r.status in ('accepted', 'rejected');

  select v_for + count(*) filter (where w.agreed),
         v_against + count(*) filter (where not w.agreed),
         v_judged + count(*)::integer
    into v_for, v_against, v_judged
    from public.moderation_witnesses w
   where w.moderator_id = p_moderator and w.agreed is not null;

  update public.moderators
     set judged = v_judged,
         score = case when v_for + v_against > 0 then round(100 * v_for / (v_for + v_against)) end
   where id = p_moderator;
end;
$$;
