-- Additive, server-authoritative online multiplayer tables for Ludo, Carrom,
-- and Snakes & Ladders. Accessed exclusively through the authenticated
-- `private-vault` Edge Function (service role) which enforces device membership,
-- turn ownership, CSPRNG dice rolls, idempotency, and sequence ordering.

create table if not exists public.game_rooms (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null,
  room_code text not null check (room_code ~ '^[A-Z2-9]{6}$'),
  game_type text not null check (game_type in ('ludo', 'carrom', 'snakes')),
  mode text not null,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'finished', 'abandoned')),
  host_device_id uuid not null,
  host_name text not null,
  guest_device_id uuid,
  guest_name text,
  host_ready boolean not null default true,
  guest_ready boolean not null default false,
  host_last_seen_at timestamptz not null default now(),
  guest_last_seen_at timestamptz,
  turn_seat smallint not null default 0 check (turn_seat in (0, 1)),
  seq integer not null default 0,
  state_json jsonb not null default '{}'::jsonb,
  rules_json jsonb not null default '{}'::jsonb,
  winner_seat smallint check (winner_seat in (0, 1)),
  winner_label text,
  end_reason text,
  rematch_votes jsonb not null default '[]'::jsonb,
  expires_at timestamptz not null default (now() + interval '4 hours'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_game_rooms_active_code
  on public.game_rooms (room_code)
  where status in ('waiting', 'playing');

create index if not exists idx_game_rooms_vault_status
  on public.game_rooms (vault_id, status, updated_at desc);

create index if not exists idx_game_rooms_expires_at
  on public.game_rooms (expires_at)
  where status in ('waiting', 'playing');

create table if not exists public.game_room_actions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.game_rooms(id) on delete cascade,
  vault_id uuid not null,
  seq integer not null,
  actor_device_id uuid not null,
  actor_seat smallint not null check (actor_seat in (0, 1)),
  action_type text not null check (action_type in ('create', 'join', 'start', 'roll', 'move', 'shot', 'settle', 'leave', 'rematch', 'forfeit')),
  payload_json jsonb not null default '{}'::jsonb,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  unique (room_id, seq),
  unique (room_id, idempotency_key)
);

create index if not exists idx_game_room_actions_room_seq
  on public.game_room_actions (room_id, seq desc);

alter table public.game_rooms enable row level security;
alter table public.game_room_actions enable row level security;

revoke all on table public.game_rooms from anon, authenticated;
revoke all on table public.game_room_actions from anon, authenticated;
