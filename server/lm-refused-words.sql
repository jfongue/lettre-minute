-- The words the moderation refused that players keep proposing, over thirty
-- days. Three players at least: a word one person typed could name someone.
set default_transaction_read_only = on;
set statement_timeout = '60s';
select coalesce(jsonb_agg(jsonb_build_object('langue', lang, 'categorie', category, 'mot', word, 'joueurs', players)
                          order by players desc, lang, category, word), '[]'::jsonb)
  from (
    select case when category_id like '%:%' then split_part(category_id, ':', 1) else 'fr' end as lang,
           regexp_replace(category_id, '^[a-z]{2}:', '') as category,
           min(display) as word, count(distinct player_id) as players
      from public.word_submissions
     where status = 'rejected' and created_at > now() - interval '30 days'
     group by category_id, word
    having count(distinct player_id) >= 3
     order by players desc, category_id, word
     limit 50
  ) refused;
