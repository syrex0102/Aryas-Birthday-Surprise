-- Remove Together Mode (shared_activities) and Couple Avatars (couple_avatars)

drop trigger if exists trg_broadcast_shared_activities_event on public.shared_activities;
drop trigger if exists trg_broadcast_couple_avatars_event on public.couple_avatars;

drop table if exists public.shared_activities;
drop table if exists public.couple_avatars;
