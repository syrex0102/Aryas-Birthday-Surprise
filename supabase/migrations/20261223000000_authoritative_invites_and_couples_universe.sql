-- Additive migration for Project Arya:
-- 1. Authoritative game_invites state machine & game_rooms match_stage tracking
-- 2. Push notification ledger support for 'game_invite'
-- 3. Couples Universe tables: shared_activities, couple_avatars,
--    story_progress, story_decisions, world_sessions
-- 4. Private Vault realtime broadcast triggers on every shared table
--
-- Security model matches game_rooms: RLS enabled, zero direct client access,
-- all reads/writes exclusively via authenticated Edge Functions (service role).

-- ---------------------------------------------------------------------------
-- 1. Authoritative game_invites table
-- ---------------------------------------------------------------------------
create table if not exists public.game_invites (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null,
  game_type text not null check (
    game_type in ('ludo', 'carrom', 'snakes', 'rope', 'dots', 'connect4', 'cardmatch', 'tictactoe')
  ),
  mode text not null,
  label text,
  status text not null default 'INVITATION_SENT' check (
    status in (
      'INVITATION_SENT',
      'INVITATION_RECEIVED',
      'ACCEPTED',
      'MATCH_CREATED',
      'BOTH_PLAYERS_JOINED',
      'BOTH_PLAYERS_READY',
      'GAME_STARTED',
      'DECLINED',
      'CANCELLED',
      'EXPIRED'
    )
  ),
  host_device_id uuid not null,
  host_name text not null,
  target_device_id uuid,
  accepted_by_device_id uuid,
  accepted_by_name text,
  match_id uuid references public.game_rooms(id) on delete set null,
  rules_json jsonb not null default '{}'::jsonb,
  idempotency_key text not null,
  delivered_at timestamptz,
  accepted_at timestamptz,
  started_at timestamptz,
  expires_at timestamptz not null default (now() + interval '90 seconds'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (vault_id, idempotency_key)
);

create index if not exists idx_game_invites_vault_status
  on public.game_invites (vault_id, status, created_at desc);

create index if not exists idx_game_invites_expires
  on public.game_invites (expires_at)
  where status in ('INVITATION_SENT', 'INVITATION_RECEIVED', 'ACCEPTED', 'MATCH_CREATED', 'BOTH_PLAYERS_JOINED', 'BOTH_PLAYERS_READY');

-- Upgrade game_rooms with authoritative match_stage & invite linkage
alter table public.game_rooms
  add column if not exists invite_id uuid references public.game_invites(id) on delete set null;

alter table public.game_rooms
  add column if not exists match_stage text not null default 'MATCH_CREATED';

alter table public.game_rooms
  add column if not exists started_at timestamptz;

alter table public.game_rooms
  drop constraint if exists game_rooms_match_stage_check;

alter table public.game_rooms
  add constraint game_rooms_match_stage_check check (
    match_stage in (
      'MATCH_CREATED',
      'BOTH_PLAYERS_JOINED',
      'BOTH_PLAYERS_READY',
      'GAME_STARTED',
      'FINISHED',
      'ABANDONED'
    )
  );

-- Allow 'game_invite' in push event deduplication ledger
alter table public.private_push_events
  drop constraint if exists private_push_events_event_kind_check;

alter table public.private_push_events
  add constraint private_push_events_event_kind_check
  check (event_kind in ('message', 'incoming_call', 'call_dismiss', 'game_invite'));

-- Allow 'ready' in game_room_actions audit trail
alter table public.game_room_actions
  drop constraint if exists game_room_actions_action_type_check;

alter table public.game_room_actions
  add constraint game_room_actions_action_type_check
  check (action_type in ('create', 'join', 'ready', 'start', 'roll', 'move', 'shot', 'settle', 'pull', 'leave', 'rematch', 'forfeit'));

-- ---------------------------------------------------------------------------
-- 2. Together Mode: shared_activities
-- ---------------------------------------------------------------------------
create table if not exists public.shared_activities (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null,
  device_id uuid not null,
  role text not null check (role in ('primary', 'paired')),
  actor_name text not null,
  activity_type text not null check (
    activity_type in ('idle', 'game', 'melody', 'memories', 'story', 'world', 'messenger')
  ),
  activity_ref text,
  activity_title text not null,
  status text not null default 'active' check (status in ('active', 'ended')),
  metadata_json jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_shared_activities_vault_updated
  on public.shared_activities (vault_id, updated_at desc);

create index if not exists idx_shared_activities_vault_status
  on public.shared_activities (vault_id, status, updated_at desc);

-- ---------------------------------------------------------------------------
-- 3. Synchronized Couple Avatars
-- ---------------------------------------------------------------------------
create table if not exists public.couple_avatars (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null,
  device_id uuid not null,
  avatar_slot text not null check (avatar_slot in ('anup', 'arya')),
  owner_name text not null,
  config_json jsonb not null default '{}'::jsonb,
  pose text not null default 'relaxed',
  expression text not null default 'smile',
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (vault_id, avatar_slot)
);

create index if not exists idx_couple_avatars_vault
  on public.couple_avatars (vault_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- 4. Cooperative Interactive Love Story
-- ---------------------------------------------------------------------------
create table if not exists public.story_progress (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null,
  story_id text not null default 'moonlit-promise',
  current_chapter_id text not null default 'ch1',
  current_scene_id text not null default 'ch1-s1',
  unlocked_chapters jsonb not null default '["ch1"]'::jsonb,
  unlocked_scenes jsonb not null default '[]'::jsonb,
  affinity_score integer not null default 0,
  ending_id text,
  state_json jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_at timestamptz not null default now(),
  unique (vault_id, story_id)
);

create table if not exists public.story_decisions (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null,
  story_id text not null default 'moonlit-promise',
  scene_id text not null,
  choice_a_device_id uuid,
  choice_a_role text,
  choice_a_id text,
  choice_a_at timestamptz,
  choice_b_device_id uuid,
  choice_b_role text,
  choice_b_id text,
  choice_b_at timestamptz,
  resolution_status text not null default 'waiting' check (
    resolution_status in ('waiting', 'matched', 'needs_consensus', 'resolved')
  ),
  resolved_choice_id text,
  resolution_rule text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (vault_id, story_id, scene_id)
);

create index if not exists idx_story_decisions_vault_story
  on public.story_decisions (vault_id, story_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- 5. Shared Mini-World Sessions
-- ---------------------------------------------------------------------------
create table if not exists public.world_sessions (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null unique,
  location_id text not null default 'sunset' check (
    location_id in ('sunset', 'garden', 'music', 'rooftop')
  ),
  time_of_day text not null default 'golden' check (
    time_of_day in ('dawn', 'day', 'golden', 'twilight', 'starlight')
  ),
  ambient_sound_enabled boolean not null default true,
  shared_track_id text,
  shared_interaction_json jsonb not null default '{}'::jsonb,
  player_a_device_id uuid,
  player_a_x real not null default 0.38,
  player_a_y real not null default 0.62,
  player_a_pose text not null default 'sit',
  player_a_online_at timestamptz,
  player_b_device_id uuid,
  player_b_x real not null default 0.62,
  player_b_y real not null default 0.62,
  player_b_pose text not null default 'sit',
  player_b_online_at timestamptz,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 6. RLS & Least-Privilege Grants
-- ---------------------------------------------------------------------------
alter table public.game_invites enable row level security;
alter table public.shared_activities enable row level security;
alter table public.couple_avatars enable row level security;
alter table public.story_progress enable row level security;
alter table public.story_decisions enable row level security;
alter table public.world_sessions enable row level security;

revoke all on table
  public.game_invites,
  public.shared_activities,
  public.couple_avatars,
  public.story_progress,
  public.story_decisions,
  public.world_sessions
from public, anon, authenticated;

grant select, insert, update, delete on table
  public.game_invites,
  public.shared_activities,
  public.couple_avatars,
  public.story_progress,
  public.story_decisions,
  public.world_sessions
to service_role;

-- ---------------------------------------------------------------------------
-- 7. Sub-second Private Vault Realtime Broadcast Triggers
-- ---------------------------------------------------------------------------
drop trigger if exists trg_broadcast_game_invites_event on public.game_invites;
create trigger trg_broadcast_game_invites_event
  after insert or update on public.game_invites
  for each row
  execute function public.broadcast_private_vault_space_event();

drop trigger if exists trg_broadcast_game_rooms_event on public.game_rooms;
create trigger trg_broadcast_game_rooms_event
  after insert or update on public.game_rooms
  for each row
  execute function public.broadcast_private_vault_space_event();

drop trigger if exists trg_broadcast_shared_activities_event on public.shared_activities;
create trigger trg_broadcast_shared_activities_event
  after insert or update on public.shared_activities
  for each row
  execute function public.broadcast_private_vault_space_event();

drop trigger if exists trg_broadcast_couple_avatars_event on public.couple_avatars;
create trigger trg_broadcast_couple_avatars_event
  after insert or update on public.couple_avatars
  for each row
  execute function public.broadcast_private_vault_space_event();

drop trigger if exists trg_broadcast_story_progress_event on public.story_progress;
create trigger trg_broadcast_story_progress_event
  after insert or update on public.story_progress
  for each row
  execute function public.broadcast_private_vault_space_event();

drop trigger if exists trg_broadcast_story_decisions_event on public.story_decisions;
create trigger trg_broadcast_story_decisions_event
  after insert or update on public.story_decisions
  for each row
  execute function public.broadcast_private_vault_space_event();

drop trigger if exists trg_broadcast_world_sessions_event on public.world_sessions;
create trigger trg_broadcast_world_sessions_event
  after insert or update on public.world_sessions
  for each row
  execute function public.broadcast_private_vault_space_event();
