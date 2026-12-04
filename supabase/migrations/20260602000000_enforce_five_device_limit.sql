-- Enforce at most 5 active devices per private vault (1 primary + 4 non-revoked paired devices).

drop index if exists public.private_vault_one_active_paired_per_vault;

create index if not exists private_vault_active_paired_per_vault
  on public.private_vault_devices (vault_id)
  where role = 'paired' and revoked_at is null;

create index if not exists private_vault_invitations_primary_device
  on public.private_vault_invitations (vault_id, primary_device_id);

create index if not exists private_vault_pairing_requests_auth_user
  on public.private_vault_pairing_requests (auth_user_id);

create or replace function public.enforce_private_vault_device_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active_total integer;
  v_active_paired integer;
begin
  if new.revoked_at is not null then
    return new;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(new.vault_id::text));

  select
    pg_catalog.count(*),
    pg_catalog.count(*) filter (where role = 'paired')
  into v_active_total, v_active_paired
  from public.private_vault_devices
  where vault_id = new.vault_id
    and revoked_at is null
    and (tg_op = 'INSERT' or device_id <> new.device_id);

  if v_active_total >= 5 or (new.role = 'paired' and v_active_paired >= 4) then
    raise exception 'paired_device_limit_reached';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_private_vault_device_limit_trigger on public.private_vault_devices;

create trigger enforce_private_vault_device_limit_trigger
  before insert or update on public.private_vault_devices
  for each row
  execute function public.enforce_private_vault_device_limit();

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
  v_active_paired integer;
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

  perform 1
  from public.private_vault_devices
  where vault_id = p_vault_id
    and role = 'primary'
    and revoked_at is null
  for update;

  if not found then
    raise exception 'primary_device_not_authorized';
  end if;

  select pg_catalog.count(*)
  into v_active_paired
  from public.private_vault_devices
  where vault_id = p_vault_id
    and role = 'paired'
    and revoked_at is null;

  if v_active_paired >= 4 then
    raise exception 'paired_device_limit_reached';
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
  v_active_paired integer;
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

  perform 1
  from public.private_vault_devices
  where vault_id = v_request.vault_id
    and device_id = v_request.primary_device_id
    and auth_user_id = p_primary_auth_user_id
    and role = 'primary'
    and revoked_at is null
  for update;

  if not found then
    raise exception 'primary_device_not_authorized';
  end if;

  select pg_catalog.count(*)
  into v_active_paired
  from public.private_vault_devices
  where vault_id = v_request.vault_id
    and role = 'paired'
    and revoked_at is null;

  if v_active_paired >= 4 then
    raise exception 'paired_device_limit_reached';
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

revoke all on function public.enforce_private_vault_device_limit()
  from public, anon, authenticated;
revoke all on function public.consume_private_vault_invitation(
  uuid, uuid, text, uuid, uuid, text, text, text
) from public, anon, authenticated;
revoke all on function public.approve_private_vault_pairing(uuid, uuid, text, text)
  from public, anon, authenticated;

grant execute on function public.consume_private_vault_invitation(
  uuid, uuid, text, uuid, uuid, text, text, text
) to service_role;
grant execute on function public.approve_private_vault_pairing(uuid, uuid, text, text)
  to service_role;
