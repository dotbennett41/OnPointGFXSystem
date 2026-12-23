# Running the graphics

The control app has two screens, switched at the top left: **Edit** (build the show) and **Live** (run
it from the keys). **Review** (check and fix the data) is behind the **Data** chip next to them.
The one red **Clear** button at the top right cuts everything off air, from any screen. The simple Phase 1 page, where you pick a game and take it, is
still at `…/control/?bridge=auto&classic=1` as a plain fallback.

## Start it (any PC with Node 20 or newer)

```bash
npm install
npm start
```

`npm start` builds the site and starts the bridge, which serves the pages and relays messages
between them. It prints the addresses. On a clean checkout there is no real data yet, so it
includes **sample data**, and the control page says "Demo data" in a banner. Real data comes from
the weekly pull (see runbook-data.md): put the `data` branch in `./data` and rebuild.

Open the control page from the bridge's own address:

```
http://localhost:8787/control/?bridge=auto
```

## Add the output to OBS

1. Add a **Browser** source. Size **1920 by 1080**.
2. Paste the **OBS browser source** address from the control page (`…/output/?bridge=auto&mode=transparent`).
3. Leave custom CSS empty. The page is transparent, so OBS composites it over your video.

If a bridge token is set, the control page's addresses include it.

**No OBS yet?** Use the **chroma green** address in a full-screen browser window and key green in the
switcher, or the **luma key** address (white graphics on black) for a luma keyer. The title-safe
outline and a checkerboard are for looking at the output in an ordinary browser:
`…/output/?bridge=auto&bg=checker&guide=1`. Never use those two on air.

## Output page addresses

| Parameter    | Meaning                                                         |
| ------------ | --------------------------------------------------------------- |
| `mode`       | `transparent` (default), `green` or `key`                       |
| `bridge`     | `auto` for the bridge that served the page, or `ws://host:8787` |
| `token`      | The bridge token, if one is set                                 |
| `channel`    | Name for same-browser mode (default `extra-point`)              |
| `theme`      | Theme folder: `extra-point` (default) or `studio-gray`          |
| `bg=checker` | A checkerboard behind a transparent output, for looking at it   |
| `guide=1`    | The title-safe outline, for looking at it                       |

**Switching the look is one setting: `theme`.** With none, the show's own look (The Extra Point) is used.
Put `theme=studio-gray` on the output address in OBS for the plain look. To see the same look in the
control app's pictures, open the control page with `?theme=studio-gray` too: its previews and the output
addresses it shows then carry the setting.

With no `bridge`, the control and output pages talk over BroadcastChannel, which only works
between two windows of the **same browser**. OBS's browser source is a different program, so OBS
needs `bridge=auto`.

## The screens

**Review.** The week's data, every error and warning from the weekly pull grouped by sport (the Fix
button opens the field), and a search for any team, player, game or standings table. Edit a field for
this week only or permanently, or upload a photo. **Export permanent edits** gives the file for the
student lead to commit as `config/overrides.json`.

**Edit.** The top bar has, from the left: the show menu (the rundown's name; open it to switch
rundowns, rename one, or press **New from the show template** or **New blank rundown**), the **sport**
new items start with, and a search ("standings football", "player card smith"; **Ctrl K** goes straight
to it). At the right: the week of the data and how old it is (click it to check and fix the data) with a
reload button, a small **Saved** pill (it says where when you hover it, and turns amber or red if a save
is pending or failed), the settings gear, the **Edit / Live** switch, and **Publish**. Publish is where
Clear is on the other screens; **Shift+Esc** still cuts everything from here. An amber dot on Publish means
nothing has been published yet or the rundown has changed since. The arrow beside it opens what was last
published, where it goes, and what just happened.

On the left is the rundown. **+ Add a graphic**, at the bottom, opens a gallery: one picture and name for
each kind of graphic (Final score, Standings, Player card, and so on), not one for every sport and game. Click
a kind to add it; it starts with the sport chosen in the top bar (or the first sport with data), and you
then pick the sport and game from the dropdowns above the picture. The search in the top bar is still the
quick way to add a specific one ("player card smith"). Each row
has a small picture drawn by the real output page, a dot for its status (ready, warning, blocked; a
warning or a block also says why in words), and three little bars on its left edge: **that is the
handle**. Drag it with the mouse, or focus it and press the **up or down arrow key**, to
move the row. On the right, above the large picture, are the choices that describe the graphic, each a
dropdown: **Graphic** (change it into another kind; what you typed stays), **Sport** (when there is more
than one), then what fits this graphic: **Stats from** (season, last game, or a chosen game) and
**Players** (click a name to swap that player), or **Game**, **Team**, **Stat**, and last **Motion**. Then **Duplicate**,
**Hide a piece**, **Delete**, **Undo** and **Redo**. Under the picture: chips for its status, how many stats it
shows, whether its images are saved for offline use, and what layer it is. There is no form under the
picture: every other change is made by pointing at the graphic (next). **Ctrl D** copies the selected
item to the next place (a player card gets the next player on the team).

