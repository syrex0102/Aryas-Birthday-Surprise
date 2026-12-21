-- Fix pairing approval failing with 23505 on private_vault_devices_auth_user_id_key.
--
-- A device row that was revoked keeps its auth_user_id. Because auth_user_id is
-- unique across the whole table, approving a new pairing request from the same
-- phone (same anonymous auth account) failed on INSERT. Approve now reuses the
-- revoked row (same vault, keeping its history via ON UPDATE CASCADE) or releases
-- the old revoked row from another vault before creating the new paired device.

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
  v_existing public.private_vault_devices%rowtype;
  v_has_existing boolean := false;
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

  -- Lock any existing device row for the requesting auth account.
  select *
  into v_existing
  from public.private_vault_devices
  where auth_user_id = v_request.auth_user_id
  for update;
  v_has_existing := found;

  if v_has_existing and (v_existing.revoked_at is null or v_existing.role = 'primary') then
    raise exception 'device_already_registered';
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

  if v_has_existing then
    if v_existing.vault_id = v_request.vault_id then
      -- Re-pairing the same phone into the same vault: reuse the revoked row so
      -- its auth_user_id stays unique and linked history follows the new device id.
      update public.private_vault_devices
      set device_id = v_request.device_id,
          role = 'paired',
          hpke_public_keyset = v_request.hpke_public_keyset,
          signing_public_keyset = v_request.signing_public_keyset,
          fingerprint = v_request.fingerprint,
          authorized_at = null,
          revoked_at = null
      where vault_id = v_existing.vault_id
        and device_id = v_existing.device_id;
      return;
    end if;

    -- Revoked row from another vault: release the auth account before inserting.
    delete from public.private_vault_devices
    where vault_id = v_existing.vault_id
      and device_id = v_existing.device_id;
  end if;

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

revoke all on function public.approve_private_vault_pairing(uuid, uuid, text, text)
  from public, anon, authenticated;

grant execute on function public.approve_private_vault_pairing(uuid, uuid, text, text)
  to service_role;
