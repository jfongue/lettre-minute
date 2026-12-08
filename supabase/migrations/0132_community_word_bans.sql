-- Un retrait accepté par la file ne retirait que les mots du dictionnaire
-- livré (`ban:sync`) : un mot ajouté par la communauté restait dans
-- `dictionary_words`, que l'app recharge à chaque lancement, donc jouable.
-- Les 95 retraits acceptés jusqu'ici ne visaient que des mots livrés.
--
-- Reprise de 0119, identique en prod, plus ce retrait. Puis 35 mots de la
-- communauté hors de leur catégorie, relevés par IA et retenus à la main
-- (2 décembre 2026), entrent dans la file comme les retraits de 0131 : au nom
-- du super modérateur Demontoon, la raison dans la langue du mot, en attente
-- de l'avis des autres. Le mot d'un retrait se nomme sans le préfixe de sa
-- langue, avec ses accents, comme `dictionary_words` le range.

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

  for v_voter in select moderator_id from public.moderation_votes where review_id = p_review loop
    perform public.refresh_moderator_score(v_voter);
  end loop;
  return v_status;
end;
$$;

do $$
declare
  v_moderator uuid;
  v_review uuid;
begin
  select m.id into v_moderator
  from public.moderators m
  join public.profiles p on p.id = m.id
  where m.super and lower(p.display_name) = 'demontoon';
  -- Une base sans ce compte (celle des tests) n'a rien à signaler.
  if v_moderator is null then
    return;
  end if;

  create temporary table community_scan (category_id text, word text, display text, reason text) on commit drop;
  insert into community_scan values
    ('animaux', 'anémone', 'Anémone', 'pas un mammifère'),
    ('animaux', 'grenouille', 'Grenouille', 'pas un mammifère'),
    ('animaux', 'ptérodactyle', 'Ptérodactyle', 'pas un mammifère'),
    ('couleurs', 'pâle', 'Pâle', 'pas vraiment une couleur'),
    ('couleurs', 'vive', 'Vive', 'pas vraiment une couleur'),
    ('matieres', 'onagre', 'Onagre', 'une plante, pas une matière'),
    ('objets', 'voiture', 'Voiture', 'pas un petit objet'),
    ('objets', 'velo', 'Velo', 'pas un petit objet'),
    ('objets', 'fenêtre', 'Fenêtre', 'pas un petit objet'),
    ('pays', 'galapagos', 'Galapagos', 'un archipel, pas un pays'),
    ('pays', 'zanzibar', 'Zanzibar', 'une île, pas un pays'),
    ('marques', 'hawaii', 'Hawaii', 'un lieu, pas une marque'),
    ('en:animaux', 'centipede', 'Centipede', 'not a mammal'),
    ('en:animaux', 'leech', 'Leech', 'not a mammal'),
    ('en:animaux', 'toad', 'Toad', 'not a mammal'),
    ('en:animaux', 'yguana', 'Yguana', 'not a mammal'),
    ('en:fruits-legumes', 'mashed potatoes', 'Mashed potatoes', 'a dish, not a fruit or vegetable'),
    ('en:fruits-legumes', 'drupe', 'Drupe', 'botanical term'),
    ('en:matieres', 'nytroggine', 'Nytroggine', 'not a word'),
    ('en:locomotion', 'meander', 'Meander', 'not a means of transport'),
    ('en:objets', 'frog', 'Frog', 'an animal, not an object'),
    ('en:sports', 'monkey bars', 'Monkey bars', 'not a sport'),
    ('en:vetements', 'make up', 'Make up', 'not clothing'),
    ('es:animaux', 'qoull', 'Qoull', 'no es una palabra'),
    ('es:animaux', 'uron', 'Uron', 'no es una palabra'),
    ('es:animaux', 'salamandra', 'Salamandra', 'no es un mamífero'),
    ('es:couleurs', 'jaijon', 'Jaijon', 'no es una palabra'),
    ('es:objets', 'dornedados', 'Dornedados', 'no es una palabra'),
    ('es:pays', 'tasmania', 'Tasmania', 'una isla, no un país'),
    ('de:animaux', 'kröte', 'Kröte', 'kein Säugetier'),
    ('de:animaux', 'salamander', 'Salamander', 'kein Säugetier'),
    ('nl:animaux', 'kikker', 'Kikker', 'geen zoogdier'),
    ('nl:animaux', 'pad', 'Pad', 'geen zoogdier'),
    ('nl:animaux', 'salamander', 'Salamander', 'geen zoogdier'),
    ('it:pays', 'ohio', 'Ohio', 'uno stato americano, non un paese');

  insert into public.word_reviews (category_id, word, display, kind, waiting, origin)
  select category_id, word, display, 'ban', true, 'ai-scan' from community_scan
  on conflict (category_id, word) where kind = 'ban' do nothing;

  for v_review in
    insert into public.moderation_votes (review_id, moderator_id, verdict, note)
    select r.id, v_moderator, 'correct', s.reason
    from community_scan s
    join public.word_reviews r on r.category_id = s.category_id and r.word = s.word and r.kind = 'ban'
    where r.status = 'pending'
    on conflict do nothing
    returning review_id
  loop
    perform public.settle_review(v_review);
  end loop;
end;
$$;
