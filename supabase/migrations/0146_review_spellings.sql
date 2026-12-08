-- Les orthographes d'une demande d'ajout, à la main des modérateurs.
--
-- Jusqu'ici, corriger un mot n'était permis qu'avant le premier vote (0011),
-- et une demande ne portait qu'une graphie. Désormais un modérateur peut, à
-- tout moment tant que la demande attend : corriger la graphie principale,
-- ajouter des graphies (un ajout groupé : « Kirghizistan », « Kirghizstan »),
-- en changer une ou en retirer une. Le modérateur qui touche aux graphies
-- valide la demande dans le même geste (le client vote « correct » ensuite),
-- et la demande demande un « correct » de plus (`respelled`), comme une
-- correction l'a toujours fait : personne n'a vu ces graphies telles quelles.
--
-- Une graphie de plus n'est pas un mot de plus : acceptée, elle entre au
-- dictionnaire comme une forme du mot principal (`dictionary_words.of`), qui
-- ne marque pas deux fois dans une partie et ne compte pas parmi les mots
-- connus de sa lettre — un alias, comme « USA » pour « États-Unis ».
--
-- Une graphie déjà au dictionnaire, ou déjà demandée ailleurs, est refusée
-- (`known`, `taken`) plutôt que fusionnée : la fusion de 0011 reste celle du
-- vote d'un client plus ancien.

alter table public.dictionary_words add column of text;

create table public.word_review_spellings (
  review_id uuid not null references public.word_reviews on delete cascade,
  category_id text not null,
  word text not null,
  display text not null,
  position smallint not null,
  added_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  primary key (review_id, word),
  unique (category_id, word)
);

alter table public.word_review_spellings enable row level security;

