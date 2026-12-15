-- Fix paired device revocation constraint violation, add Realtime broadcast triggers
-- for calls / shared records / device status, and resolve Supabase security & performance advisors.

-- 1. Fix revoke_private_vault_device:
-- private_vault_pairing_requests_check enforces:
--   (status = 'approved' AND envelope IS NOT NULL AND signature IS NOT NULL)
--   OR (status <> 'approved' AND envelope IS NULL AND signature IS NULL)
-- Clearing envelope & signature when setting status = 'rejected' fixes 23514 failures.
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
  set status = 'rejected',
      envelope = null,
      signature = null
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

-- 2. Extend Realtime space broadcast function + add missing triggers for
-- shared records (Listen Together, moods, polls), calls, call signals, and device status.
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
    when TG_TABLE_NAME in ('private_pair_profiles', 'private_signal_devices', 'private_vault_devices')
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
      'record_type', v_new->>'record_type',
      'call_id', v_new->>'call_id',
      'at', pg_catalog.now()
    ),
    'space-update',
    'vault-space:' || v_vault_id,
    true
  );
  return null;
end;
$$;

drop trigger if exists trg_broadcast_private_shared_record_event on public.private_shared_records;
create trigger trg_broadcast_private_shared_record_event
  after insert or update on public.private_shared_records
  for each row
  execute function public.broadcast_private_vault_space_event();

drop trigger if exists trg_broadcast_private_call_session_event on public.private_call_sessions;
create trigger trg_broadcast_private_call_session_event
  after insert or update on public.private_call_sessions
  for each row
  execute function public.broadcast_private_vault_space_event();

drop trigger if exists trg_broadcast_private_call_signal_event on public.private_call_signals;
create trigger trg_broadcast_private_call_signal_event
  after insert on public.private_call_signals
  for each row
  execute function public.broadcast_private_vault_space_event();

drop trigger if exists trg_broadcast_private_device_status_event on public.private_vault_devices;
create trigger trg_broadcast_private_device_status_event
  after insert or update of authorized_at, revoked_at on public.private_vault_devices
  for each row
  execute function public.broadcast_private_vault_space_event();

-- 3. Move SECURITY DEFINER RLS helper out of exposed public schema into vault_private
create schema if not exists vault_private;
revoke all on schema vault_private from public, anon, authenticated;
grant usage on schema vault_private to authenticated;

create or replace function vault_private.is_authenticated_vault_space_member(p_topic text)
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

revoke all on function vault_private.is_authenticated_vault_space_member(text) from public, anon;
grant execute on function vault_private.is_authenticated_vault_space_member(text) to authenticated;

drop policy if exists vault_devices_read_space_broadcast on realtime.messages;
create policy vault_devices_read_space_broadcast
  on realtime.messages
  for select
  to authenticated
  using (
    extension = 'broadcast'
    and (select vault_private.is_authenticated_vault_space_member((select realtime.topic())))
  );

drop policy if exists vault_devices_send_space_broadcast on realtime.messages;
create policy vault_devices_send_space_broadcast
  on realtime.messages
  for insert
  to authenticated
  with check (
    extension = 'broadcast'
    and (select vault_private.is_authenticated_vault_space_member((select realtime.topic())))
  );

drop function if exists public.is_authenticated_vault_space_member(text);

-- 4. Lock check_and_increment_rate_limit search_path cleanly
create or replace function public.check_and_increment_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_max_requests integer
)
returns table(allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_window interval;
  v_row public.private_vault_rate_limits%rowtype;
  v_elapsed integer;
begin
  if p_bucket_key is null or pg_catalog.char_length(pg_catalog.btrim(p_bucket_key)) < 3 then
    raise exception 'invalid_rate_limit_bucket';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid_rate_limit_window';
  end if;
  if p_max_requests is null or p_max_requests < 1 or p_max_requests > 10000 then
    raise exception 'invalid_rate_limit_max';
  end if;

  v_window := pg_catalog.make_interval(secs => p_window_seconds);

  insert into public.private_vault_rate_limits as rl (
    bucket_key,
    window_started_at,
    request_count,
    updated_at
  ) values (
    p_bucket_key,
    v_now,
    1,
    v_now
  )
  on conflict (bucket_key) do update
  set window_started_at = case
        when rl.window_started_at + v_window <= v_now then v_now
        else rl.window_started_at
      end,
      request_count = case
        when rl.window_started_at + v_window <= v_now then 1
        else rl.request_count + 1
      end,
      updated_at = v_now
  returning * into v_row;

  if v_row.request_count > p_max_requests then
    v_elapsed := pg_catalog.greatest(0, pg_catalog.floor(pg_catalog.extract(epoch from (v_now - v_row.window_started_at)))::integer);
    allowed := false;
    remaining := 0;
    retry_after_seconds := pg_catalog.greatest(1, p_window_seconds - v_elapsed);
    return next;
    return;
  end if;

  allowed := true;
  remaining := pg_catalog.greatest(0, p_max_requests - v_row.request_count);
  retry_after_seconds := 0;
  return next;
end;
$$;

-- 5. Optimize vault_sync_state RLS policies to cache (select auth.uid()) per statement
drop policy if exists "Vault devices can read their encrypted state" on public.vault_sync_state;
create policy "Vault devices can read their encrypted state"
  on public.vault_sync_state
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Vault devices can create their encrypted state" on public.vault_sync_state;
create policy "Vault devices can create their encrypted state"
  on public.vault_sync_state
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Vault devices can update their encrypted state" on public.vault_sync_state;
create policy "Vault devices can update their encrypted state"
  on public.vault_sync_state
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Vault devices can delete their encrypted state" on public.vault_sync_state;
create policy "Vault devices can delete their encrypted state"
  on public.vault_sync_state
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 6. Add covering indexes for foreign keys reported by Supabase performance advisor
create index if not exists idx_private_call_sessions_caller_device
  on public.private_call_sessions (vault_id, caller_device_id);

create index if not exists idx_private_call_signals_sender_device
  on public.private_call_signals (vault_id, sender_device_id);

create index if not exists idx_private_chat_attachments_uploader_device
  on public.private_chat_attachments (vault_id, uploader_device_id);

create index if not exists idx_private_chat_messages_sender_device
  on public.private_chat_messages (vault_id, sender_device_id);

create index if not exists idx_private_diary_entries_author_device
  on public.private_diary_entries (vault_id, author_device_id);

create index if not exists idx_private_reading_progress_opened_device
  on public.private_reading_progress (vault_id, first_opened_by_device_id);

create index if not exists idx_private_shared_records_owner_device
  on public.private_shared_records (vault_id, owner_device_id);
