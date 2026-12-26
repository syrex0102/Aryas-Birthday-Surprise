-- Expand Private 1v1 Tournaments (`public.game_tournaments`) to support ALL 10 games
-- already supported by `public.game_rooms` and `public.game_invites`.

alter table public.game_tournaments
  drop constraint if exists game_tournaments_game_type_check;

alter table public.game_tournaments
  add constraint game_tournaments_game_type_check check (
    game_type in (
      'carrom',
      'airhockey',
      'chess',
      'ludo',
      'snakes',
      'rope',
      'dots',
      'connect4',
      'cardmatch',
      'tictactoe'
    )
  );
