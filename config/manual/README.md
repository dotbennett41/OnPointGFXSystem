# Manual roster files

One file per sport, named `<sport>.csv` (`mbb`, `wbb`, `football`, `baseball`, `softball`, `volleyball`, `wsoccer`). Season setup reads the file for the sport it is run for. **A filled cell always wins over what ESPN says. An empty cell leaves ESPN's value alone.**

Use it to:

- give a sport ESPN has no roster for its players (volleyball, women's soccer), or a spring sport's roster while ESPN still shows last season's (see below),
- add a walk-on ESPN does not list, or take off someone who left (`remove`),
- fix a name, number, position, class, hometown or height ESPN has wrong.

Edit the file on GitHub (the pencil button) or in Excel and save as CSV, commit it, then run **Season setup** for that sport. Rerunning is safe.

## Columns

The first row names the columns. Keep the names exactly. Order does not matter, and a column you do not need can be left empty.

| Column                                        | What goes in it                                                                                                                                                |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `team`                                        | Our team id, such as `wku` or `liberty`. Empty means WKU.                                                                                                      |
| `id`                                          | A player's id from the season data, such as `wku-mbb-5460050`. Only to be exact about who a row changes.                                                       |
| `jersey`                                      | The number, as text (`7`, `00`).                                                                                                                               |
| `firstName`, `lastName`                       | Name parts.                                                                                                                                                    |
| `displayName`                                 | What graphics print. Empty means first name plus last name.                                                                                                    |
| `position`, `classYear`, `hometown`, `height` | As the graphics should show them (`OH`, `JR`, `Bowling Green, KY`, `5-10`).                                                                                    |
| `headshot`                                    | A photo file name in `config/manual/headshots/`. The photo is used instead of ESPN's.                                                                          |
| `remove`                                      | `yes` takes the matched player off the roster, for someone who left or was listed twice. The rest of the row only has to find the player (an `id`, or a name). |

## How a row finds its player

1. By `id`, if given. An unknown id is a warning and the row is skipped.
2. By name (capitals, accents and punctuation ignored) among that team's players.
3. By jersey number. If the name then differs, the report warns, because it may be a different person. Add the `id` to be exact.
4. Otherwise the row adds a new player. That needs a name. The player's id is made from the name (`wku-volleyball-m-test-setter`) and stays the same on every run.

A row with `remove` set to `yes` needs only enough to find the player (the `id`, or a name); it takes that player off the roster and nothing else in the row is used.

Take a row out of the file and a player it added goes away on the next run. A change it made to an ESPN player goes away too, because ESPN's value comes back.

Rows that cannot be used (an unknown team, no name) are skipped and listed in the season report as warnings.

## When ESPN's roster is last season's

Before a new season is posted ESPN keeps serving last season's roster (baseball and softball do this until about January). The season report says so with a `roster_stale` warning. Two ways to fix it:

- **Mostly wrong:** in `config/scope.json` set `"rosters": "manual"` for the sport, and list every player in the CSV. ESPN's roster is then ignored. Set it back to `"espn"` once ESPN posts the new roster.
- **Mostly right:** keep ESPN's roster and fix it row by row (`remove` for players who left, new rows for new players).
