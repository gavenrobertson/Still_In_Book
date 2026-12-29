# Feel faster

From a pass through all 240 entries in Frontend Sugar. Only what fixes something visitors can notice.

## Taken
- Reserved space: the Filters panel, the home headline, and the Me and Community pages no longer jump while loading.
- Optimistic UI: Save and Remove answer at once, and go back with a message if the account can't be reached.
- Delete collapse: a removed row folds away.
- Filter reflow (the owner asked for it): cards glide when a filter or the order changes.
- Prefetch on hover: the opening cards, similar openings and the Learn picks. The menu had it already.
- Auto retry: the book, the named lines and unsent practice go again when the connection returns.
- Doherty threshold: buttons react the moment they're pressed. Players load alongside the openings, not after them.

## Already here
View transitions, state kept in the address, forgiving search, empty states that teach, errors that say the fix, labels above boxes, large touch targets, one primary button, sticky header shrink, tab pill glide.

## Tried and dropped
Loading the fonts and the book early. On a slow phone it made the first text about 0.2s later and saved almost nothing.

## Left out
Cursors, loaders, animated icons, shopping, photo effects, dark mode, liquid glass, odometers, card tilts and staggered scroll reveals: no use here, or against DESIGN.md.

3D scenes were on this list until the owner asked for solid pieces on the Me page (`docs/plans/profile-and-replies.md`).
