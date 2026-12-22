-- Un soft ban des classements : le joueur continue de jouer et voit ses
-- parties comme avant, mais plus personne d'autre ne les voit.
--
-- Le 17 décembre 2026, deux comptes CrazyGames ont pris le podium de la
-- meilleure partie : l'un en tapant par un script (jusqu'à 151 mots en
-- soixante secondes, sans une faute), l'autre avec un score réécrit avant
-- l'envoi (1 608 points pour des mots qui en valent 481). Leurs parties restent
-- en base — historique, rareté, découvertes —, seuls les classements les
-- ignorent, toutes périodes et toutes mesures, parties à venir comprises.
-- Une ligne retirée les y remet au passage suivant de `refresh_boards`.
-- Écarté par son compte, jamais par son nom, comme les joueurs ordinateur.
--
-- Une partie de plus de cinquante mots (`QUIET_WORDS`, src/domain/fairPlay.ts)
-- y met son joueur d'office : jamais une partie honnête n'en a eu plus de
-- trente, Mayau_ en envoyait jusqu'à cent cinquante et un. La partie est
-- acceptée quand même — un refus apprendrait au script sa limite —, et le
-- joueur n'en sait rien : sa ligne « Moi » reste comptée en direct
-- (`player_board_value`). Le client lit son ban (`my_board_ban`) pour ne plus
-- envoyer ses scores au classement du portail CrazyGames.

