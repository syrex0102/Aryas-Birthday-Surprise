-- Fix missing service_role DML grants on game_rooms and game_room_actions.
-- Without these grants, the `game-rooms` Edge Function failed with
-- 42501 permission denied for table game_rooms during game-invite-accept,
-- leaving game_invites stuck in ACCEPTED with match_id = null.

grant select, insert, update, delete on table
  public.game_rooms,
  public.game_room_actions
to service_role;

-- Expire any zombie ACCEPTED / handshake rows that never got a match room.
update public.game_invites
set status = 'EXPIRED',
    updated_at = now()
where match_id is null
  and status in ('ACCEPTED', 'MATCH_CREATED', 'BOTH_PLAYERS_JOINED', 'BOTH_PLAYERS_READY');
