-- Ce que les voix d'un modérateur ont changé au jeu, lu dans « Mes demandes » :
-- les mots entrés au dictionnaire avec son « correct », ceux bloqués avec son
-- « incorrect », et le plus joué des premiers sur les sept derniers jours.
-- C'est la récompense la plus saine : elle montre l'effet du travail, pas son
-- volume. Seuls les ajouts comptent : un retrait ne se joue pas.
--
-- Les mots joués se cherchent par l'index de 0110 (`category_id`, `word`),
-- mot par mot, jamais sur toute la table.

create function public.moderation_impact(p_lang text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_entered integer;
  v_blocked integer;
  v_best record;
begin
  if not public.is_moderator() then
    return null;
  end if;

  with mine as (
    select r.id, r.category_id, r.word, r.display, r.status, v.verdict
      from public.moderation_votes v
      join public.word_reviews r on r.id = v.review_id
     where v.moderator_id = auth.uid()
       and r.kind = 'add'
       and case when p_lang = 'fr' then position(':' in r.category_id) = 0
                else r.category_id like p_lang || ':%' end
  )
  select count(*) filter (where verdict = 'correct' and status = 'accepted')::integer,
         count(*) filter (where verdict = 'incorrect' and status = 'rejected')::integer
    into v_entered, v_blocked
    from mine;

  select r.display, r.category_id, plays.n
    into v_best
    from public.moderation_votes v
    join public.word_reviews r on r.id = v.review_id
    cross join lateral (
      select count(*)::integer as n
        from public.run_words w
        join public.runs x on x.id = w.run_id
       where w.category_id = r.category_id and w.word = r.word
         and x.created_at >= now() - interval '7 days'
    ) plays
   where v.moderator_id = auth.uid() and v.verdict = 'correct'
     and r.kind = 'add' and r.status = 'accepted'
     and case when p_lang = 'fr' then position(':' in r.category_id) = 0
              else r.category_id like p_lang || ':%' end
     and plays.n > 0
   order by plays.n desc, r.decided_at desc
   limit 1;

  return jsonb_build_object(
    'entered', v_entered,
    'blocked', v_blocked,
    'word', v_best.display,
    'category', v_best.category_id,
    'plays', coalesce(v_best.n, 0)
  );
end;
$$;

revoke execute on function public.moderation_impact(text) from public, anon;
grant execute on function public.moderation_impact(text) to authenticated;
