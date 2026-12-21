-- Allow each paired device to change its own display name.
--
-- The primary device stays fixed as "Anup". Paired devices keep one name per
-- device in private_pair_profiles and can rename themselves from Messenger.
-- The legacy single-partner identity follows the device that first set it.

create or replace function public.enforce_private_vault_identity_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.primary_permanent_name := 'Anup';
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
    new.locked_at := coalesce(case when tg_op = 'UPDATE' then old.locked_at else null end, new.locked_at, pg_catalog.now());
  end if;
  return new;
end;
$$;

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
  v_profile public.private_pair_profiles%rowtype;
  v_cleaned text;
  v_old_name text;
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
        display_name_ciphertext = excluded.display_name_ciphertext,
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

  select *
  into v_profile
  from public.private_pair_profiles
  where vault_id = p_vault_id
    and device_id = p_device_id
  for update;

  v_old_name := case when found then v_profile.permanent_name else null end;
  v_cleaned := btrim(coalesce(p_requested_name, ''));

  if v_cleaned = '' and v_old_name is not null then
    v_cleaned := v_old_name;
  end if;
  if v_cleaned = '' and v_identity.paired_permanent_name is not null then
    v_cleaned := v_identity.paired_permanent_name;
  end if;

  if char_length(v_cleaned) < 1 or char_length(v_cleaned) > 32 then
    raise exception 'invalid_permanent_display_name';
  end if;
  if lower(v_cleaned) = 'anup' then
    raise exception 'primary_name_reserved_for_primary';
  end if;

  if v_old_name is not null and v_cleaned = v_old_name then
    v_was_locked := true;
  end if;

  -- Keep the legacy single-partner identity aligned with the device that owns it.
  if v_identity.paired_permanent_name is null then
    update public.private_vault_identities
    set paired_permanent_name = v_cleaned,
        paired_name_locked_at = coalesce(paired_name_locked_at, v_now),
        updated_at = v_now
    where vault_id = p_vault_id;
  elsif v_old_name is not null and v_identity.paired_permanent_name = v_old_name then
    update public.private_vault_identities
    set paired_permanent_name = v_cleaned,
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
  set permanent_name = excluded.permanent_name,
      display_name_ciphertext = excluded.display_name_ciphertext,
      locked_at = coalesce(public.private_pair_profiles.locked_at, excluded.locked_at),
      updated_at = v_now;

  canonical_name := v_cleaned;
  already_locked := v_was_locked;
  return next;
end;
$$;

revoke all on function public.register_permanent_display_name(uuid, uuid, text, text, text)
  from public, anon, authenticated;

grant execute on function public.register_permanent_display_name(uuid, uuid, text, text, text)
  to service_role;
