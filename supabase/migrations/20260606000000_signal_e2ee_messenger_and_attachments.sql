-- Signal Protocol PQXDH + Double Ratchet Key Registry, Per-Device Envelopes,
-- Encrypted Attachment Metadata, Presence, and Revocation Hardening

create table if not exists public.private_signal_devices (
  vault_id uuid not null,
  device_id uuid not null,
  registration_id integer not null check (registration_id > 0 and registration_id <= 16380),
  identity_key text not null check (octet_length(identity_key) between 32 and 256),
  identity_fingerprint text not null check (octet_length(identity_fingerprint) between 12 and 128),
  signed_prekey_id integer not null check (signed_prekey_id >= 0),
  signed_prekey_public text not null check (octet_length(signed_prekey_public) between 32 and 256),
  signed_prekey_signature text not null check (octet_length(signed_prekey_signature) between 64 and 512),
  kyber_prekey_id integer not null check (kyber_prekey_id >= 0),
  kyber_prekey_public text not null check (octet_length(kyber_prekey_public) between 512 and 8192),
  kyber_prekey_signature text not null check (octet_length(kyber_prekey_signature) between 64 and 512),
  device_name_ciphertext text check (device_name_ciphertext is null or octet_length(device_name_ciphertext) between 4 and 4096),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (vault_id, device_id),
  foreign key (vault_id, device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade
);

create table if not exists public.private_signal_one_time_prekeys (
  vault_id uuid not null,
  device_id uuid not null,
  prekey_id integer not null check (prekey_id >= 0),
  public_key text not null check (octet_length(public_key) between 32 and 256),
  created_at timestamptz not null default now(),
  primary key (vault_id, device_id, prekey_id),
  foreign key (vault_id, device_id)
    references public.private_signal_devices (vault_id, device_id) on delete cascade
);

create index if not exists private_signal_otpk_device_created_idx
  on public.private_signal_one_time_prekeys (vault_id, device_id, created_at asc);

alter table public.private_chat_messages
  add column if not exists protocol_version smallint not null default 1 check (protocol_version in (1, 2));

alter table public.private_chat_messages
  add column if not exists message_kind text not null default 'text' check (message_kind in ('text', 'media', 'file', 'system'));

alter table public.private_chat_messages
  add column if not exists pinned_at timestamptz;

alter table public.private_chat_messages
  add column if not exists edited_at timestamptz;

create table if not exists public.private_chat_envelopes (
  message_id uuid not null,
  vault_id uuid not null,
  recipient_device_id uuid not null,
  sender_device_id uuid not null,
  ciphertext_type smallint not null check (ciphertext_type in (2, 3, 10)),
  ciphertext text not null check (octet_length(ciphertext) between 4 and 131072),
  created_at timestamptz not null default now(),
  primary key (message_id, recipient_device_id),
  foreign key (message_id)
    references public.private_chat_messages (id) on delete cascade,
  foreign key (vault_id, recipient_device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade
);

create index if not exists private_chat_envelopes_recipient_idx
  on public.private_chat_envelopes (vault_id, recipient_device_id, created_at desc);

create table if not exists public.private_chat_attachments (
  id uuid primary key,
  vault_id uuid not null,
  uploader_device_id uuid not null,
  storage_path text not null check (octet_length(storage_path) between 8 and 512),
  ciphertext_sha256 text not null check (ciphertext_sha256 ~ '^[a-f0-9]{64}$'),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  created_at timestamptz not null default now(),
  foreign key (vault_id, uploader_device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade
);

create index if not exists private_chat_attachments_vault_idx
  on public.private_chat_attachments (vault_id, created_at desc);

alter table public.private_diary_entries
  add column if not exists key_version smallint not null default 1 check (key_version in (1, 2));

create table if not exists public.private_diary_envelopes (
  entry_id uuid not null,
  vault_id uuid not null,
  recipient_device_id uuid not null,
  sender_device_id uuid not null,
  ciphertext_type smallint not null check (ciphertext_type in (2, 3, 10)),
  wrapped_key_ciphertext text not null check (octet_length(wrapped_key_ciphertext) between 4 and 16384),
  updated_at timestamptz not null default now(),
  primary key (entry_id, recipient_device_id),
  foreign key (entry_id)
    references public.private_diary_entries (id) on delete cascade,
  foreign key (vault_id, recipient_device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade
);

create index if not exists private_diary_envelopes_recipient_idx
  on public.private_diary_envelopes (vault_id, recipient_device_id, updated_at desc);

-- Private storage bucket for ciphertext-only Messenger attachments (never public)
insert into storage.buckets (id, name, public)
values ('private-chat-media', 'private-chat-media', false)
on conflict (id) do update set public = false;

alter table public.private_signal_devices enable row level security;
alter table public.private_signal_one_time_prekeys enable row level security;
alter table public.private_chat_envelopes enable row level security;
alter table public.private_chat_attachments enable row level security;
alter table public.private_diary_envelopes enable row level security;

revoke all on public.private_signal_devices,
  public.private_signal_one_time_prekeys,
  public.private_chat_envelopes,
  public.private_chat_attachments,
  public.private_diary_envelopes
  from public, anon, authenticated;

grant select, insert, update, delete on public.private_signal_devices,
  public.private_signal_one_time_prekeys,
  public.private_chat_envelopes,
  public.private_chat_attachments,
  public.private_diary_envelopes
  to service_role;

-- Atomically consume at most 1 one-time prekey for a verified, non-revoked target device
create or replace function public.consume_signal_prekey_bundle(
  p_vault_id uuid,
  p_requester_device_id uuid,
  p_target_device_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_signal public.private_signal_devices%rowtype;
  v_otpk_id integer;
  v_otpk_pub text;
begin
  if not exists (
    select 1
    from public.private_vault_devices
    where vault_id = p_vault_id
      and device_id = p_requester_device_id
      and authorized_at is not null
      and revoked_at is null
  ) then
    raise exception 'requester_device_not_authorized';
  end if;

  if not exists (
    select 1
    from public.private_vault_devices
    where vault_id = p_vault_id
      and device_id = p_target_device_id
      and authorized_at is not null
      and revoked_at is null
  ) then
    raise exception 'target_device_not_authorized';
  end if;

  select *
  into v_signal
  from public.private_signal_devices
  where vault_id = p_vault_id
    and device_id = p_target_device_id;

  if not found then
    return null;
  end if;

  with picked as (
    select prekey_id
    from public.private_signal_one_time_prekeys
    where vault_id = p_vault_id
      and device_id = p_target_device_id
    order by created_at asc, prekey_id asc
    limit 1
    for update skip locked
  )
  delete from public.private_signal_one_time_prekeys otpk
  using picked
  where otpk.vault_id = p_vault_id
    and otpk.device_id = p_target_device_id
    and otpk.prekey_id = picked.prekey_id
  returning otpk.prekey_id, otpk.public_key
  into v_otpk_id, v_otpk_pub;

  return jsonb_build_object(
    'deviceId', v_signal.device_id,
    'registrationId', v_signal.registration_id,
    'identityKey', v_signal.identity_key,
    'identityFingerprint', v_signal.identity_fingerprint,
    'signedPreKeyId', v_signal.signed_prekey_id,
    'signedPreKeyPublic', v_signal.signed_prekey_public,
    'signedPreKeySignature', v_signal.signed_prekey_signature,
    'kyberPreKeyId', v_signal.kyber_prekey_id,
    'kyberPreKeyPublic', v_signal.kyber_prekey_public,
    'kyberPreKeySignature', v_signal.kyber_prekey_signature,
    'preKeyId', v_otpk_id,
    'preKeyPublic', v_otpk_pub
  );
end;
$$;

revoke all on function public.consume_signal_prekey_bundle(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.consume_signal_prekey_bundle(uuid, uuid, uuid)
  to service_role;

-- Harden ACK RPC so revoked or unauthorized devices can never record receipts
create or replace function public.private_vault_ack_chat_messages(
  p_vault_id uuid,
  p_device_id uuid,
  p_delivered_ids uuid[],
  p_read_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now text := to_char(pg_catalog.now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_device_key text := p_device_id::text;
  v_updated integer := 0;
  v_extra integer := 0;
begin
  if not exists (
    select 1
    from public.private_vault_devices
    where vault_id = p_vault_id
      and device_id = p_device_id
      and authorized_at is not null
      and revoked_at is null
  ) then
    raise exception 'device_revoked';
  end if;

  if coalesce(array_length(p_delivered_ids, 1), 0) > 0 then
    update public.private_chat_messages
    set delivered_to = delivered_to || jsonb_build_object(v_device_key, v_now),
        updated_at = pg_catalog.now()
    where vault_id = p_vault_id
      and id = any(p_delivered_ids)
      and sender_device_id <> p_device_id
      and not (delivered_to ? v_device_key);
    get diagnostics v_updated = row_count;
  end if;

  if coalesce(array_length(p_read_ids, 1), 0) > 0 then
    update public.private_chat_messages
    set delivered_to = case
          when delivered_to ? v_device_key then delivered_to
          else delivered_to || jsonb_build_object(v_device_key, v_now)
        end,
        read_by = read_by || jsonb_build_object(v_device_key, v_now),
        updated_at = pg_catalog.now()
    where vault_id = p_vault_id
      and id = any(p_read_ids)
      and sender_device_id <> p_device_id
      and not (read_by ? v_device_key);
    get diagnostics v_extra = row_count;
    v_updated := v_updated + v_extra;
  end if;

  return v_updated;
end;
$$;

revoke all on function public.private_vault_ack_chat_messages(uuid, uuid, uuid[], uuid[])
  from public, anon, authenticated;
grant execute on function public.private_vault_ack_chat_messages(uuid, uuid, uuid[], uuid[])
  to service_role;

-- Extend device revocation cleanup to Signal keys and future recipient envelopes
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
  set status = 'rejected'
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
end;
$$;

revoke all on function public.revoke_private_vault_device(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.revoke_private_vault_device(uuid, uuid, uuid)
  to service_role;
