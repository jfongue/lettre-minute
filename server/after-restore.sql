-- Replayed on the self-hosted database after every restore of the hosted
-- project's dump (docs/self-hosting.md). A data dump made by the Supabase CLI
-- carries neither the cron schema nor the policies of the realtime schema.

-- The duel's private Broadcast channels (0121): without this policy the
-- Realtime doorbell is refused and every duel falls back on polling.
drop policy if exists duel_channels_listen on realtime.messages;
create policy duel_channels_listen on realtime.messages for select to authenticated
  using (
    extension = 'broadcast'
    and (
      realtime.topic() = 'duel-invites:' || auth.uid()::text
      or public.duel_channel_member(realtime.topic())
    )
  );

-- The dump skips the auth schema, and with it the game's triggers on
-- auth.users: without them a new account gets no profile (its runs and
-- saves fail on their foreign key) and an invited address no friend. Missed
-- by the cutover of 18 December 2026, put back by hand that afternoon.
drop trigger if exists duel_seats_left_on_delete on auth.users;
create trigger duel_seats_left_on_delete before delete on auth.users
  for each row execute function public.duel_seats_left_on_delete();
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
drop trigger if exists on_auth_user_invited on auth.users;
create trigger on_auth_user_invited after insert or update of email on auth.users
  for each row execute function public.befriend_invited();

-- The vault names the hosted project's Edge functions: point it at this
-- server's own, or a rehearsal copy would wake the live ones.
select vault.update_secret(id, 'http://api-gw:8000/functions/v1/' ||
  case name when 'push_url' then 'push' when 'ideas_url' then 'ideas' else 'invite' end)
from vault.secrets where name in ('push_url', 'ideas_url', 'invites_url');

-- The live project's pg_cron jobs, read from cron.job on 2026-12-18.
select cron.unschedule(jobname) from cron.job;
select cron.schedule('house-bots', '17 * * * *', $$select public.bots_play()$$);
select cron.schedule('push-challenges', '*/2 * * * *', $$select public.push_tick()$$);
select cron.schedule('ideas-digest', '0 7 * * *', $$select public.kick_ideas()$$);
select cron.schedule('invites-retry', '*/15 * * * *', $$select public.kick_invites()$$);
select cron.schedule('discoveries-all', '41 2 * * *', $$set statement_timeout = '120s'; select public.refresh_discoveries()$$);
select cron.schedule('cron-history-purge', '30 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
select cron.schedule('boards-cache', '*/5 * * * *', $$set statement_timeout = '50s'; select public.refresh_boards(false)$$);
select cron.schedule('boards-cache-heavy', '7 * * * *', $$set statement_timeout = '120s'; select public.refresh_boards(true)$$);
select cron.schedule('word-popularity', '23 2 * * *', $$set statement_timeout = '120s'; select public.refresh_word_popularity()$$);

-- The three that send pushes and mails wait for the cutover itself:
--   update cron.job set active = true
--   where jobname in ('push-challenges', 'ideas-digest', 'invites-retry');
update cron.job set active = false
where jobname in ('push-challenges', 'ideas-digest', 'invites-retry');
