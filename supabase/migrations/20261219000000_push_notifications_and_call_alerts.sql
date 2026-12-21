-- Push device tokens for background message and incoming-call alerts.
-- Tokens are written and read only by the private-vault Edge Function using
-- the service role. No client role can read another device's token.
--
-- This migration is idempotent and upgrades the existing private_push_tokens
-- table in place so existing device token rows are kept.

create table if not exists public.private_push_tokens (
  vault_id uuid not null,
  device_id uuid not null,
  token text not null unique,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (vault_id, device_id)
);

alter table public.private_push_tokens
  add column if not exists auth_user_id uuid references auth.users (id) on delete cascade;
alter table public.private_push_tokens
  add column if not exists app_project_id text;
alter table public.private_push_tokens
  add column if not exists enabled boolean not null default true;
alter table public.private_push_tokens
  add column if not exists notification_prefs jsonb not null default '{
    "messages": true,
    "calls": true,
    "preview": "generic",
    "sound": true,
    "vibrate": true
  }'::jsonb;
alter table public.private_push_tokens
  add column if not exists last_seen_at timestamptz not null default now();

update public.private_push_tokens t
set auth_user_id = d.auth_user_id
from public.private_vault_devices d
where t.vault_id = d.vault_id
  and t.device_id = d.device_id
  and t.auth_user_id is null;

alter table public.private_push_tokens
  alter column auth_user_id set not null;

alter table public.private_push_tokens
  drop constraint if exists private_push_tokens_device_fkey;
alter table public.private_push_tokens
  add constraint private_push_tokens_device_fkey
  foreign key (vault_id, device_id)
  references public.private_vault_devices (vault_id, device_id)
  on update cascade on delete cascade;

create index if not exists private_push_tokens_vault_device_idx
  on public.private_push_tokens (vault_id, device_id);

create index if not exists private_push_tokens_vault_enabled_idx
  on public.private_push_tokens (vault_id)
  where enabled = true;

create index if not exists private_push_tokens_auth_user_idx
  on public.private_push_tokens (auth_user_id);

-- Deduplication ledger so retries and repeated call state updates do not send
-- the same push alert twice. Rows are pruned by the Edge Function.
create table if not exists public.private_push_events (
  event_id text primary key check (octet_length(event_id) between 8 and 256),
  vault_id uuid not null,
  event_kind text not null check (event_kind in ('message', 'incoming_call', 'call_dismiss')),
  created_at timestamptz not null default now()
);

create index if not exists private_push_events_created_idx
  on public.private_push_events (created_at);

alter table public.private_push_tokens enable row level security;
alter table public.private_push_events enable row level security;

revoke all on public.private_push_tokens,
  public.private_push_events
  from public, anon, authenticated;

grant select, insert, update, delete on public.private_push_tokens,
  public.private_push_events
  to service_role;
