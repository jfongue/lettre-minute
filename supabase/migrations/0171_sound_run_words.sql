-- Ce qu'un client modifié peut écrire ne casse plus rien chez les autres.
--
-- Les mots d'un défi, du défi du moment et d'une file en différé étaient gardés
-- tels quels : un seul `"points": "boom"` faisait échouer `weekly_measures` pour
-- tous les joueurs de la semaine, et l'envoi de l'adversaire suivant d'une file.
-- La règle est une contrainte de table plutôt qu'un test dans chaque fonction :
-- aucune porte, présente ou à venir, ne l'oublie.

-- Une liste de deux cents mots au plus, chacun un objet dont les champs lus par
-- le serveur ont le bon type et une taille de mot. Un champ absent passe : les
-- lectures ont leur valeur par défaut. 74 est le plus que vaut un mot (0054).
create function public.run_words_ok(p_words jsonb) returns boolean
language sql immutable parallel safe set search_path = public as $$
  select case
    when p_words is null then true
    when jsonb_typeof(p_words) <> 'array' then false
    when jsonb_array_length(p_words) > 200 or octet_length(p_words::text) > 60000 then false
    else not exists (
      select 1 from jsonb_array_elements(p_words) w
       where case when jsonb_typeof(w) <> 'object' then true else
         coalesce(jsonb_typeof(w -> 'categoryId'), 'string') <> 'string' or coalesce(length(w ->> 'categoryId'), 0) > 60
         or coalesce(jsonb_typeof(w -> 'key'), 'string') <> 'string' or coalesce(length(w ->> 'key'), 0) > 100
         or coalesce(jsonb_typeof(w -> 'display'), 'string') <> 'string' or coalesce(length(w ->> 'display'), 0) > 100
         or coalesce(jsonb_typeof(w -> 'letter'), 'string') <> 'string' or coalesce(length(w ->> 'letter'), 0) > 10
         or coalesce(jsonb_typeof(w -> 'tier'), 'string') <> 'string' or coalesce(length(w ->> 'tier'), 0) > 30
         or coalesce(jsonb_typeof(w -> 'approximate'), 'boolean') <> 'boolean'
         or case when w -> 'points' is null then false
                 when jsonb_typeof(w -> 'points') <> 'number' then true
                 else (w ->> 'points')::numeric not between 0 and 74 or (w ->> 'points')::numeric % 1 <> 0 end
         or case when w -> 'seconds' is null then false
                 when jsonb_typeof(w -> 'seconds') <> 'number' then true
                 else (w ->> 'seconds')::numeric not between 0 and 3600 end
         or case when w -> 'at' is null then false
                 when jsonb_typeof(w -> 'at') <> 'number' then true
                 else (w ->> 'at')::numeric not between 0 and 3600 end
       end)
  end
$$;

-- Le score de points qu'une liste de mots permet, la borne des parties seules
-- (0054) : 74 par mot, dix de plus par combo de trois.
create function public.run_words_ceiling(p_words jsonb) returns integer
language sql immutable parallel safe set search_path = public as $$
  select case when jsonb_typeof(p_words) = 'array'
              then jsonb_array_length(p_words) * 74 + 10 * (jsonb_array_length(p_words) / 3) else 0 end
$$;

-- Une contrainte s'évalue sous le rôle qui écrit, donc sous celui du
-- propriétaire des fonctions : aucun joueur n'a besoin de les appeler.
revoke execute on function public.run_words_ok(jsonb), public.run_words_ceiling(jsonb) from public, anon, authenticated;

alter table public.challenge_players add constraint challenge_players_words_ok check (public.run_words_ok(words));
alter table public.duel_pool_entries add constraint duel_pool_entries_words_ok check (public.run_words_ok(words));
alter table public.weekly_attempts add constraint weekly_attempts_words_ok check (public.run_words_ok(words));
-- L'endurance et la course se comptent en secondes : seuls les points se bornent.
alter table public.weekly_attempts add constraint weekly_attempts_value_ok
  check (metric is distinct from 'score' or value is null or value <= public.run_words_ceiling(words));

