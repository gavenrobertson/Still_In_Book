# Level pages, better tablets, faster pages

The owner asked for an even Explore page, better tablet and phone views, a slightly quicker hover board, and every loading trick from Frontend Sugar that helps.

## Layout
- Explore on wide screens: the headline starts level with the board and the list of moves ends level with the words under it. The list shows as many moves as fit, then "Show more".
- Tablets held upright: the lists of book moves sit in two columns, an opening's moves and its buttons sit side by side, and the practice picks pair up.
- Phones held sideways: the board and its buttons fit the screen together, and on an opening they stay there while the page scrolls.
- Phones: an opening's facts in the library run under its board, so each card is shorter.

## Speed
- Resting on a link gets the whole next page ready in browsers that can (Chrome and Edge). Others load the page's file early, as before.
- A page made ready that way asks the account server for nothing until it's opened, and reloads if the visitor signed in or out, or practised, in between.
- The book's data files have a code from their contents in their names, so a browser keeps them for good and never asks again until they change.

## Motion
- The hover board unrolls in 320ms (was 420) and rolls up in 260ms (was 320).
