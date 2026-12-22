-- QA report word reviews (Dec 2026): out-of-theme entries queued for removal
-- (kind = 'ban') and missing valid entries queued for addition (kind = 'add')
-- under super moderator Demontoon, matching the 0131/0132 pattern.
--
-- Written, not applied yet.

do $$
declare
  v_moderator uuid;
  v_review uuid;
begin
  select m.id into v_moderator
  from public.moderators m
  join public.profiles p on p.id = m.id
  where m.super and lower(p.display_name) = 'demontoon';

  if v_moderator is null then
    return;
  end if;

  create temporary table qa_word_bans (category_id text, word text, display text, reason text) on commit drop;
  insert into qa_word_bans values
    ('es:couleurs', 'tomatera', 'tomatera', 'una planta, no un color'),
    ('es:couleurs', 'unicornio', 'unicornio', 'no es un color'),
    ('couleurs', 'quadrichromie', 'quadrichromie', 'pas vraiment une couleur'),
    ('en:couleurs', 'x-ray fluorescence', 'X-ray fluorescence', 'not a color'),
    ('nl:animaux', 'eten', 'eten', 'geen dier'),
    ('it:couleurs', 'eminenza grigia', 'eminenza grigia', 'non è un colore'),
    ('pt:animaux', 'caminho', 'caminho', 'não é um animal'),
    ('animaux', 'singapour', 'Singapour', 'un pays, pas un animal'),
    ('es:animaux-marins', 'karachi', 'Karachi', 'una ciudad, no un animal marino');

  insert into public.word_reviews (category_id, word, display, kind, waiting, origin)
  select category_id, word, display, 'ban', true, 'qa-report' from qa_word_bans
  on conflict (category_id, word) where kind = 'ban' do nothing;

  for v_review in
    insert into public.moderation_votes (review_id, moderator_id, verdict, note)
    select r.id, v_moderator, 'correct', s.reason
    from qa_word_bans s
    join public.word_reviews r on r.category_id = s.category_id and r.word = s.word and r.kind = 'ban'
    where r.status = 'pending'
    on conflict do nothing
    returning review_id
  loop
    perform public.settle_review(v_review);
  end loop;

  create temporary table qa_word_adds (category_id text, word text, display text, reason text) on commit drop;
  insert into qa_word_adds values
    ('pays', 'turquie', 'Turquie', 'pays manquant'),
    ('en:corps-humain', 'diaphragm', 'diaphragm', 'missing body part'),
    ('locomotion', 'navette', 'navette', 'moyen de transport manquant'),
    ('de:couleurs', 'fuchsia', 'Fuchsia', 'fehlende Farbe'),
    ('de:couleurs', 'zinnoberrot', 'Zinnoberrot', 'fehlende Farbe');

  insert into public.word_reviews (category_id, word, display, kind, waiting, origin)
  select category_id, word, display, 'add', true, 'qa-report' from qa_word_adds
  on conflict (category_id, word) where kind = 'add' do nothing;

  for v_review in
    insert into public.moderation_votes (review_id, moderator_id, verdict, note)
    select r.id, v_moderator, 'correct', s.reason
    from qa_word_adds s
    join public.word_reviews r on r.category_id = s.category_id and r.word = s.word and r.kind = 'add'
    where r.status = 'pending'
    on conflict do nothing
    returning review_id
  loop
    perform public.settle_review(v_review);
  end loop;
end;
$$;
