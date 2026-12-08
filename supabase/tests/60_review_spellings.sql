-- Les graphies d'une demande d'ajout (0144) : corrigées après un premier vote,
-- ajoutées, changées, retirées ; acceptées, elles entrent comme formes.

select tests.new_user('p1');
select tests.new_user('p2');
select tests.new_user('m' || i) from generate_series(1, 4) i;
select tests.make_moderator('m' || i) from generate_series(1, 4) i;

create function tests.spell(p_label text, p_category text, p_word text, p_spellings jsonb) returns text
language plpgsql as $$
declare
  v_result text;
begin
  perform tests.login(p_label);
  v_result := public.edit_review_spellings(tests.review(p_category, p_word), p_spellings);
  perform tests.logout();
  return v_result;
end;
$$;

select tests.propose('p1', 'pays', 'kirghizistan');
select tests.vote('m1', 'pays', 'kirghizistan', 'incorrect');

-- Après un premier vote, la graphie se corrige encore, et des graphies s'ajoutent.
select tests.is(tests.spell('m2', 'pays', 'kirghizistan',
                            '[{"word": "kirghizstan", "display": "Kirghizstan"},
                              {"word": "kirghizistan", "display": "Kirghizistan"},
                              {"word": "kyrgyzstan", "display": "Kyrgyzstan"}]'),
                'ok', 'a moderator respells a word someone already voted on, and adds spellings');
select tests.is((select display from public.word_reviews where id = tests.review('pays', 'kirghizstan')), 'Kirghizstan',
                'the first spelling becomes the review''s own');
select tests.is((select display from public.word_submissions where player_id = tests.uid('p1')), 'Kirghizstan',
                'the proposal follows it');
select tests.is((select array_agg(display order by position) from public.word_review_spellings
                  where review_id = tests.review('pays', 'kirghizstan')),
                array['Kirghizistan', 'Kyrgyzstan'], 'the others wait beside it, in order');
select tests.is((select respelled from public.word_reviews where id = tests.review('pays', 'kirghizstan')), true,
                'a respelled word asks for one « correct » more');

-- La file montre les graphies de plus.
select tests.login('m3');
select tests.is((select spellings from public.moderation_queue('fr', 20) q where q.word = 'kirghizstan'),
                array['Kirghizistan', 'Kyrgyzstan'], 'the queue shows the other spellings');
select tests.is((select can_respell from public.moderation_queue('fr', 20) q where q.word = 'kirghizstan'), true,
                'and still lets them be edited after a vote');
select tests.logout();

-- Retirer une graphie, en changer une.
select tests.is(tests.spell('m3', 'pays', 'kirghizstan',
                            '[{"word": "kirghizstan", "display": "Kirghizstan"},
                              {"word": "kirghizie", "display": "Kirghizie"}]'),
                'ok', 'a spelling is changed and another one dropped');
select tests.is((select array_agg(display order by position) from public.word_review_spellings
                  where review_id = tests.review('pays', 'kirghizstan')),
                array['Kirghizie'], 'only the spellings sent stay');

-- Ce qui appartient déjà à un autre ne se prend pas.
insert into public.dictionary_words (category_id, word, display, source) values ('pays', 'kenya', 'Kenya', 'wikidata');
select tests.is(tests.spell('m3', 'pays', 'kirghizstan',
                            '[{"word": "kirghizstan", "display": "Kirghizstan"}, {"word": "kenya", "display": "Kenya"}]'),
                'known', 'a word of the dictionary is not a spelling');
select tests.propose('p2', 'pays', 'kiribati');
select tests.is(tests.spell('m3', 'pays', 'kirghizstan',
                            '[{"word": "kirghizstan", "display": "Kirghizstan"}, {"word": "kiribati", "display": "Kiribati"}]'),
                'taken', 'nor is a word another review waits on');
select tests.is(tests.spell('m3', 'pays', 'kirghizstan',
                            '[{"word": "kirghizstan", "display": "A"}, {"word": "kirghizstan", "display": "B"}]'),
                'invalid', 'the same spelling twice is refused');
select tests.is(tests.spell('m3', 'pays', 'kirghizstan', '[{"word": "de:kirgisistan", "display": "Kirgisistan"}]'),
                'invalid', 'another language''s spelling is refused');
select tests.is(tests.spell('m3', 'pays', 'kirghizstan', '[]'), 'invalid', 'a review keeps a spelling');
select tests.is(tests.spell('p1', 'pays', 'kirghizstan', '[{"word": "kirghizstan", "display": "Kirghizstan"}]'),
                'invalid', 'a player who is not a moderator edits nothing');

-- Accepté, le mot entre avec ses formes.
select tests.vote('m2', 'pays', 'kirghizstan', 'correct');
select tests.is(tests.vote('m3', 'pays', 'kirghizstan', 'correct'), 'pending', 'a respelled word waits for a third « correct »');
select tests.is(tests.vote('m4', 'pays', 'kirghizstan', 'correct'), 'accepted', 'the word settles');
select tests.is((select of from public.dictionary_words where category_id = 'pays' and word = 'kirghizie'), 'kirghizstan',
                'its other spelling enters as a form of it');
select tests.is((select of from public.dictionary_words where category_id = 'pays' and word = 'kirghizstan'), null,
                'the word itself is no form');
select tests.is(tests.spell('m1', 'pays', 'kirghizstan', '[{"word": "kirghizstan", "display": "Kirghizstan"}]'),
                'gone', 'a settled review is no longer edited');
