-- L'XP de modération se récupère d'un geste, mot par mot (0143).
--
-- Jusqu'ici, ouvrir « Mes demandes » réclamait l'XP des votes tranchés et la
-- versait d'office. Désormais l'écran montre d'abord ce qui attend
-- (`peek_moderation_rewards`, qui ne marque rien), et le modérateur la
-- récupère par un bouton : la réclamation rend alors les mots tranchés eux-mêmes,
-- que l'écran fait défiler un à un avec leur verdict.
--
-- Le bilan dit aussi où en est la journée, pour qu'une session enchaînée ne
-- promette pas d'XP qu'elle ne rapportera pas :
-- - `waiting` : les votes tranchés (« correct » ou « incorrect ») du modérateur
--   sur des mots encore en attente, dont l'XP n'arrivera qu'au verdict ;
-- - `paid_today`, `cap` : les votes du jour (de Paris) déjà payés, et le
--   plafond, au-delà duquel un vote compte toujours mais ne rapporte rien ;
-- - `per` : l'XP d'un vote confirmé.
-- Les clés d'avant ne changent pas : une version livrée lit le même bilan.

create function public.moderation_day() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'waiting', (select count(*)::integer
                  from public.moderation_votes v
                  join public.word_reviews r on r.id = v.review_id
                 where v.moderator_id = auth.uid()
                   and v.verdict in ('correct', 'incorrect')
                   and r.status = 'pending'),
    'paid_today', (select count(*)::integer
                     from public.moderation_rewards w
                    where w.moderator_id = auth.uid() and w.xp > 0
                      and w.voted_at >= date_trunc('day', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris'),
    'cap', public.game_config_value('moderation.rewardedPerDay', 15)::integer,
    'per', public.game_config_value('moderation.xpPerVerdict', 10)::integer
  )
$$;

revoke execute on function public.moderation_day() from public, anon, authenticated;

-- Ce qui attend d'être récupéré, sans rien marquer.
create function public.peek_moderation_rewards() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return jsonb_build_object('settled', 0, 'agreed', 0, 'xp', 0);
  end if;
  return (select jsonb_build_object('settled', count(*)::integer,
                                    'agreed', (count(*) filter (where agreed))::integer,
                                    'xp', coalesce(sum(xp), 0)::integer)
            from public.moderation_rewards
           where moderator_id = auth.uid() and claimed_at is null)
         || public.moderation_day();
end;
$$;

revoke execute on function public.peek_moderation_rewards() from public, anon;
grant execute on function public.peek_moderation_rewards() to authenticated;

-- La réclamation de 0143, plus les mots tranchés (cinquante au plus, les plus
-- anciens d'abord) et la journée.
create or replace function public.claim_moderation_rewards() returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_settled integer;
  v_agreed integer;
  v_xp integer;
  v_words jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('settled', 0, 'agreed', 0, 'xp', 0);
  end if;
  with claimed as (
    update public.moderation_rewards
       set claimed_at = now()
     where moderator_id = auth.uid() and claimed_at is null
    returning review_id, agreed, xp, settled_at
  )
  select count(*)::integer, (count(*) filter (where c.agreed))::integer, coalesce(sum(c.xp), 0)::integer,
         coalesce((select jsonb_agg(jsonb_build_object('display', r.display, 'category', r.category_id,
                                                       'kind', r.kind, 'status', r.status,
                                                       'agreed', w.agreed, 'xp', w.xp)
                                    order by w.settled_at)
                     from (select * from claimed order by settled_at limit 50) w
                     join public.word_reviews r on r.id = w.review_id), '[]'::jsonb)
    into v_settled, v_agreed, v_xp, v_words
    from claimed c;
  return jsonb_build_object('settled', v_settled, 'agreed', v_agreed, 'xp', v_xp, 'words', v_words)
         || public.moderation_day();
end;
$$;
