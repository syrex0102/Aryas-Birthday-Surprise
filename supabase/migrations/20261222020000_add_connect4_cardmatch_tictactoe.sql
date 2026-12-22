-- Extend multiplayer room tables to support Connect 4 ('connect4'),
-- Wild Cards ('cardmatch'), and Tic-Tac-Toe / Ultimate ('tictactoe').

alter table public.game_rooms
  drop constraint if exists game_rooms_game_type_check;

alter table public.game_rooms
  add constraint game_rooms_game_type_check
  check (game_type in ('ludo', 'carrom', 'snakes', 'rope', 'dots', 'connect4', 'cardmatch', 'tictactoe'));
