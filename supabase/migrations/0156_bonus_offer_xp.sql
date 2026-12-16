-- La carte « modérateur » d'un bonus de niveau ne se refuse plus à qui l'a gagnée.
--
-- Le serveur recomptait le niveau sur les seuls points des parties et les mots
-- acceptés, et demandait 3950 : l'XP des défis, des duels, des records et des
-- bonus n'y était pas. Un joueur de 7 000 XP dont 3 500 venaient de ses parties
-- touchait « J'en suis » et lisait « Le serveur n'a pas répondu », sans fin.
-- Le seuil devient celui de l'offre de niveau (`moderator_offer_due`, 0083) :
-- l'XP du profil ou celle recomptée, la plus haute, à partir de 1650 — la carte
-- ne demande pas plus que l'offre que tout joueur de niveau 6 peut accepter.

create or replace function public.answer_moderator_offer(p_reason text, p_accept boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_invited_by uuid;
begin
  if p_reason = 'super' then
    if not public.super_offer_due() then
      return false;
    end if;
    insert into public.moderator_offers (player_id, reason, answered)
    values (auth.uid(), 'super', true)
    on conflict (player_id, reason) do update set answered = true;
    if p_accept then
      update public.moderators set super = true where id = auth.uid();
    end if;
    return true;
  end if;

  if p_reason = 'bonus' then
    if exists (select 1 from public.moderators m where m.id = auth.uid()) then
      return false;
    end if;
    if p_accept then
      if not public.is_named_account() then
        return false;
      end if;
      if (select greatest(p.xp,
                          coalesce((select sum(r.score) from public.runs r where r.player_id = p.id), 0)
                          + 150 * (select count(*) from public.word_submissions s
                                    where s.player_id = p.id and s.status = 'accepted'))
            from public.profiles p where p.id = auth.uid()) < 1650 then
        return false;
      end if;
      insert into public.moderators (id, invited_by) values (auth.uid(), null)
      on conflict do nothing;
    end if;
    return true;
  end if;

  if not exists (select 1 from public.moderator_offer_due() d where d.reason = p_reason) then
    return false;
  end if;
  if p_accept and not public.is_named_account() then
    return false;
  end if;

  select o.invited_by into v_invited_by from public.moderator_offers o
   where o.player_id = auth.uid() and o.reason = p_reason;

  insert into public.moderator_offers (player_id, reason, invited_by, answered)
  values (auth.uid(), p_reason, v_invited_by, true)
  on conflict (player_id, reason) do update set answered = true;

  if p_accept then
    insert into public.moderators (id, invited_by) values (auth.uid(), v_invited_by)
    on conflict do nothing;
  end if;
  return true;
end;
$$;