**Motion** is the last choice in that row. It reads **Auto**: the theme decides how the graphic comes in and
goes out, from which graphic it is and what was on air before it (for The Extra Point, a matchup preview
closes to the middle and then a head to head opens from it). Open it to choose **Comes in** and **Goes out**
for this one item. A choice beats the theme, and **Auto** puts it back. A choice is kept with the item,
so it is published with the rundown.

- **What Auto does** is written in each list, for example "Auto: Open from the middle". When there is no
  Blank between this graphic and the one before or after it, a line below says what happens between them.
- **Play** runs the graphic in and out on the big picture, with the graphics around it. The menu steps
  aside while it plays. Nothing goes to air. Changing anything stops it.
- Lower thirds have their own moves, so their lists are different.

**Blank.** Adding a graphic also adds a **Blank** item right after it (one undo step, and the next
graphic you add lands after that Blank). Taking a Blank draws nothing: it takes the full-screen graphic and
the lower third off, each with its own exit animation, and leaves the screen transparent. The corner bug
stays (it has its own key, **B**). So Enter takes a graphic and Enter again clears it, and the operator
can keep pressing Enter through the show. Corner bugs do not get one. **Add a graphic** also has a Blank
card to add one by hand, and a checkbox, **Add a Blank after each new graphic**, to turn the automatic ones
off on this PC. **New from the show template** follows the same checkbox: a Blank after each graphic when it
is on. Delete a Blank you do not want like any other item.

**Change what a graphic shows by pointing at it.** On the large picture, every piece that can change
is a button: click it, right-click it, or Tab to it and press Enter.

The menu and the swap panel **float over the right side of the picture**, side by side. Escape or the small x closes them.

- A **player** (a player card, either side of a head to head): the menu has **Season | Last game | Pick a
  game** for the whole graphic, then **Swap player**, **Use my own photo…** (goes to Review) and **Copy
  to the next item**. **Swap player** opens that team's roster by jersey number with a search for any
  player and **Another team**. A player the graphic could not draw (no stats) or would draw with a gap (no
  photo) is flagged before you pick. Pointing at a name shows it on the picture without saving; choosing
  one saves it.
- **Text** (a name, a headline, a quote): the cursor is already in the box, so just type.
- A **team**, a **game**, a **sport**, how many **rows**, which stat: a choice in the menu.
- An optional piece (the line score, the detail line): **Hide** or **Show**. **Hide a piece** in the bar
  above the picture does the same.
- A **headline** is typed with the yellow **H** in the top-left corner of the picture (every graphic that
  can carry one: final score, standings, around the conference, upcoming schedule, matchup preview and stat
  leaders). The H stays once something is typed, as a dark button, so you can change it. Player card and
  head to head have no H: their title is the players' names. The quote has no title block.
- An item that cannot be drawn yet (a quote with no text, a head to head with no second player, a lower
  third with no name) shows a **shell** on the picture: a drawing of where its pieces go, in two shades
  of grey, with a prompt in each ("Click to type the text", "Choose the right player"). Click a part to fill
  it in. The shell is only in the editor, never on air.
- On a **quote**, the **Team or player** piece takes a team, and once one is chosen, **Show a player** puts
  that player's photo in the pane instead of the logo. The player's name becomes the attribution unless you
  type one, and the background follows the player's sport. With no player, choose the **Background** in the
  text's menu (**Plain**, or a sport). A coach or an athletic director cannot be shown yet: the data has no staff.
- The picture is as large as the window allows without pushing the status line below the fold.

