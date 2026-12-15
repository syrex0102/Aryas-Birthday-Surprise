-- Broadcast Signal prekey publication over the private space channel so a waiting paired/primary
-- device can flush queued E2EE messages or initiate calls immediately when its counterpart registers
-- or rotates cryptographic keys (ignoring presence-only last_seen_at heartbeats).

create or replace function public.broadcast_private_vault_space_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_new jsonb := case when TG_OP in ('INSERT', 'UPDATE') then to_jsonb(NEW) else '{}'::jsonb end;
  v_old jsonb := case when TG_OP in ('UPDATE', 'DELETE') then to_jsonb(OLD) else '{}'::jsonb end;
  v_vault_id text := coalesce(v_new->>'vault_id', v_old->>'vault_id');
  v_record_id text := case
    when TG_TABLE_NAME in ('private_pair_profiles', 'private_signal_devices')
      then coalesce(v_new->>'device_id', v_old->>'device_id')
    else coalesce(v_new->>'id', v_old->>'id')
  end;
begin
  if v_vault_id is null then
    return null;
  end if;

  perform realtime.send(
    jsonb_build_object(
      'table', TG_TABLE_NAME,
      'op', TG_OP,
      'id', v_record_id,
      'at', pg_catalog.now()
    ),
    'space-update',
    'vault-space:' || v_vault_id,
    true
  );
  return null;
end;
$$;

drop trigger if exists trg_broadcast_private_signal_event on public.private_signal_devices;
create trigger trg_broadcast_private_signal_event
  after insert or update of identity_key, signed_prekey_id, kyber_prekey_id on public.private_signal_devices
  for each row
  execute function public.broadcast_private_vault_space_event();