-- Toutes les graphies d'une demande, la principale d'abord. `p_spellings` est
-- un tableau de `{word, display}` ; `word` arrive préfixé par sa langue, comme
-- partout (`cloud.ts`).
create function public.edit_review_spellings(p_review uuid, p_spellings jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_review public.word_reviews;
  v_super boolean := public.is_super_moderator(auth.uid());
  v_main_word text;
  v_main_display text;
  v_before text[];
  v_after text[];
  v_item record;
begin
  if not public.is_moderator() or p_spellings is null or jsonb_typeof(p_spellings) <> 'array'
     or jsonb_array_length(p_spellings) not between 1 and 6 then
    return 'invalid';
  end if;

  select * into v_review from public.word_reviews where id = p_review for update;
  if not found or v_review.status <> 'pending' or v_review.kind <> 'add'
     or (v_review.special and not v_super)
     or exists (select 1 from public.word_submissions
                 where category_id = v_review.category_id and word = v_review.word and player_id = auth.uid()) then
    return 'gone';
  end if;

  -- Chaque graphie : non vide, pas trop longue, dans la langue de la demande,
  -- et une seule fois.
  if exists (select 1 from jsonb_array_elements(p_spellings) e
              where jsonb_typeof(e) <> 'object'
                 or coalesce(length(trim(e->>'word')), 0) = 0 or char_length(e->>'word') > 100
                 or coalesce(length(trim(e->>'display')), 0) = 0 or char_length(trim(e->>'display')) > 100
                 or (case when position(':' in v_review.category_id) = 0
                          then position(':' in e->>'word') <> 0
                          else e->>'word' not like split_part(v_review.category_id, ':', 1) || ':%' end))
     or (select count(distinct e->>'word') from jsonb_array_elements(p_spellings) e) <> jsonb_array_length(p_spellings) then
    return 'invalid';
  end if;

  select array_agg(w order by w) into v_before
    from (select v_review.word as w
          union all
          select s.word from public.word_review_spellings s where s.review_id = v_review.id) x;
  select array_agg(e->>'word' order by e->>'word') into v_after from jsonb_array_elements(p_spellings) e;

  -- Une graphie nouvelle ne doit appartenir à personne d'autre.
  if exists (select 1 from jsonb_array_elements(p_spellings) e
              join public.dictionary_words d on d.category_id = v_review.category_id and d.word = e->>'word'
             where not (e->>'word' = any (v_before))) then
    return 'known';
  end if;
  if exists (select 1 from jsonb_array_elements(p_spellings) e
              where not (e->>'word' = any (v_before))
                and (exists (select 1 from public.word_reviews r
                              where r.category_id = v_review.category_id and r.word = e->>'word' and r.kind = 'add')
                     or exists (select 1 from public.word_submissions s
                                 where s.category_id = v_review.category_id and s.word = e->>'word')
                     or exists (select 1 from public.word_review_spellings s
                                 where s.category_id = v_review.category_id and s.word = e->>'word'
                                   and s.review_id <> v_review.id))) then
    return 'taken';
  end if;

  v_main_word := p_spellings->0->>'word';
  v_main_display := trim(p_spellings->0->>'display');

  delete from public.word_review_spellings where review_id = v_review.id;

  if v_main_word <> v_review.word or v_main_display <> v_review.display then
    update public.word_submissions
       set word = v_main_word, display = v_main_display
     where category_id = v_review.category_id and word = v_review.word;
    update public.word_reviews
       set word = v_main_word, display = v_main_display
     where id = v_review.id;
  end if;

  for v_item in
    select e->>'word' as word, trim(e->>'display') as display, (n - 1)::smallint as at
      from jsonb_array_elements(p_spellings) with ordinality as t(e, n)
     where n > 1
  loop
    insert into public.word_review_spellings (review_id, category_id, word, display, position, added_by)
    values (v_review.id, v_review.category_id, v_item.word, v_item.display, v_item.at, auth.uid());
  end loop;

  if v_before <> v_after or v_main_word <> v_review.word then
    update public.word_reviews set respelled = true where id = v_review.id;
  end if;

  return 'ok';
end;
$$;

revoke execute on function public.edit_review_spellings(uuid, jsonb) from public, anon;
grant execute on function public.edit_review_spellings(uuid, jsonb) to authenticated;

-- Corps de 0019, plus les graphies de la demande, qui entrent comme formes.
create or replace function public.accept_word(p_category text, p_word text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_display text;
begin
  select min(display) into v_display
  from public.word_submissions
  where category_id = p_category and word = p_word;

  if v_display is null then
    return;
  end if;

  insert into public.dictionary_words (category_id, word, display, source)
  values (p_category, p_word, v_display, 'community')
  on conflict (category_id, word) do nothing;

  insert into public.dictionary_words (category_id, word, display, source, of)
  select s.category_id, s.word, s.display, 'community', p_word
    from public.word_review_spellings s
    join public.word_reviews r on r.id = s.review_id
   where r.category_id = p_category and r.word = p_word and r.kind = 'add'
  on conflict (category_id, word) do nothing;

  -- La récompense va à chaque joueur qui l'a réclamé, une seule fois : le
  -- passage à 'accepted' est ce qui la rend non rejouable.
  update public.profiles p
     set xp = p.xp + 150, updated_at = now()
    from public.word_submissions s
   where s.player_id = p.id
     and s.category_id = p_category
     and s.word = p_word
     and s.status <> 'accepted'
     and not exists (select 1 from public.bots b where b.id = p.id);

  update public.word_submissions
     set status = 'accepted'
   where category_id = p_category and word = p_word;
end;
$$;

-- La file de 0116, avec les graphies de plus, et la correction ouverte à
-- toute demande d'ajout qui n'est pas un cas spécial.
drop function public.moderation_queue(text, integer);
create function public.moderation_queue(p_lang text, p_limit integer default 5)
returns table (id uuid, category_id text, word text, display text, proposals integer, special boolean, note text,
               can_respell boolean, friends text[], kind text, reasons jsonb, spellings text[])
language plpgsql stable security definer set search_path = public as $$
declare
  v_super boolean := public.is_super_moderator(auth.uid());
begin
  if not public.is_moderator() then
    return;
  end if;

  return query
  with mine as (
    select case when f.requester = auth.uid() then f.addressee else f.requester end as friend
      from public.friendships f
     where f.status = 'accepted' and auth.uid() in (f.requester, f.addressee)
  ),
  queue as (
    select r.*,
           (select array_agg(p.display_name order by s.created_at)
              from public.word_submissions s
              join mine on mine.friend = s.player_id
              join public.profiles p on p.id = s.player_id
             where s.category_id = r.category_id and s.word = r.word) as friend_names
      from public.word_reviews r
     where r.status = 'pending'
       and (not r.special or v_super)
       and case when p_lang = 'fr' then position(':' in r.category_id) = 0
                else r.category_id like p_lang || ':%' end
       and (r.kind = 'ban'
            or (exists (select 1 from public.word_submissions s
                         where s.category_id = r.category_id and s.word = r.word and s.status = 'pending')
                and not exists (select 1 from public.word_submissions s
                                 where s.category_id = r.category_id and s.word = r.word and s.player_id = auth.uid())))
       and not exists (select 1 from public.moderation_votes v
                        where v.review_id = r.id and v.moderator_id = auth.uid())
  )
  select q.id,
         q.category_id,
         q.word,
         q.display,
         case when q.kind = 'ban'
              then (select count(*)::integer from public.moderation_votes v
                     where v.review_id = q.id and v.verdict = 'correct')
              else (select count(*)::integer from public.word_submissions s
                     where s.category_id = q.category_id and s.word = q.word) end,
         q.special,
         case when q.kind = 'ban'
              then (select v.note from public.moderation_votes v
                     where v.review_id = q.id and v.note is not null
                     order by v.created_at limit 1)
              else (select v.note from public.moderation_votes v
                     where v.review_id = q.id and v.verdict = 'special'
                     order by v.created_at desc limit 1) end,
         q.kind = 'add' and (not q.special or v_super),
         coalesce(q.friend_names, '{}'),
         q.kind,
         coalesce((select jsonb_agg(jsonb_build_object('verdict', v.verdict, 'note', v.note) order by v.created_at)
                     from public.moderation_votes v
                    where v.review_id = q.id and v.note is not null), '[]'::jsonb),
         coalesce((select array_agg(s.display order by s.position)
                     from public.word_review_spellings s where s.review_id = q.id), '{}')
    from queue q
   order by q.friend_names is not null desc, q.special desc, (q.kind = 'ban') desc, q.created_at
   limit greatest(1, least(p_limit, 20));
end;
$$;

revoke execute on function public.moderation_queue(text, integer) from public, anon;
grant execute on function public.moderation_queue(text, integer) to authenticated;

-- Le témoin de 0144, de la même forme : il doit se corriger comme les autres,
-- sinon le bouton manquant le trahirait. Ses graphies sont celles du mot
-- tranché.
drop function public.moderation_witness(text);
create function public.moderation_witness(p_lang text)
returns table (id uuid, category_id text, word text, display text, proposals integer, special boolean, note text,
               can_respell boolean, friends text[], kind text, reasons jsonb, spellings text[])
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
         false, null::text, r.kind = 'add', '{}'::text[], r.kind, '[]'::jsonb,
         coalesce((select array_agg(s.display order by s.position)
                     from public.word_review_spellings s where s.review_id = r.id), '{}')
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
   order by (r.status = v_status) desc, random()
   limit 1;
end;
$$;

revoke execute on function public.moderation_witness(text) from public, anon;
grant execute on function public.moderation_witness(text) to authenticated;
