-- Permanent Anup/Paired Display Names, Private Voice & Video Calls,
-- 1,550 Letters & Shayari Reading Progress, Private Diary Isolation,
-- and Encrypted Pair Synchronization Records

create table if not exists public.private_vault_identities (
  vault_id uuid primary key,
  primary_permanent_name text not null default 'Anup'
    check (primary_permanent_name = 'Anup'),
  paired_permanent_name text
    check (
      paired_permanent_name is null
      or (
        char_length(btrim(paired_permanent_name)) between 1 and 32
        and lower(btrim(paired_permanent_name)) <> 'anup'
      )
    ),
  paired_name_locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.private_pair_profiles
  add column if not exists permanent_name text;

alter table public.private_pair_profiles
  add column if not exists locked_at timestamptz;

create or replace function public.enforce_private_vault_identity_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.primary_permanent_name := 'Anup';
  if tg_op = 'UPDATE' and old.paired_permanent_name is not null then
    if new.paired_permanent_name is distinct from old.paired_permanent_name then
      raise exception 'paired_permanent_name_immutable';
    end if;
    if old.paired_name_locked_at is not null and new.paired_name_locked_at is null then
      raise exception 'paired_permanent_name_immutable';
    end if;
  end if;
  if new.paired_permanent_name is not null then
    new.paired_permanent_name := btrim(new.paired_permanent_name);
    if char_length(new.paired_permanent_name) < 1 or char_length(new.paired_permanent_name) > 32 then
      raise exception 'invalid_permanent_display_name';
    end if;
    if lower(new.paired_permanent_name) = 'anup' then
      raise exception 'primary_name_reserved_for_primary';
    end if;
    new.paired_name_locked_at := coalesce(new.paired_name_locked_at, pg_catalog.now());
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_private_vault_identity_rules on public.private_vault_identities;
create trigger trg_enforce_private_vault_identity_rules
before insert or update on public.private_vault_identities
for each row execute function public.enforce_private_vault_identity_rules();

create or replace function public.enforce_private_pair_profile_immutability()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role = 'primary' then
    if tg_op = 'UPDATE' and old.permanent_name is not null and new.permanent_name is distinct from 'Anup' then
      raise exception 'primary_permanent_name_immutable';
    end if;
    new.permanent_name := 'Anup';
    new.locked_at := coalesce(case when tg_op = 'UPDATE' then old.locked_at else null end, new.locked_at, pg_catalog.now());
    return new;
  end if;

  if new.permanent_name is not null then
    new.permanent_name := btrim(new.permanent_name);
    if lower(new.permanent_name) = 'anup' then
      raise exception 'primary_name_reserved_for_primary';
    end if;
    if char_length(new.permanent_name) < 1 or char_length(new.permanent_name) > 32 then
      raise exception 'invalid_permanent_display_name';
    end if;
    if tg_op = 'UPDATE' and old.permanent_name is not null and new.permanent_name is distinct from old.permanent_name then
      raise exception 'paired_permanent_name_immutable';
    end if;
    new.locked_at := coalesce(case when tg_op = 'UPDATE' then old.locked_at else null end, new.locked_at, pg_catalog.now());
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_private_pair_profile_immutability on public.private_pair_profiles;
create trigger trg_enforce_private_pair_profile_immutability
before insert or update on public.private_pair_profiles
for each row execute function public.enforce_private_pair_profile_immutability();

create or replace function public.register_permanent_display_name(
  p_vault_id uuid,
  p_device_id uuid,
  p_role text,
  p_requested_name text,
  p_ciphertext text
)
returns table (
  canonical_name text,
  already_locked boolean
)
language plpgsql
set search_path = ''
as $$
declare
  v_identity public.private_vault_identities%rowtype;
  v_cleaned text;
  v_now timestamptz := pg_catalog.now();
  v_was_locked boolean := false;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_vault_id::text));

  insert into public.private_vault_identities (vault_id, primary_permanent_name)
  values (p_vault_id, 'Anup')
  on conflict (vault_id) do nothing;

  select *
  into v_identity
  from public.private_vault_identities
  where vault_id = p_vault_id
  for update;

  if p_role = 'primary' then
    if p_requested_name is not null and lower(btrim(p_requested_name)) <> 'anup' then
      raise exception 'primary_permanent_name_immutable';
    end if;
    insert into public.private_pair_profiles (
      vault_id,
      device_id,
      role,
      display_name_ciphertext,
      permanent_name,
      locked_at,
      updated_at
    ) values (
      p_vault_id,
      p_device_id,
      'primary',
      p_ciphertext,
      'Anup',
      v_now,
      v_now
    )
    on conflict (vault_id, device_id) do update
    set permanent_name = 'Anup',
        display_name_ciphertext = case
          when public.private_pair_profiles.locked_at is null then excluded.display_name_ciphertext
          else public.private_pair_profiles.display_name_ciphertext
        end,
        locked_at = coalesce(public.private_pair_profiles.locked_at, excluded.locked_at),
        updated_at = v_now;

    canonical_name := 'Anup';
    already_locked := true;
    return next;
    return;
  end if;

  if p_role <> 'paired' then
    raise exception 'invalid_device_role';
  end if;

  v_cleaned := btrim(coalesce(p_requested_name, ''));
  if v_identity.paired_permanent_name is not null then
    v_was_locked := true;
    if v_cleaned <> '' and v_cleaned <> v_identity.paired_permanent_name then
      raise exception 'paired_permanent_name_immutable';
    end if;
    v_cleaned := v_identity.paired_permanent_name;
  else
    if char_length(v_cleaned) < 1 or char_length(v_cleaned) > 32 then
      raise exception 'invalid_permanent_display_name';
    end if;
    if lower(v_cleaned) = 'anup' then
      raise exception 'primary_name_reserved_for_primary';
    end if;
    update public.private_vault_identities
    set paired_permanent_name = v_cleaned,
        paired_name_locked_at = v_now,
        updated_at = v_now
    where vault_id = p_vault_id;
  end if;

  insert into public.private_pair_profiles (
    vault_id,
    device_id,
    role,
    display_name_ciphertext,
    permanent_name,
    locked_at,
    updated_at
  ) values (
    p_vault_id,
    p_device_id,
    'paired',
    p_ciphertext,
    v_cleaned,
    v_now,
    v_now
  )
  on conflict (vault_id, device_id) do update
  set permanent_name = v_cleaned,
      display_name_ciphertext = case
        when public.private_pair_profiles.locked_at is null then excluded.display_name_ciphertext
        else public.private_pair_profiles.display_name_ciphertext
      end,
      locked_at = coalesce(public.private_pair_profiles.locked_at, excluded.locked_at),
      updated_at = v_now;

  canonical_name := v_cleaned;
  already_locked := v_was_locked;
  return next;
