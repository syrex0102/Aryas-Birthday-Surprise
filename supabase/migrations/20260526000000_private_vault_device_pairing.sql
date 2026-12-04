create table if not exists public.private_vault_devices (
  vault_id uuid not null,
  device_id uuid not null,
  auth_user_id uuid not null unique references auth.users (id) on delete cascade,
  role text not null check (role in ('primary', 'paired')),
  hpke_public_keyset text not null,
  signing_public_keyset text not null,
  fingerprint text not null check (fingerprint ~ '^[A-F0-9]{20}$'),
  created_at timestamptz not null default now(),
  authorized_at timestamptz,
  revoked_at timestamptz,
  primary key (vault_id, device_id)
);

create unique index if not exists private_vault_one_primary_per_vault
  on public.private_vault_devices (vault_id)
  where role = 'primary';

create table if not exists public.private_vault_invitations (
  id uuid primary key,
  vault_id uuid not null,
  primary_device_id uuid not null,
  token_hash text not null check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  foreign key (vault_id, primary_device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade
);

create index if not exists private_vault_invitations_expiry
  on public.private_vault_invitations (expires_at);

create table if not exists public.private_vault_pairing_requests (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null unique
    references public.private_vault_invitations (id) on delete cascade,
  vault_id uuid not null,
  primary_device_id uuid not null,
  device_id uuid not null,
  auth_user_id uuid not null references auth.users (id) on delete cascade,
  hpke_public_keyset text not null,
  signing_public_keyset text not null,
  fingerprint text not null check (fingerprint ~ '^[A-F0-9]{20}$'),
  status text not null check (status in ('pending', 'approved', 'rejected')),
  envelope text,
  signature text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  foreign key (vault_id, primary_device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade,
  check (
    (status = 'approved' and envelope is not null and signature is not null)
    or (status <> 'approved' and envelope is null and signature is null)
  )
);

create index if not exists private_vault_pairing_requests_primary
  on public.private_vault_pairing_requests (vault_id, primary_device_id, status, expires_at);

create table if not exists public.private_vault_device_sync_state (
  vault_id uuid not null,
  device_id uuid not null,
  ciphertext text not null,
  updated_at timestamptz not null default now(),
  primary key (vault_id, device_id),
  foreign key (vault_id, device_id)
    references public.private_vault_devices (vault_id, device_id) on delete cascade,
  check (octet_length(ciphertext) <= 1048576)
);

alter table public.private_vault_devices enable row level security;
alter table public.private_vault_invitations enable row level security;
alter table public.private_vault_pairing_requests enable row level security;
alter table public.private_vault_device_sync_state enable row level security;

revoke all on public.private_vault_devices,
  public.private_vault_invitations,
  public.private_vault_pairing_requests,
  public.private_vault_device_sync_state
  from public, anon, authenticated;

grant select, insert, update, delete on public.private_vault_devices,
  public.private_vault_invitations,
  public.private_vault_pairing_requests,
  public.private_vault_device_sync_state
  to service_role;

create or replace function public.consume_private_vault_invitation(
  p_invitation_id uuid,
  p_vault_id uuid,
  p_token_hash text,
  p_auth_user_id uuid,
  p_device_id uuid,
  p_hpke_public_keyset text,
  p_signing_public_keyset text,
  p_fingerprint text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invitation public.private_vault_invitations%rowtype;
  v_request_id uuid;
begin
  select request.id
  into v_request_id
  from public.private_vault_pairing_requests as request
  join public.private_vault_invitations as invitation
    on invitation.id = request.invitation_id
  where request.invitation_id = p_invitation_id
    and request.auth_user_id = p_auth_user_id
    and request.device_id = p_device_id
    and request.vault_id = p_vault_id
    and request.hpke_public_keyset = p_hpke_public_keyset
    and request.signing_public_keyset = p_signing_public_keyset
    and request.fingerprint = p_fingerprint
    and request.status in ('pending', 'approved')
    and invitation.token_hash = p_token_hash
    and (request.status = 'approved' or invitation.expires_at > pg_catalog.now());

  if found then
    return v_request_id;
  end if;

  if exists (
    select 1
    from public.private_vault_devices
    where auth_user_id = p_auth_user_id
      and revoked_at is null
  ) then
    raise exception 'device_already_registered';
  end if;

  update public.private_vault_invitations
  set consumed_at = pg_catalog.now()
  where id = p_invitation_id
    and vault_id = p_vault_id
    and token_hash = p_token_hash
    and consumed_at is null
    and expires_at > pg_catalog.now()
  returning * into v_invitation;

  if not found then
    raise exception 'invitation_invalid_expired_or_used';
  end if;

  insert into public.private_vault_pairing_requests (
    invitation_id,
    vault_id,
    primary_device_id,
    device_id,
    auth_user_id,
    hpke_public_keyset,
    signing_public_keyset,
    fingerprint,
    status,
    expires_at
  ) values (
    v_invitation.id,
    v_invitation.vault_id,
    v_invitation.primary_device_id,
    p_device_id,
    p_auth_user_id,
    p_hpke_public_keyset,
    p_signing_public_keyset,
    p_fingerprint,
    'pending',
    least(v_invitation.expires_at, pg_catalog.now() + interval '10 minutes')
  )
  returning id into v_request_id;

  return v_request_id;
end;
$$;

create or replace function public.approve_private_vault_pairing(
  p_request_id uuid,
  p_primary_auth_user_id uuid,
  p_envelope text,
  p_signature text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.private_vault_pairing_requests%rowtype;
begin
  select *
  into v_request
  from public.private_vault_pairing_requests
  where id = p_request_id
  for update;

  if not found
    or v_request.status <> 'pending'
    or v_request.expires_at <= pg_catalog.now()
  then
    raise exception 'pairing_request_invalid_expired_or_resolved';
  end if;

  if not exists (
    select 1
    from public.private_vault_devices
    where vault_id = v_request.vault_id
      and device_id = v_request.primary_device_id
      and auth_user_id = p_primary_auth_user_id
      and role = 'primary'
      and revoked_at is null
  ) then
    raise exception 'primary_device_not_authorized';
  end if;

  update public.private_vault_pairing_requests
  set status = 'approved',
      envelope = p_envelope,
      signature = p_signature
  where id = p_request_id;

  insert into public.private_vault_devices (
    vault_id,
    device_id,
    auth_user_id,
    role,
    hpke_public_keyset,
    signing_public_keyset,
    fingerprint,
    authorized_at
  ) values (
    v_request.vault_id,
    v_request.device_id,
    v_request.auth_user_id,
    'paired',
    v_request.hpke_public_keyset,
    v_request.signing_public_keyset,
    v_request.fingerprint,
    null
  );
end;
$$;

create or replace function public.confirm_private_vault_pairing(
  p_request_id uuid,
  p_auth_user_id uuid,
  p_vault_id uuid,
  p_device_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.private_vault_pairing_requests%rowtype;
  v_device public.private_vault_devices%rowtype;
begin
  select *
  into v_request
  from public.private_vault_pairing_requests
  where id = p_request_id
    and auth_user_id = p_auth_user_id
    and vault_id = p_vault_id
    and device_id = p_device_id
    and status = 'approved'
    and expires_at > pg_catalog.now()
  for update;

  if not found then
    raise exception 'approved_pairing_request_not_found';
  end if;

  select *
  into v_device
  from public.private_vault_devices
  where vault_id = p_vault_id
    and device_id = p_device_id
    and auth_user_id = p_auth_user_id
    and role = 'paired'
    and revoked_at is null
  for update;

  if not found then
    raise exception 'paired_device_not_found';
  end if;

  if v_device.authorized_at is not null then
    return;
  end if;

  update public.private_vault_devices
  set authorized_at = pg_catalog.now()
  where vault_id = p_vault_id
    and device_id = p_device_id
    and auth_user_id = p_auth_user_id
    and authorized_at is null
    and revoked_at is null;
end;
$$;

create or replace function public.reject_private_vault_pairing(
  p_request_id uuid,
  p_primary_auth_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.private_vault_pairing_requests%rowtype;
begin
  select *
  into v_request
  from public.private_vault_pairing_requests
  where id = p_request_id
  for update;

  if not found
    or v_request.status <> 'pending'
    or v_request.expires_at <= pg_catalog.now()
  then
    raise exception 'pairing_request_invalid_expired_or_resolved';
  end if;

  if not exists (
    select 1
    from public.private_vault_devices
    where vault_id = v_request.vault_id
      and device_id = v_request.primary_device_id
      and auth_user_id = p_primary_auth_user_id
      and role = 'primary'
      and revoked_at is null
  ) then
    raise exception 'primary_device_not_authorized';
  end if;

  update public.private_vault_pairing_requests
  set status = 'rejected'
  where id = p_request_id;
end;
$$;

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
end;
$$;

revoke all on function public.consume_private_vault_invitation(
  uuid, uuid, text, uuid, uuid, text, text, text
) from public, anon, authenticated;
revoke all on function public.approve_private_vault_pairing(uuid, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.confirm_private_vault_pairing(uuid, uuid, uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.reject_private_vault_pairing(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.revoke_private_vault_device(uuid, uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.consume_private_vault_invitation(
  uuid, uuid, text, uuid, uuid, text, text, text
) to service_role;
grant execute on function public.approve_private_vault_pairing(uuid, uuid, text, text)
  to service_role;
grant execute on function public.confirm_private_vault_pairing(uuid, uuid, uuid, uuid)
  to service_role;
grant execute on function public.reject_private_vault_pairing(uuid, uuid)
  to service_role;
grant execute on function public.revoke_private_vault_device(uuid, uuid, uuid)
  to service_role;
