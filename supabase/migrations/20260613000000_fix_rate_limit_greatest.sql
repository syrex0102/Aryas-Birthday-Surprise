-- Fix check_and_increment_rate_limit: GREATEST/LEAST are SQL special forms, not
-- pg_catalog functions. With search_path='' the pg_catalog.greatest() calls raise
-- 42883, which made every rate-limited edge action (calls, pairing, sync) fail
-- with "Rate-limit verification is temporarily unavailable."

create or replace function public.check_and_increment_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_max_requests integer
)
returns table(allowed boolean, remaining integer, retry_after_seconds integer)
language plpgsql
security definer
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
    v_elapsed := greatest(0, pg_catalog.floor(extract(epoch from (v_now - v_row.window_started_at)))::integer);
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

revoke all on function public.check_and_increment_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.check_and_increment_rate_limit(text, integer, integer)
  to service_role;