end;
$$;

-- Non-destructive backfill for existing vault identities and primary profiles
insert into public.private_vault_identities (vault_id, primary_permanent_name)
select distinct vault_id, 'Anup'
from public.private_vault_devices
on conflict (vault_id) do nothing;

update public.private_pair_profiles
set permanent_name = 'Anup',
    locked_at = coalesce(locked_at, updated_at, now())
where role = 'primary'
  and permanent_name is null;

-- Private vs Shared Diary visibility (existing legacy rows stay 'shared'; new entries default 'private' at write time)
alter table public.private_diary_entries
  add column if not exists visibility text not null default 'shared'
  check (visibility in ('private', 'shared'));

create index if not exists private_diary_vault_visibility_idx
  on public.private_diary_entries (vault_id, visibility, author_role, updated_at desc);

-- Expand allowed Messenger kinds non-destructively (keeps existing rows intact)
alter table public.private_chat_messages
  drop constraint if exists private_chat_messages_message_kind_check;

alter table public.private_chat_messages
  add constraint private_chat_messages_message_kind_check
  check (message_kind in ('text', 'media', 'file', 'system', 'voice', 'video', 'poll', 'contact', 'postcard', 'sticker', 'capsule'));

-- Authoritative Voice & Video Call Sessions + Encrypted Signaling (zero media capture/storage)
create table if not exists public.private_call_sessions (
  id uuid primary key,
  vault_id uuid not null,
  caller_device_id uuid not null,
  caller_role text not null check (caller_role in ('primary', 'paired')),
  callee_device_id uuid,
  callee_role text check (callee_role is null or callee_role in ('primary', 'paired')),
  call_type text not null check (call_type in ('voice', 'video')),
  status text not null check (status in ('ringing', 'connecting', 'connected', 'ended', 'missed', 'rejected', 'failed', 'cancelled')),
  end_reason text,
  started_at timestamptz not null default now(),
  connected_at timestamptz,
  ended_at timestamptz,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  duration_uncertain boolean not null default false,
  updated_at timestamptz not null default now(),
  foreign key (vault_id, caller_device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade
);

create index if not exists private_call_sessions_vault_started_idx
  on public.private_call_sessions (vault_id, started_at desc, id desc);

create table if not exists public.private_call_signals (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.private_call_sessions (id) on delete cascade,
  vault_id uuid not null,
  sender_device_id uuid not null,
  target_device_id uuid,
  signal_kind text not null check (signal_kind in ('offer', 'answer', 'ice', 'renegotiate', 'hangup', 'busy', 'connected_ack')),
  payload_ciphertext text not null check (octet_length(payload_ciphertext) between 4 and 65536),
  created_at timestamptz not null default now(),
  foreign key (vault_id, sender_device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade
);

create index if not exists private_call_signals_call_created_idx
  on public.private_call_signals (call_id, created_at asc);

-- Unique 1,550 Love Letters & 1,550 Shayari Reading Progress
create table if not exists public.private_reading_progress (
  vault_id uuid not null,
  category text not null check (category in ('letter', 'shayari')),
  item_id integer not null check (item_id >= 1 and item_id <= 1550),
  first_opened_by_device_id uuid not null,
  opened_at timestamptz not null default now(),
  primary key (vault_id, category, item_id),
  foreign key (vault_id, first_opened_by_device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade
);

create index if not exists private_reading_progress_vault_cat_idx
  on public.private_reading_progress (vault_id, category, opened_at desc);

-- Encrypted Shared Feature Records (Open When, Moments, Mood, Polls, Reminders, Reactions, Time Capsule, Listening Together, Song Memories)
create table if not exists public.private_shared_records (
  vault_id uuid not null,
  record_type text not null check (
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
      'messenger_reminder'
    )
  ),
  id text not null check (octet_length(id) between 1 and 128),
  owner_device_id uuid not null,
  owner_role text not null check (owner_role in ('primary', 'paired')),
  ciphertext text not null check (octet_length(ciphertext) between 4 and 131072),
  unlock_at timestamptz,
  version bigint not null default 1 check (version >= 1),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (vault_id, record_type, id),
  foreign key (vault_id, owner_device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade
);

create index if not exists private_shared_records_vault_updated_idx
  on public.private_shared_records (vault_id, record_type, updated_at desc);

-- RLS & Privilege Hardening on all new tables and routines
alter table public.private_vault_identities enable row level security;
alter table public.private_call_sessions enable row level security;
alter table public.private_call_signals enable row level security;
alter table public.private_reading_progress enable row level security;
alter table public.private_shared_records enable row level security;

revoke all on public.private_vault_identities,
  public.private_call_sessions,
  public.private_call_signals,
  public.private_reading_progress,
  public.private_shared_records
  from public, anon, authenticated;

grant select, insert, update, delete on public.private_vault_identities,
  public.private_call_sessions,
  public.private_call_signals,
  public.private_reading_progress,
  public.private_shared_records
  to service_role;

revoke all on function public.enforce_private_vault_identity_rules() from public, anon, authenticated;
revoke all on function public.enforce_private_pair_profile_immutability() from public, anon, authenticated;
revoke all on function public.register_permanent_display_name(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.register_permanent_display_name(uuid, uuid, text, text, text) to service_role;