Building a lineup quickly: on a **player card**, **Copy to the next item** (or **Ctrl D**) makes the next
card down the roster, so five WKU cards never need the team picked twice. On a **head to head**, **Make the
right player the same team** (in the right player's menu) puts them on the left player's team, to compare
teammates.

**Live.** The top bar has, from the left: the **version menu** (which version is running, in the place the show
menu is on Edit; open it to load another version or go back to this PC's own rundown) and three small chips:
**Bridge** (or **This browser**), **Output seen** with the time the output page last connected, and
**Keys on**. The chip says **Keys off: click this page** and turns red when this window cannot hear the
keyboard; click the page. At the right are the same data line, Saved pill, settings gear and Edit / Live
switch as on Edit, then **Clear**.

On the left is the rundown, with a picture for each item, a dot for its status, and a chip: **ON AIR** (red
edge) for what is on air, **NEXT** for the one in Preview (what Enter takes), **Local** when it has a quick
fix on this PC. A blocked item says why in red. In the middle, **Preview** beside **Program** (its frame
is red while something is on air), then the Take row (**Take**, Update on air, Bug, Guide) with the clock
at its right, a line saying what just happened, the key hints, and at the bottom **On air · clear one
layer**: a Clear button for each layer, kept low so they are not next to Take. At 1280 by 720 Take is on
screen without scrolling.

**Quick fix**, the output addresses and the output log are in a column on the right. It starts folded to a
narrow rail (click it, or the arrow, to open; the x folds it away) and **pushes** the middle narrower when
open, so it never covers Program. A field you fix is marked **fixed on this PC**; **Reset this fix** puts
the item back to what the rundown says. After a fix, the line under Take says what changed, and that
**Update on air** shows it if the item is already on air.

## Two rooms

The show can be built on one PC and run from another.

1. In the **build room**, choose a shared folder in the strip under the top bar (OneDrive or a network drive),
   or open the page from the bridge. Press **Publish**.
2. In the **control room**, open Live and open the version menu at the top left. It lists the versions.
   Press **Load version N**. If the version was built for a different week or season data, it says so
   and waits until you choose **Load anyway**.
3. If the producer publishes again during the show, the version menu gets an amber **NEW** tag and a notice
   appears at the top of the middle ("Version 7 was published by ..."). **Nothing changes** until you
   press **Load version 7** (or **Not now** to hide the notice). Loading never touches what is on air. It does drop the quick fixes made on this
   PC, and the notice says how many.

The shared folder is tried first, then the bridge. Give each PC a name in Settings, the gear at the top right ("Build room",
"Control room"): it appears on the versions. Loading copies the version onto the control-room PC, so
the show keeps running if the folder or the bridge goes away.

## Keys (Live screen only)

| Key           | Does                                                                            |
| ------------- | ------------------------------------------------------------------------------- |
| Enter         | Take the preview item to air (a Blank clears the screen). The preview moves on  |
| Esc           | Clear the layer of the most recent take, with its exit animation                |
| Shift + Esc   | Clear: cut every layer at once. Works on every screen. Same as the Clear button |
| Up / Down     | Move the preview                                                                |
| Digits, Enter | Jump the preview to that item number. A bare Enter is a normal take             |
| U             | Update what is on air, in place, from the rundown (after a quick fix)           |
| B             | Corner bug on or off                                                            |
| G             | Title-safe guide on or off, in the preview only                                 |

Typing in a text box never takes, updates or clears anything. Shift+Esc works even inside a text
box, so a cut can never be trapped behind a field. Esc in a text box leaves the box. Taking a
full-screen graphic clears the lower third; a lower third over a full-screen graphic leaves it up.

**Quick fix.** Pick an item, then change its typed text (a name, a headline) or one text value of its
data. It is saved on this PC only and marked **Local**. It changes the next take; press **U** to
change what is already on air. **Undo fix** removes it.

## What happens when something goes wrong

- **The output page reloads, or OBS restarts:** it asks the bridge what is on air and redraws it with
  no animation. The bridge also remembers it across a restart.
- **The bridge or the network drops:** both pages reconnect by themselves with no reload. The top
  pill on Live shows the connection. A cut while it is down says it was **not sent**.
- **The control page is closed or reloaded:** the loaded version and your quick fixes come back from
  the state file. Leaving Live with something on air asks first.
- **A graphic cannot be drawn** (a missing logo, data in the wrong shape): the problem appears in the
  Output log on Live, never on screen. A bad take leaves what was on air untouched.
- **The control page cannot load data:** a red banner says why and links to the basic page, which can
  still take a lower third. Clear still works.
- **The weekly pull failed:** an amber banner says so, and the previous week's data is shown.
- **The state could not be saved:** the pill at the top says **Not saved**, and closing the tab asks
  first. Choose a folder, or press Export to keep a copy.

## Offline

After one visit, both pages open with no internet. A service worker keeps the app, the theme and
fonts, and the last data. Online, new data appears at once. Offline, the last copy opens.

- The worker needs a **secure context**: `localhost`, or `https`. A page opened over plain
  `http://192.168.x.x` from another PC has no service worker. See apps/bridge/README.md for the
  two ways around that. Nothing else in the system needs the internet on air.
- An updated version waits until every open page is closed, so an output page that is on air is
  never swapped under you. **Reload the pages to get a new version.**

## Pages

The same site is published to GitHub Pages by the weekly job (control at `…/control/`). Pages is
https, and a browser refuses to connect an https page to a plain `ws://` bridge, so a page loaded
from Pages cannot reach a bridge until the bridge serves `wss://` (`--cert` and `--key`). Open
questions are recorded in the phase report.
