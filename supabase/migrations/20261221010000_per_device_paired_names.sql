-- Per-device permanent names for paired phones.
--
-- The vault keeps its legacy single "paired" identity name (first paired phone
-- to register) but each paired device now stores and locks its own permanent
-- name in private_pair_profiles. This lets the multi-device messenger show a
-- separate chat section with a separate name for each linked phone.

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
        display_name_ciphertext = case
          when public.private_pair_profiles.locked_at is null then excluded.display_name_ciphertext
          else public.private_pair_profiles.display_name_ciphertext
        end,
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

  v_cleaned := btrim(coalesce(p_requested_name, ''));

  if found and v_profile.permanent_name is not null then
    -- This device already has its own name. Only that exact name is accepted.
    v_was_locked := true;
    if v_cleaned <> '' and v_cleaned <> v_profile.permanent_name then
      raise exception 'paired_permanent_name_immutable';
    end if;
    v_cleaned := v_profile.permanent_name;
  else
    -- New paired device choosing its own permanent name.
    if v_cleaned = '' and v_identity.paired_permanent_name is not null then
      v_cleaned := v_identity.paired_permanent_name;
      v_was_locked := true;
    end if;
    if char_length(v_cleaned) < 1 or char_length(v_cleaned) > 32 then
      raise exception 'invalid_permanent_display_name';
    end if;
    if lower(v_cleaned) = 'anup' then
      raise exception 'primary_name_reserved_for_primary';
    end if;
  end if;

  -- Keep the legacy single-partner identity populated by the first named device.
  if v_identity.paired_permanent_name is null then
    update public.private_vault_identities
    set paired_permanent_name = v_cleaned,
        paired_name_locked_at = v_now,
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
  set permanent_name = coalesce(
        public.private_pair_profiles.permanent_name,
        excluded.permanent_name
      ),
      display_name_ciphertext = case
        when public.private_pair_profiles.locked_at is null then excluded.display_name_ciphertext
        else public.private_pair_profiles.display_name_ciphertext
      end,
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
