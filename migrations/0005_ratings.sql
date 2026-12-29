-- Every Chess.com rating the player has, as JSON: {"bullet": 288, "blitz": 402, "rapid": 319}. rating and pace stay as the one to go by first.
ALTER TABLE chess ADD COLUMN ratings TEXT;
