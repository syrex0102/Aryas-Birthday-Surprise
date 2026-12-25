-- Add Air Hockey and Chess to game_rooms, game_invites, and game_room_actions constraints.
-- Reversible by removing 'airhockey'/'chess'/'hockey' if no rows use them.

alter table public.game_rooms
  drop constraint if exists game_rooms_game_type_check;

alter table public.game_rooms
  add constraint game_rooms_game_type_check check (
    game_type in (
      'ludo', 'carrom', 'snakes', 'rope', 'dots',
      'connect4', 'cardmatch', 'tictactoe', 'airhockey', 'chess'
    )
  );

alter table public.game_invites
  drop constraint if exists game_invites_game_type_check;

alter table public.game_invites
  add constraint game_invites_game_type_check check (
    game_type in (
      'ludo', 'carrom', 'snakes', 'rope', 'dots',
      'connect4', 'cardmatch', 'tictactoe', 'airhockey', 'chess'
    )
  );

alter table public.game_room_actions
  drop constraint if exists game_room_actions_action_type_check;

alter table public.game_room_actions
  add constraint game_room_actions_action_type_check check (
    action_type in (
      'create', 'join', 'ready', 'start', 'roll', 'move',
      'shot', 'settle', 'pull', 'hockey', 'leave', 'rematch', 'forfeit'
    )
  );
