-- Fix two live production blockers preventing permanent name saving & Realtime broadcasts:
-- 1. broadcast_private_vault_space_event() referenced NEW.id / OLD.id even on private_pair_profiles
--    which has primary key (vault_id, device_id) and no id column, causing "record new has no field id".
-- 2. realtime.messages RLS policies queried private_vault_devices directly as authenticated, failing
--    with 42501 permission denied for table private_vault_devices during WebSocket channel authorization.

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
    when TG_TABLE_NAME = 'private_pair_profiles' then coalesce(v_new->>'device_id', v_old->>'device_id')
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

create or replace function public.is_authenticated_vault_space_member(p_topic text)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.private_vault_devices d
    where ('vault-space:' || d.vault_id::text) = p_topic
      and d.auth_user_id = (select auth.uid())
      and d.authorized_at is not null
      and d.revoked_at is null
  );
$$;

revoke all on function public.is_authenticated_vault_space_member(text) from public, anon;
grant execute on function public.is_authenticated_vault_space_member(text) to authenticated;

drop policy if exists vault_devices_read_space_broadcast on realtime.messages;
create policy vault_devices_read_space_broadcast
  on realtime.messages
  for select
  to authenticated
  using (
    extension = 'broadcast'
    and (select public.is_authenticated_vault_space_member((select realtime.topic())))
  );

drop policy if exists vault_devices_send_space_broadcast on realtime.messages;
create policy vault_devices_send_space_broadcast
  on realtime.messages
  for insert
  to authenticated
  with check (
    extension = 'broadcast'
    and (select public.is_authenticated_vault_space_member((select realtime.topic())))
  );
