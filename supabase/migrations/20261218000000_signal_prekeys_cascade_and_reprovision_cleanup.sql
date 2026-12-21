-- Fix primary-device re-provisioning (new device_id, same vault):
-- private_signal_one_time_prekeys must cascade when private_signal_devices.device_id
-- is updated by the cascade from private_vault_devices, or registration fails with
-- 23503 on private_signal_one_time_prekeys_vault_id_device_id_fkey.
-- Also drop stale Signal keys/prekeys for the superseded primary device id so the
-- new primary device does not inherit one-time prekeys encrypted to old keys.

alter table public.private_signal_one_time_prekeys
  drop constraint private_signal_one_time_prekeys_vault_id_device_id_fkey,
  add constraint private_signal_one_time_prekeys_vault_id_device_id_fkey
    foreign key (vault_id, device_id)
    references public.private_signal_devices (vault_id, device_id)
    on delete cascade on update cascade;

create or replace function public.register_primary_vault_device(
  p_vault_id uuid,
  p_device_id uuid,
  p_auth_user_id uuid,
  p_hpke_public_keyset text,
  p_signing_public_keyset text,
  p_fingerprint text,
  p_vault_verifier text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth_existing public.private_vault_devices%rowtype;
  v_primary public.private_vault_devices%rowtype;
begin
  -- Serialize primary registration per vault to avoid unique constraint races.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_vault_id::text));

  select *
  into v_auth_existing
  from public.private_vault_devices
  where auth_user_id = p_auth_user_id
  for update;

  if found then
    if v_auth_existing.role <> 'primary' or v_auth_existing.vault_id <> p_vault_id then
      raise exception 'device_already_registered';
    end if;
    if v_auth_existing.vault_verifier is not null
       and (p_vault_verifier is null or v_auth_existing.vault_verifier <> p_vault_verifier) then
      raise exception 'primary_device_not_authorized';
    end if;
  end if;

  select *
  into v_primary
  from public.private_vault_devices
  where vault_id = p_vault_id
    and role = 'primary'
  for update;

  if not found then
    insert into public.private_vault_devices (
      vault_id,
      device_id,
      auth_user_id,
      role,
      hpke_public_keyset,
      signing_public_keyset,
      fingerprint,
      vault_verifier,
      authorized_at,
      revoked_at
    ) values (
      p_vault_id,
      p_device_id,
      p_auth_user_id,
      'primary',
      p_hpke_public_keyset,
      p_signing_public_keyset,
      p_fingerprint,
      p_vault_verifier,
      pg_catalog.now(),
      null
    );
    return;
  end if;

  -- Same primary auth account or legacy row without verifier or matching vault key commitment.
  if v_primary.auth_user_id <> p_auth_user_id
     and v_primary.vault_verifier is not null
     and (p_vault_verifier is null or v_primary.vault_verifier <> p_vault_verifier) then
    raise exception 'primary_device_not_authorized';
  end if;

  if v_primary.device_id <> p_device_id then
    -- Clear invitations, requests, and sync rows tied to the superseded primary device ID
    -- while keeping all active paired devices and their sync rows intact.
    delete from public.private_vault_pairing_requests
    where vault_id = p_vault_id
      and primary_device_id = v_primary.device_id;

    delete from public.private_vault_invitations
    where vault_id = p_vault_id
      and primary_device_id = v_primary.device_id;

    delete from public.private_vault_device_sync_state
    where vault_id = p_vault_id
      and device_id = v_primary.device_id;

    -- Old Signal prekeys belong to the old device keys and must not be reused by
    -- the newly provisioned primary device.
    delete from public.private_signal_one_time_prekeys
    where vault_id = p_vault_id
      and device_id = v_primary.device_id;

    delete from public.private_signal_devices
    where vault_id = p_vault_id
      and device_id = v_primary.device_id;
  end if;

  update public.private_vault_devices
  set device_id = p_device_id,
      auth_user_id = p_auth_user_id,
      hpke_public_keyset = p_hpke_public_keyset,
      signing_public_keyset = p_signing_public_keyset,
      fingerprint = p_fingerprint,
      vault_verifier = coalesce(v_primary.vault_verifier, p_vault_verifier),
      authorized_at = coalesce(v_primary.authorized_at, pg_catalog.now()),
      revoked_at = null
  where vault_id = p_vault_id
    and device_id = v_primary.device_id
    and role = 'primary';
end;
$$;

revoke all on function public.register_primary_vault_device(
  uuid, uuid, uuid, text, text, text, text
) from public, anon, authenticated;

grant execute on function public.register_primary_vault_device(
  uuid, uuid, uuid, text, text, text, text
) to service_role;
