-- Stage 7: Private strictly-1v1 Tournaments (Anup vs Arya)
-- Supports Carrom, Air Hockey, and Chess in Best-of-3 / Best-of-5 series
-- with Daily / Weekly / Custom UTC cadences and idempotent match recording.

create table if not exists public.game_tournaments (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null references public.private_vault_identities(vault_id) on delete cascade,
  game_type text not null check (game_type in ('carrom', 'airhockey', 'chess')),
  title text not null,
  format text not null check (format in ('bo3', 'bo5')),
  cadence text not null check (cadence in ('custom', 'daily', 'weekly')),
  period_key text not null,
  status text not null default 'active' check (status in ('active', 'completed', 'cancelled')),
  target_wins integer not null check (target_wins in (2, 3)),
  anup_wins integer not null default 0 check (anup_wins >= 0),
  arya_wins integer not null default 0 check (arya_wins >= 0),
  draws integer not null default 0 check (draws >= 0),
  winner_role text check (winner_role in ('anup', 'arya')),
  matches_json jsonb not null default '[]'::jsonb,
  created_by_device_id text not null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_game_tournaments_vault_status
  on public.game_tournaments (vault_id, status, updated_at desc);

create unique index if not exists idx_game_tournaments_unique_period
  on public.game_tournaments (vault_id, game_type, cadence, period_key)
  where cadence in ('daily', 'weekly') and status = 'active';

alter table public.game_tournaments enable row level security;

revoke all on public.game_tournaments from anon, authenticated;
grant select, insert, update, delete on public.game_tournaments to service_role;
