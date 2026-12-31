-- Phase 2 + Phase 4/5/6 additive backend schema update:
-- 1) Ensure device revocation clears private_push_tokens (preventing 409 push re-registration errors)
--    and private_pair_profiles so re-pairing works cleanly with fresh credentials.
-- 2) Extend private_shared_records.record_type and private_push_events.event_kind
--    to support the new private two-person romantic & communication features without touching existing records.

create or replace function public.revoke_private_vault_device(
  p_vault_id uuid,
  p_device_id uuid,
  p_primary_auth_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.private_vault_devices
    where vault_id = p_vault_id
      and auth_user_id = p_primary_auth_user_id
      and role = 'primary'
      and revoked_at is null
  ) then
    raise exception 'primary_device_not_authorized';
  end if;

  update public.private_vault_devices
  set revoked_at = pg_catalog.now()
  where vault_id = p_vault_id
    and device_id = p_device_id
    and role = 'paired'
    and revoked_at is null;

  if not found then
    raise exception 'paired_device_not_found';
  end if;

  update public.private_vault_pairing_requests
  set status = 'rejected',
      envelope = null,
      signature = null
  where vault_id = p_vault_id
    and device_id = p_device_id
    and status in ('pending', 'approved');

  delete from public.private_vault_device_sync_state
  where vault_id = p_vault_id
    and device_id = p_device_id;

  delete from public.private_signal_one_time_prekeys
  where vault_id = p_vault_id
    and device_id = p_device_id;

  delete from public.private_signal_devices
  where vault_id = p_vault_id
    and device_id = p_device_id;

  delete from public.private_chat_envelopes
  where vault_id = p_vault_id
    and recipient_device_id = p_device_id;

  delete from public.private_diary_envelopes
  where vault_id = p_vault_id
    and recipient_device_id = p_device_id;

  delete from public.private_push_tokens
  where vault_id = p_vault_id
    and device_id = p_device_id;

  delete from public.private_pair_profiles
  where vault_id = p_vault_id
    and device_id = p_device_id;
end;
$$;

revoke all on function public.revoke_private_vault_device(uuid, uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.revoke_private_vault_device(uuid, uuid, uuid)
  to service_role;

alter table public.private_shared_records
  drop constraint if exists private_shared_records_record_type_check;

alter table public.private_shared_records
  add constraint private_shared_records_record_type_check
  check (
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
      'music_playlist',
      'constellation_star',
      'scrapbook_page',
      'heartbeat_pulse',
      'date_night_session',
      'mystery_envelope',
      'voice_memory',
      'video_memory',
      'shared_canvas',
      'virtual_hug'
    )
  );

alter table public.private_push_events
  drop constraint if exists private_push_events_event_kind_check;

alter table public.private_push_events
  add constraint private_push_events_event_kind_check
  check (
    event_kind in (
      'message',
      'incoming_call',
      'call_dismiss',
      'game_invite',
      'surprise_unlocked',
      'heartbeat_hug',
      'date_night'
    )
  );