create table public.board_bans (
  player_id uuid primary key references auth.users (id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now()
);
alter table public.board_bans enable row level security;

-- Seulement s'ils existent : une base neuve (les tests) ne les connaît pas.
insert into public.board_bans (player_id, reason)
select b.player_id, b.reason from (values
  ('e1ca5ad9-6347-483b-8b3a-823892064235'::uuid, 'Mayau_: scripted typing, up to 151 words in a 60 s run, 2026-12-17'),
  ('79d43a6a-39e4-4c89-9568-5b97bb2b06fa'::uuid, 'mastodont: score rewritten before sending, 1608 for 481 points of words, 2026-12-17')
) b (player_id, reason)
where exists (select 1 from auth.users u where u.id = b.player_id);

-- Corps de 0143 ; chaque mesure écarte en plus les joueurs de `board_bans`.
create or replace function public.leaderboard_values(p_stat text, p_since timestamptz)
returns table (player_id uuid, value integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_stat = 'discoveries' then
    if p_since = '-infinity'::timestamptz then
      return query select c.player_id, c.value from public.discoveries_all c;
    else
      return query select d.player_id, d.value from public.discoveries_since(p_since) d;
    end if;
  elsif p_stat = 'added' then
    return query
    select s.player_id, count(*)::integer
    from public.word_submissions s
    left join public.word_reviews v on v.category_id = s.category_id and v.word = s.word
    where s.status = 'accepted'
      and coalesce(v.decided_at, s.created_at) >= p_since
      and not exists (select 1 from public.bots b where b.id = s.player_id)
    group by s.player_id;
  elsif p_stat = 'moderation' then
    return query
    select r.moderator_id, count(*)::integer
    from public.moderation_rewards r
    where r.agreed and r.settled_at >= p_since
      and not public.lax_moderator(r.moderator_id)
    group by r.moderator_id;
  else
    return query
    select r.player_id,
      (case p_stat
        when 'best' then max(r.score)
        when 'points' then sum(r.score)
        when 'runs' then count(*)
        when 'words' then sum(r.words)
        when 'combo' then max(r.best_combo)
      end)::integer
    from public.runs r
    where r.created_at >= p_since
      and not exists (select 1 from public.bots b where b.id = r.player_id)
      and not exists (select 1 from public.board_bans x where x.player_id = r.player_id)
    group by r.player_id;
  end if;
end;
$$;
revoke execute on function public.leaderboard_values(text, timestamptz) from public, anon, authenticated;

-- Corps de 0153 ; les classements tirés des parties écartent en plus `board_bans`,
-- les autres passant par `leaderboard_values`.
create or replace function public.refresh_boards(p_heavy boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_stat text;
  v_period text;
  v_since timestamptz;
  v_top jsonb;
  v_values integer[];
begin
  if not pg_try_advisory_xact_lock(hashtext('refresh_boards'), case when p_heavy then 1 else 0 end) then
    return;
  end if;
  foreach v_period in array array['day', 'week', 'all'] loop
    v_since := case when v_period = 'all' then '-infinity'::timestamptz else public.period_start(v_period) end;
    -- À l'heure : tout ce qui se compte depuis toujours, qui relit toutes les
    -- parties ; toutes les cinq minutes, le jour et la semaine.
    if (v_period = 'all') = p_heavy then
      with agg as (
        select r.player_id,
               max(r.score)::bigint as best, sum(r.score)::bigint as points, count(*)::bigint as runs,
               sum(r.words)::bigint as words, max(r.best_combo)::bigint as combo
          from public.runs r
         where r.created_at >= v_since
           and not exists (select 1 from public.bots b where b.id = r.player_id)
           and not exists (select 1 from public.board_bans x where x.player_id = r.player_id)
         group by r.player_id
      ),
      ranked as (
        select s.stat, p.id, p.display_name, p.avatar, s.value::integer as value,
               row_number() over (partition by s.stat order by s.value desc, p.display_name) as rn
          from agg a
          join public.profiles p on p.id = a.player_id
          join auth.users u on u.id = p.id and not u.is_anonymous
          cross join lateral (values ('best', a.best), ('points', a.points), ('runs', a.runs),
                                     ('words', a.words), ('combo', a.combo)) s (stat, value)
         where s.value > 0
      ),
      built as (
        select st.stat,
               coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.display_name, 'avatar', t.avatar, 'value', t.value)
                        order by t.value desc, t.display_name) filter (where t.rn <= 60), '[]'::jsonb) as top,
               coalesce(array_agg(t.value order by t.value desc) filter (where t.id is not null), '{}') as board_values
          from unnest(array['best', 'points', 'runs', 'words', 'combo']) st (stat)
          left join ranked t on t.stat = st.stat
         group by st.stat
      )
      insert into public.board_cache (stat, period, top, board_values)
      select b.stat, v_period, b.top, b.board_values from built b
      on conflict (stat, period) do update
        set top = excluded.top, board_values = excluded.board_values, built_at = now()
        where board_cache.top is distinct from excluded.top
           or board_cache.board_values is distinct from excluded.board_values;
    end if;
    foreach v_stat in array array['discoveries', 'added', 'moderation'] loop
      -- Les découvertes du jour et de la semaine relisent quinze jours de mots :
      -- à l'heure ; celles de toujours viennent de `discoveries_all`.
      continue when ((v_period = 'all') <> (v_stat = 'discoveries')) <> p_heavy;
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.display_name, 'avatar', t.avatar, 'value', t.value)
               order by t.value desc, t.display_name) filter (where t.rn <= 60), '[]'::jsonb),
             coalesce(array_agg(t.value order by t.value desc), '{}')
        into v_top, v_values
        from (
          select p.id, p.display_name, p.avatar, x.value,
                 row_number() over (order by x.value desc, p.display_name) as rn
            from public.leaderboard_values(v_stat, v_since) x
            join public.profiles p on p.id = x.player_id
            join auth.users u on u.id = p.id and not u.is_anonymous
           where x.value > 0
             and not exists (select 1 from public.board_bans k where k.player_id = p.id)
        ) t;
      insert into public.board_cache (stat, period, top, board_values)
      values (v_stat, v_period, v_top, v_values)
      on conflict (stat, period) do update
        set top = excluded.top, board_values = excluded.board_values, built_at = now()
        where board_cache.top is distinct from excluded.top
           or board_cache.board_values is distinct from excluded.board_values;
    end loop;
  end loop;
end;
$$;
revoke execute on function public.refresh_boards(boolean) from public, anon, authenticated;

create function public.board_ban_on_long_run() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.words > 50 then
    insert into public.board_bans (player_id, reason)
    values (new.player_id, format('%s words in one run, %s', new.words, to_char(now(), 'YYYY-MM-DD')))
    on conflict (player_id) do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function public.board_ban_on_long_run() from public, anon, authenticated;

create trigger runs_board_ban after insert on public.runs
  for each row when (new.words > 50) execute function public.board_ban_on_long_run();

-- Ceux qui en ont déjà joué une.
insert into public.board_bans (player_id, reason)
select r.player_id, format('%s words in one run, before 0160', max(r.words))
  from public.runs r
 where r.words > 50
 group by r.player_id
on conflict (player_id) do nothing;

-- Le joueur ne lit que sa propre ligne, et seulement oui ou non.
create function public.my_board_ban() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.board_bans b where b.player_id = auth.uid());
$$;
revoke execute on function public.my_board_ban() from public, anon;
grant execute on function public.my_board_ban() to authenticated;
