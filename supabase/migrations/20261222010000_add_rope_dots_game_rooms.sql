-- Extend multiplayer room tables to support Pull the Rope ('rope') and
-- Dots & Boxes ('dots') alongside Ludo, Carrom, and Snakes & Ladders.

alter table public.game_rooms
  drop constraint if exists game_rooms_game_type_check;

alter table public.game_rooms
  add constraint game_rooms_game_type_check
  check (game_type in ('ludo', 'carrom', 'snakes', 'rope', 'dots'));

alter table public.game_room_actions
  drop constraint if exists game_room_actions_action_type_check;

alter table public.game_room_actions
  add constraint game_room_actions_action_type_check
  check (action_type in ('create', 'join', 'start', 'roll', 'move', 'shot', 'settle', 'pull', 'leave', 'rematch', 'forfeit'));
