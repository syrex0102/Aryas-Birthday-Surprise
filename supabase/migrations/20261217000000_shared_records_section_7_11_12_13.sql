-- Reversible, additive change: allow new encrypted shared record types used by
-- Arya Snaps (arya_snap), profile photo sync (profile_avatar), game
-- invitations/matches (game_invite, game_match) and shared music sync
-- (music_playback, music_playlist).
--
-- Existing rows and policies are untouched. No data is deleted.

alter table public.private_shared_records
  drop constraint if exists private_shared_records_record_type_check;

alter table public.private_shared_records
  add constraint private_shared_records_record_type_check check (
    record_type in (
      'milestone',
      'open_when',
      'mood_status',
      'scheduled_message',
      'memory_moment',
      'poll',
      'listening_state',
      'song_memory',
      'time_capsule',
      'diary_meta',
      'messenger_reaction',
      'messenger_reminder',
      'arya_snap',
      'profile_avatar',
      'game_invite',
      'game_match',
      'music_playback',
      'music_playlist'
    )
  );
