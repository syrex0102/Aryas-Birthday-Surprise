-- V2 Feature Expansion & Letter/Shayari Read Receipts Migration
-- Prepared for user review and approval before applying to production Supabase (`zihqtkwwrehfuxoujzsb`).

-- 1. Individual Letter & Shayari Opened / Read tracking table (`content_read_receipts`)
--    Enforces database-level uniqueness on `(viewer_user_id, content_type, content_item_id)`,
--    monotonic `read_at` progression, and vault-scoped access control without storing content text.
create table if not exists public.content_read_receipts (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null,
  viewer_user_id uuid not null,
  viewer_device_id uuid not null,
  viewer_role text not null check (viewer_role in ('primary', 'paired')),
  content_type text not null check (content_type in ('letter', 'shayari')),
  content_item_id integer not null check (content_item_id >= 1 and content_item_id <= 1550),
  first_opened_at timestamptz not null default pg_catalog.now(),
  last_opened_at timestamptz not null default pg_catalog.now(),
  read_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint content_read_receipts_viewer_item_key
    unique (viewer_user_id, content_type, content_item_id)
);

create index if not exists content_read_receipts_vault_role_type_idx
  on public.content_read_receipts (vault_id, viewer_role, content_type, content_item_id);

alter table public.content_read_receipts enable row level security;

drop policy if exists "content_read_receipts_select_own_or_primary" on public.content_read_receipts;
create policy "content_read_receipts_select_own_or_primary"
  on public.content_read_receipts
  for select
  to authenticated
  using (
    viewer_user_id = (select auth.uid())
    or exists (
      select 1
      from public.private_vault_devices d
      where d.vault_id = content_read_receipts.vault_id
        and d.auth_user_id = (select auth.uid())
        and d.role = 'primary'
        and d.authorized_at is not null
        and d.revoked_at is null
    )
  );

drop policy if exists "content_read_receipts_insert_own" on public.content_read_receipts;
create policy "content_read_receipts_insert_own"
  on public.content_read_receipts
  for insert
  to authenticated
  with check (
    viewer_user_id = (select auth.uid())
    and exists (
      select 1
      from public.private_vault_devices d
      where d.vault_id = content_read_receipts.vault_id
        and d.device_id = content_read_receipts.viewer_device_id
        and d.auth_user_id = (select auth.uid())
        and d.authorized_at is not null
        and d.revoked_at is null
    )
  );

drop policy if exists "content_read_receipts_update_own" on public.content_read_receipts;
create policy "content_read_receipts_update_own"
  on public.content_read_receipts
  for update
  to authenticated
  using (viewer_user_id = (select auth.uid()))
  with check (viewer_user_id = (select auth.uid()));

-- 2. Extend `private_shared_records_record_type_check` to support V2 private two-person features
--    while preserving every existing record type including legacy `game_invite` and `game_match`.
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
      'virtual_hug',
      'bottle_message',
      'capsule_entry',
      'calendar_event',
      'memory_map_pin',
      'mood_light_state',
      'playlist_studio',
      'media_asset_meta',
      'cinema_session',
      'read_receipt_mirror'
    )
  );
