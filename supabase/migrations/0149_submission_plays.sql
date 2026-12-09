-- « Ajoutés grâce à toi » dit combien de fois chaque mot entré a été joué
-- depuis (9 décembre 2026) : `my_submissions` rend `plays`, les lignes de
-- `run_words` qui portent le mot dans sa catégorie — par l'index
-- `run_words_category_word_idx` (0110), comme le tableau des mots (0103) les
-- compte. Un mot ne se joue qu'une fois entré au dictionnaire : tout ce qui
-- est compté l'a été ensuite. Zéro pour une demande pas encore acceptée.

drop function public.my_submissions();

create function public.my_submissions()
returns table (id uuid, category_id text, display text, status text, created_at timestamptz, locked boolean, fresh boolean, plays integer)
language sql stable security definer set search_path = public as $$
  select s.id, s.category_id, s.display, s.status, s.created_at,
         exists (select 1 from public.word_reviews r join public.moderation_votes v on v.review_id = r.id
                  where r.category_id = s.category_id and r.word = s.word),
         s.status = 'accepted' and s.seen_at is null,
         case when s.status = 'accepted' then
           (select count(*)::integer from public.run_words w where w.category_id = s.category_id and w.word = s.word)
         else 0 end
    from public.word_submissions s
   where s.player_id = auth.uid()
   order by s.created_at desc;
$$;

revoke execute on function public.my_submissions() from public, anon;
grant execute on function public.my_submissions() to authenticated;
