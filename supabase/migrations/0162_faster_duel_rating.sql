-- Speed up duel_badges, duel_placed, duel_population, duel_rating_json and
-- duel_my_rating by reading the four ranked.decay* game_config entries once per
-- call instead of calling game_config_value() (plpgsql SECURITY DEFINER) four
-- times per row of duel_ratings, and indexing duel_seats(player) for the
-- unsettled-ranked-table lookup in duel_my_rating.

create index if not exists duel_seats_player_idx
  on public.duel_seats (player)
  where player is not null;

create or replace function public.duel_population()
 returns table(gold integer, diamond integer)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_cap integer := public.game_config_value('ranked.decayCap', 150)::int;
  v_per_day integer := public.game_config_value('ranked.decayPerDay', 5)::int;
  v_grace integer := public.game_config_value('ranked.decayGraceDays', 7)::int;
  v_floor integer := public.game_config_value('ranked.decayFloor', 950)::int;
begin
  return query
  select count(*) filter (where e.rating >= 1100)::int,
         count(*) filter (where e.rating >= 1400)::int
    from public.duel_ratings r
    cross join lateral (
      select greatest(
        r.rating - least(
          v_cap,
          v_per_day * greatest(0, floor(extract(epoch from now() - coalesce(r.last_played_at, now())) / 86400)::int - v_grace)
        ),
        least(r.rating, v_floor)
      )::int as rating
    ) e
   where r.games >= 1
     and not exists (select 1 from public.bots b where b.id = r.player);
end;
$function$;

create or replace function public.duel_placed()
 returns table(player uuid, name text, avatar jsonb, rating integer, games integer, wins integer, rk bigint)
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_cap integer := public.game_config_value('ranked.decayCap', 150)::int;
  v_per_day integer := public.game_config_value('ranked.decayPerDay', 5)::int;
  v_grace integer := public.game_config_value('ranked.decayGraceDays', 7)::int;
  v_floor integer := public.game_config_value('ranked.decayFloor', 950)::int;
begin
  return query
  select r.player, p.display_name, to_jsonb(p.avatar), e.rating, r.games, r.wins,
         rank() over (order by e.rating desc)
    from public.duel_ratings r
    join public.profiles p on p.id = r.player
    cross join lateral (
      select greatest(
        r.rating - least(
          v_cap,
          v_per_day * greatest(0, floor(extract(epoch from now() - coalesce(r.last_played_at, now())) / 86400)::int - v_grace)
        ),
        least(r.rating, v_floor)
      )::int as rating
    ) e
   where r.games >= 1
     and not exists (select 1 from public.bots b where b.id = r.player);
end;
$function$;

create or replace function public.duel_rating_json(p_player uuid)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_cap integer := public.game_config_value('ranked.decayCap', 150)::int;
  v_per_day integer := public.game_config_value('ranked.decayPerDay', 5)::int;
  v_grace integer := public.game_config_value('ranked.decayGraceDays', 7)::int;
  v_floor integer := public.game_config_value('ranked.decayFloor', 950)::int;
  v_row public.duel_ratings;
  v_rating integer;
  v_rank bigint;
  v_masters boolean;
begin
  select * into v_row from public.duel_ratings where player = p_player;
  if not found then
    v_rating := public.duel_start_rating();
    v_rank := null;
  else
    v_rating := greatest(
      v_row.rating - least(
        v_cap,
        v_per_day * greatest(0, floor(extract(epoch from now() - coalesce(v_row.last_played_at, now())) / 86400)::int - v_grace)
      ),
      least(v_row.rating, v_floor)
    )::int;
    if v_row.games >= 1 then
      select count(*) + 1 into v_rank
        from public.duel_ratings o
       where o.games >= 1
         and greatest(
           o.rating - least(
             v_cap,
             v_per_day * greatest(0, floor(extract(epoch from now() - coalesce(o.last_played_at, now())) / 86400)::int - v_grace)
           ),
           least(o.rating, v_floor)
         )::int > v_rating;
    end if;
  end if;

  v_masters := public.duel_masters_open();

  return jsonb_build_object(
    'rating', v_rating,
    'games', coalesce(v_row.games, 0),
    'wins', coalesce(v_row.wins, 0),
    'peak', coalesce(v_row.peak, public.duel_start_rating()),
    'masters', v_masters,
    'rank', v_rank
  );
end;
$function$;