-- Le nom, l'avatar et le relevé partent chez tous les lecteurs d'un classement
-- ou d'une fiche. Au 22 décembre 2026 le plus gros avatar fait 77 octets, et le
-- plus long relevé, un script à cent cinquante et un mots, 32 Ko.
alter table public.profiles add constraint profiles_avatar_size check (avatar is null or octet_length(avatar::text) <= 2000);
alter table public.runs add constraint runs_record_size check (record is null or octet_length(record::text) <= 64000);

-- `weekly_finish` avait perdu son retrait à `anon` en changeant de signature (0134).
revoke execute on function public.weekly_finish(uuid, numeric, jsonb, text, integer, text) from public, anon;
grant execute on function public.weekly_finish(uuid, numeric, jsonb, text, integer, text) to authenticated;

-- Corps de 0133 ; le ban des classements suit le joueur.
create or replace function public.complete_merge(p_token uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_from uuid;
begin
  if auth.uid() is null then
    return;
  end if;

  delete from public.account_merges
   where token = p_token and created_at > now() - interval '1 hour'
  returning anon_id into v_from;

  if v_from is null or v_from = auth.uid() then
    return;
  end if;
  if not exists (select 1 from auth.users where id = v_from and is_anonymous) then
    return;
  end if;

  -- Un joueur écarté des classements (0160) ne s'en lave pas en se nommant.
  insert into public.board_bans (player_id, reason, created_at)
  select auth.uid(), b.reason, b.created_at from public.board_bans b where b.player_id = v_from
  on conflict (player_id) do nothing;

  update public.runs set player_id = auth.uid() where player_id = v_from;

  delete from public.word_submissions s
   where s.player_id = v_from
     and exists (
       select 1 from public.word_submissions t
        where t.player_id = auth.uid() and t.category_id = s.category_id and t.word = s.word
     );
  update public.word_submissions set player_id = auth.uid() where player_id = v_from;

  update public.challenge_players s set player_id = auth.uid()
   where s.player_id = v_from
     and not exists (
       select 1 from public.challenge_players t where t.challenge_id = s.challenge_id and t.player_id = auth.uid()
     );
  update public.challenge_reactions s set player_id = auth.uid()
   where s.player_id = v_from
     and not exists (
       select 1 from public.challenge_reactions t
        where t.challenge_id = s.challenge_id and t.player_id = auth.uid() and t.target = s.target
     );
  update public.challenges set owner = auth.uid() where owner = v_from;

  update public.profiles p
     set xp = p.xp + a.xp,
         runs = p.runs + a.runs,
         best_score = greatest(p.best_score, a.best_score),
         words_found = p.words_found + a.words_found,
         best_combo = greatest(p.best_combo, a.best_combo),
         updated_at = now()
    from public.profiles a
   where p.id = auth.uid() and a.id = v_from;

  delete from auth.users where id = v_from;
end;
$$;

-- ------------------------------------------------------- défi du moment --

-- Un joueur écarté des classements (0160) l'est aussi de celui-ci. Il s'y voit
-- encore, lui seul, comme partout ailleurs.

-- Corps de 0085.
create or replace function public.weekly_board(p_week_id date, p_lang text, p_lim integer)
returns table (rank integer, player_id uuid, display_name text, avatar jsonb, value numeric, attempts integer, me boolean)
language sql stable security definer set search_path = public as $$
  with best as (
    select a.player_id, max(a.value) as value, count(*)::integer as attempts
      from public.weekly_attempts a
      join auth.users u on u.id = a.player_id and not u.is_anonymous
     where a.week_id = public.weekly_week(p_week_id) and a.finished_at is not null
       and not exists (select 1 from public.bots b where b.id = a.player_id)
       and (a.player_id = auth.uid() or not exists (select 1 from public.board_bans k where k.player_id = a.player_id))
     group by a.player_id
  )
  select (rank() over (order by b.value desc))::integer, b.player_id, p.display_name, p.avatar, b.value, b.attempts, b.player_id = auth.uid()
    from best b
    join public.profiles p on p.id = b.player_id
   order by 1, p.display_name
   limit greatest(1, least(coalesce(p_lim, 50), 100))
$$;

-- Corps de 0105.
create or replace function public.weekly_recap(p_week_id date, p_lang text) returns jsonb
language sql stable security definer set search_path = public as $$
with mine as (
select a.n, a.day, a.value, a.metric, a.finished_at is not null as finished, a.started_at
from public.weekly_attempts a
where a.player_id = auth.uid() and a.week_id = public.weekly_week(p_week_id)
),
fin as (
select a.player_id, a.day, a.value
from public.weekly_attempts a
join auth.users u on u.id = a.player_id and not u.is_anonymous
where a.week_id = public.weekly_week(p_week_id) and a.finished_at is not null
and not exists (select 1 from public.bots b where b.id = a.player_id)
and (a.player_id = auth.uid() or not exists (select 1 from public.board_bans k where k.player_id = a.player_id))
),
best as (
select f.player_id, max(f.value) as value from fin f group by f.player_id
),
me as (select value from best where player_id = auth.uid()),
-- À la fin de chacun de mes jours joués : la meilleure tentative de chaque
-- joueur qui avait rendu une partie ce jour-là ou avant.
upto as (
select d.day, f.player_id, max(f.value) as value
from (select distinct day from fin where player_id = auth.uid()) d
join fin f on f.day <= d.day
group by d.day, f.player_id
),
ranks as (
select u.day,
(1 + count(*) filter (where u.value > (select m.value from upto m where m.day = u.day and m.player_id = auth.uid())))::integer as rank,
count(*)::integer as players
from upto u
group by u.day
)
select jsonb_build_object(
'attempts', coalesce((select jsonb_agg(jsonb_build_object(
'n', m.n, 'day', m.day, 'value', m.value, 'metric', m.metric, 'finished', m.finished) order by m.started_at) from mine m), '[]'::jsonb),
'best', (select value from me),
'rank', case
when (select value from me) is null then null
else (select 1 + count(*) from best b where b.value > (select value from me))
end,
'players', (select count(*) from best),
'ranks', coalesce((select jsonb_agg(jsonb_build_object('day', r.day, 'rank', r.rank, 'players', r.players) order by r.day) from ranks r), '[]'::jsonb)
)
$$;

-- Corps de 0085.
create or replace function public.weekly_winners(p_lang text, p_lim integer default 50)
returns table (week_id date, player_id uuid, display_name text, avatar jsonb, metric text, value numeric)
language sql stable security definer set search_path = public as $$
with closed as (
  select a.week_id, a.player_id, a.metric, a.value, a.finished_at
  from public.weekly_attempts a
  join auth.users u on u.id = a.player_id and not u.is_anonymous
  where a.finished_at is not null and a.value is not null
    and a.week_id < (select week_id from public.weekly_window())
    and not exists (select 1 from public.bots b where b.id = a.player_id)
    and (a.player_id = auth.uid() or not exists (select 1 from public.board_bans k where k.player_id = a.player_id))
),
winner as (
  select distinct on (c.week_id) c.week_id, c.player_id, c.metric, c.value
  from closed c
  order by c.week_id desc, c.value desc, c.finished_at, c.player_id
)
select w.week_id, w.player_id, p.display_name, p.avatar, w.metric, w.value
from winner w
join public.profiles p on p.id = w.player_id
order by w.week_id desc
limit greatest(1, least(coalesce(p_lim, 50), 100))
$$;

-- Corps de 0085.
-- Sans statistiques sur ses propres listes, Postgres en croit une ligne là où
-- il y en a mille sept cents et les relit en boucle : 10,9 s pour la semaine du
-- 6 décembre, au-delà des 8 s du rôle. Sans boucles imbriquées, 22 ms.
create or replace function public.weekly_measures(p_week_id date, p_lang text)
returns table (
  player_id uuid, display_name text, reached_at timestamptz, attempts integer, climb numeric, best_combo integer,
  original integer, sheep integer,
  rarest_tier integer, rarest_points integer, rarest_word text,
  fastest numeric, fastest_word text,
  longest integer, longest_word text
)
language sql stable security definer set search_path = public set enable_nestloop = off as $$
  with fin as (
    select a.player_id, a.lang, a.value, a.best_combo, a.words, a.started_at, a.finished_at
      from public.weekly_attempts a
      join auth.users u on u.id = a.player_id and not u.is_anonymous
     where a.week_id = public.weekly_week(p_week_id) and a.finished_at is not null
       and not exists (select 1 from public.bots b where b.id = a.player_id)
       and (a.player_id = auth.uid() or not exists (select 1 from public.board_bans k where k.player_id = a.player_id))
  ),
  raw as (
    select f.player_id,
           f.lang || ':' || (x ->> 'categoryId') as cat, x ->> 'key' as key, x ->> 'display' as display,
           case x ->> 'tier' when 'très rare' then 3 when 'rare' then 2 when 'peu commun' then 1 else 0 end as tier,
           coalesce((x ->> 'points')::integer, 0) as points,
           coalesce((x ->> 'seconds')::numeric, 0) as seconds,
           coalesce((x ->> 'approximate')::boolean, false) as approx
      from fin f, jsonb_array_elements(coalesce(f.words, '[]'::jsonb)) x
     where x ? 'categoryId' and x ? 'key'
  ),
  dw as (
    -- Un mot écrit deux fois garde sa réponse exacte la plus rapide, sans laisser le plan choisir.
    select distinct on (player_id, cat, key) * from raw order by player_id, cat, key, approx, seconds = 0, seconds
  ),
  crowd as (select cat, key, count(*) as n from dw group by cat, key),
  counts as (
    select d.player_id,
           count(*) filter (where c.n = 1)::integer as original,
           count(*) filter (where c.n > 1)::integer as sheep
      from dw d join crowd c using (cat, key)
     group by d.player_id
  ),
  rarest as (
    select distinct on (player_id) player_id, tier, points, display
      from dw where not approx order by player_id, tier desc, points desc, display
  ),
  fastest as (
    select distinct on (player_id) player_id, seconds, display
      from dw where not approx and seconds > 0 order by player_id, seconds, display
  ),
  longest as (
    select distinct on (player_id) player_id, length(regexp_replace(key, '[^[:alpha:]]', '', 'g')) as size, display
      from dw where not approx order by player_id, 2 desc, display
  ),
  best as (
    select distinct on (player_id) player_id, finished_at from fin order by player_id, value desc, finished_at
  ),
  firsts as (
    select distinct on (player_id) player_id, value from fin order by player_id, started_at
  ),
  agg as (
    select player_id, max(value) as best_value, max(fin.best_combo)::integer as best_combo from fin group by player_id
  ),
  tries as (
    select player_id, count(*)::integer as attempts
      from public.weekly_attempts
     where week_id = public.weekly_week(p_week_id) group by player_id
  )
  select g.player_id, p.display_name, b.finished_at, t.attempts,
         greatest(0, g.best_value - f.value), coalesce(g.best_combo, 0),
         coalesce(c.original, 0), coalesce(c.sheep, 0),
         coalesce(r.tier, 0), coalesce(r.points, 0), r.display,
         fa.seconds, fa.display,
         coalesce(l.size, 0), l.display
    from agg g
    join public.profiles p on p.id = g.player_id
    join best b using (player_id)
    join firsts f using (player_id)
    join tries t using (player_id)
    left join counts c using (player_id)
    left join rarest r using (player_id)
    left join fastest fa using (player_id)
    left join longest l using (player_id)
   order by g.player_id
$$;
