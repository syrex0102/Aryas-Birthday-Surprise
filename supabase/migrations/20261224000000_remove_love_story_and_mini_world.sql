-- Remove Interactive Love Story and Shared Mini-World tables and activity types

delete from public.shared_activities
where activity_type in ('story', 'world');

alter table public.shared_activities
  drop constraint if exists shared_activities_activity_type_check;

alter table public.shared_activities
  add constraint shared_activities_activity_type_check
  check (activity_type in ('idle', 'game', 'melody', 'memories', 'messenger'));

drop trigger if exists trg_broadcast_story_progress_event on public.story_progress;
drop trigger if exists trg_broadcast_story_decisions_event on public.story_decisions;
drop trigger if exists trg_broadcast_world_sessions_event on public.world_sessions;

drop table if exists public.story_decisions;
drop table if exists public.story_progress;
drop table if exists public.world_sessions;
