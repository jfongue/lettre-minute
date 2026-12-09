-- « Ajoutés grâce à toi » comptait zéro pour tout mot à accent ou ponctuation
-- (0149) : une partie range le mot sous sa clé (`normalizeWord`,
-- `src/domain/text.ts` — « écosse » joué devient « ecosse », « C&A » « c a »),
-- une demande sous l'orthographe tapée. `word_key` refait la clé du client,
-- préfixe de langue gardé, pour que les deux se comparent.

create function public.word_key(p_word text) returns text
language sql immutable set search_path = public as $$
  select coalesce(substring(p_word from '^[a-z]{2}:'), '') || trim(regexp_replace(
           regexp_replace(
             normalize(
               translate(
                 replace(replace(replace(replace(replace(lower(regexp_replace(p_word, '^[a-z]{2}:', '')),
                   'œ', 'oe'), 'æ', 'ae'), 'ß', 'ss'), 'ĳ', 'ij'), 'þ', 'th'),
                 'øłđðı', 'olddi'),
               nfd),
             '[̀-ͯ]', '', 'g'),
           '[^a-z0-9]+', ' ', 'g'));
$$;

revoke execute on function public.word_key(text) from public, anon;

create or replace function public.my_submissions()
returns table (id uuid, category_id text, display text, status text, created_at timestamptz, locked boolean, fresh boolean, plays integer)
language sql stable security definer set search_path = public as $$
  select s.id, s.category_id, s.display, s.status, s.created_at,
         exists (select 1 from public.word_reviews r join public.moderation_votes v on v.review_id = r.id
                  where r.category_id = s.category_id and r.word = s.word),
         s.status = 'accepted' and s.seen_at is null,
         case when s.status = 'accepted' then
           (select count(*)::integer from public.run_words w
             where w.category_id = s.category_id and w.word = public.word_key(s.word))
         else 0 end
    from public.word_submissions s
   where s.player_id = auth.uid()
   order by s.created_at desc;
$$;
