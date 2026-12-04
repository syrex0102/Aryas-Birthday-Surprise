-- Clean up open pairing requests and sync state when revoking a paired device.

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
end;
$$;

revoke all on function public.revoke_private_vault_device(uuid, uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.revoke_private_vault_device(uuid, uuid, uuid)
  to service_role;
