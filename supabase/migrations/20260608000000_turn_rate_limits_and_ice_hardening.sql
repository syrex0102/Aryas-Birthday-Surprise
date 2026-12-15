-- Production WebRTC TURN credential & signaling rate limiting (additive, reversible, RLS-locked)

create table if not exists public.private_vault_rate_limits (
  bucket_key text primary key check (octet_length(bucket_key) between 3 and 180),
  window_started_at timestamptz not null default now(),
  request_count integer not null default 1 check (request_count >= 1),
  updated_at timestamptz not null default now()
);

create index if not exists private_vault_rate_limits_updated_idx
  on public.private_vault_rate_limits (updated_at asc);

create or replace function public.check_and_increment_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_max_requests integer
)
returns table (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := now();
  v_window interval;
  v_row public.private_vault_rate_limits%rowtype;
  v_elapsed integer;
begin
  if p_bucket_key is null or char_length(btrim(p_bucket_key)) < 3 then
    raise exception 'invalid_rate_limit_bucket';
  end if;
  if p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid_rate_limit_window';
  end if;
  if p_max_requests is null or p_max_requests < 1 or p_max_requests > 10000 then
    raise exception 'invalid_rate_limit_max';
  end if;

  v_window := make_interval(secs => p_window_seconds);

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
    v_elapsed := greatest(0, floor(extract(epoch from (v_now - v_row.window_started_at)))::integer);
    allowed := false;
    remaining := 0;
    retry_after_seconds := greatest(1, p_window_seconds - v_elapsed);
    return next;
    return;
  end if;

  allowed := true;
  remaining := greatest(0, p_max_requests - v_row.request_count);
  retry_after_seconds := 0;
  return next;
end;
$$;

alter table public.private_vault_rate_limits enable row level security;

revoke all on public.private_vault_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.private_vault_rate_limits to service_role;

revoke all on function public.check_and_increment_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_and_increment_rate_limit(text, integer, integer) to service_role;
