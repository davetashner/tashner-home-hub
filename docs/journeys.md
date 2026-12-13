# Family journeys

The journeys are what the family does with the hub in a day. `journeys/registry.json` is the
source of truth: each journey has a persona, a critical flag, and numbered steps (J1.2) that are
either `built` or `planned`. Playwright tests in `tests/e2e/` are tagged with the steps they prove,
so a broken step can be traced to a test and a missing test to a step.

## Personas

- **Kid at the wall**: taps on the 24" touch display, no PIN.
- **Parent at the wall**: unlocks with the PIN on the wall display.
- **Parent on a phone or iPad**: signs in on a personal device.
- **The wall unattended**: the photo frame, the sleep schedule and the night clock.

## Devices

| Registry name | Playwright projects |
| --- | --- |
| `wall` | `wall-landscape-1440p`, `wall-portrait-1440p` |
| `iphone` | `iphone-webkit` |
| `ipad` | `ipad-portrait-webkit`, `ipad-landscape-webkit` |

Every spec runs on both wall projects. The iPhone and iPad projects run only the `IOS_SPECS` list in
`playwright.config.ts`, so a step that must work on a phone or iPad shows a device gap in the trace
until one of its tests is on that list.

## Tagging tests

Tag a test with the step it proves. Both forms work, and a test can name several steps:

```ts
test('tap shows pending instantly @J1.2', async ({ page }) => { ... });
test('tap shows pending instantly', { tag: ['@J1.2'] }, async ({ page }) => { ... });
```

A `test.step('J1.2 ...')` name also counts. Tests that cannot be Playwright tests (unit tests of an
API) go in the step's `tests` list in the registry. A built step with no test needs an `untested`
reason; a step whose test fakes something outside the repo (Spotify, the Pi) says so in `simulated`.

## Checking and regenerating

```bash
node scripts/journeys/trace.mjs          # print every step with its tests; exit 1 on a problem
node scripts/journeys/trace.mjs --write  # regenerate the tables below
node --test scripts/journeys/            # the script's own tests
```

The trace fails when a built step has no tagged test, when a tag or `test.step` names a step the
registry does not have, or when the tables below are out of date. It is not part of `pnpm gates`
yet; wiring it into CI is bead hub-ed6.3 (the scripts section of `package.json` and `.github/` are
protected).

## Journey videos

Local tool, not part of CI. It records each journey on a device as a video from the tagged tests:

```bash
node scripts/journey-videos/record.mjs [--only J1,J4] [--device wall-landscape|wall-portrait|ipad|iphone|all]
```

`--device` defaults to `wall-landscape`; `ipad` records both orientations (`ipad-landscape` and
`ipad-portrait` pick one); `--skip-build` reuses `build/`; `--port` picks the server port (default
4400, or `E2E_PORT`). The iPhone and iPad runs use the WebKit projects from `playwright.config.ts`
and so only cover the `IOS_SPECS` tests.

For each device it builds the app, starts it on a fresh data dir, runs the step-tagged tests one at
a time in one browser with Playwright video on, and (with ffmpeg) assembles one video per journey:
a title card, a clip per test, and an end card with the pass and fail counts. Without ffmpeg the
per-test `.webm` clips and the report are kept. Each page gets a caption banner (step id, the
registry's text, test file and name, Running then Passed, or Failed in red with the assertion), a
drawn cursor and a tap ripple. The overlay comes from a fixture that stands in for
`@playwright/test` through `scripts/journey-videos/tsconfig.json`, so the specs run unchanged and
the app is never touched. The banner is drawn over the top of the page and does not move the layout.

Output goes to `reports/journeys/<timestamp>/`: `index.html` lists every step with its result and
links the videos. `/reports` is gitignored. Never commit or attach the videos: the data is
synthetic, but the repo is public. `node --test scripts/journey-videos/` runs the tool's tests.

## Journey videos

Local tool, not part of CI. It records each journey on a device as a video from the tagged tests:

```bash
node scripts/journey-videos/record.mjs [--only J1,J4] [--device wall-landscape|wall-portrait|ipad|iphone|all]
```

`--device` defaults to `wall-landscape`; `ipad` records both orientations (`ipad-landscape` and
`ipad-portrait` pick one); `--skip-build` reuses `build/`; `--port` picks the server port (default
4400, or `E2E_PORT`). The iPhone and iPad runs use the WebKit projects from `playwright.config.ts`
and so only cover the `IOS_SPECS` tests.

For each device it builds the app, starts it on a fresh data dir, runs the step-tagged tests one at
a time in one browser with Playwright video on, and (with ffmpeg) assembles one video per journey:
a title card, a clip per test, and an end card with the pass and fail counts. Without ffmpeg the
per-test `.webm` clips and the report are kept. Each page gets a caption banner (step id, the
registry's text, test file and name, Running then Passed, or Failed in red with the assertion), a
drawn cursor and a tap ripple. The overlay comes from a fixture that stands in for
`@playwright/test` through `scripts/journey-videos/tsconfig.json`, so the specs run unchanged and
the app is never touched. The banner is drawn over the top of the page and does not move the layout.

Output goes to `reports/journeys/<timestamp>/`: `index.html` lists every step with its result and
links the videos. `/reports` is gitignored. Never commit or attach the videos: the data is
synthetic, but the repo is public. `node --test scripts/journey-videos/` runs the tool's tests.

## When the journeys run

Ordinary PRs run the normal e2e suite (`pnpm test:e2e`), which already contains these tagged tests.
The full journey run on every device, with videos, happens only on release PRs (bead hub-ed6.3).

<!-- journeys:begin (generated by scripts/journeys/trace.mjs --write) -->

| Step | What happens | Status | Devices | Tests |
| --- | --- | --- | --- | --- |
| **J0** | **Wake the screen and see Home** (Everyone, critical) | | | |
| J0.1 | Touch the sleeping screen: it wakes, and the touch does not press the button under it. | built | wall | `critical-flows` |
| J0.2 | Home shows the clock, date, weather, next event and the wave background. | built | wall, iphone, ipad | `home-week`, `home`, `shell`, `sports-sheet`, `sports-strip`, `wave-background`, `weather` |
| J0.3 | Move between destinations by tap or swipe; collapse the nav rail for a full-screen view. | built | wall | `nav-collapse`, `nav-feedback`, `shell` |
| J0.4 | Count down to a family date on Home. | built | wall | `countdown-badge-fit`, `countdown-events`, `countdowns`, `home-clock-countdowns` |
| J0.5 | Every screen still renders from saved copies when the network drops. | built | wall | `offline` |
| **J1** | **Kid does a Star Job and a habit, earns stars, undoes a mistake** (Kid at the wall, critical) | | | |
| J1.1 | Pick my name with the avatar switcher. | built | wall | `child-switcher` |
| J1.2 | Tap a Star Job: it shows pending at once and a star flies to the jar, with sound. | built | wall | `celebrate`, `critical-flows`, `kid-chores` |
| J1.3 | Tap a habit; finishing every habit earns a star. | built | wall | `habits` |
| J1.4 | Undo a mistaken tap within 10 seconds and the star comes back off. | built | wall | `kid-chores` |
| J1.5 | A tap the server refuses reverts with a gentle message. | built | wall | `kid-chores` |
| J1.6 | Finish everything: the all-done banner shows once per day. | built | wall | `celebrate` |
| J1.7 | Watch the goal jar fill toward the reward I picked. | built | wall | `goal-jar` |
| J1.8 | Games and Music wait until today's jobs are done, or a grown-up unlocks them. | built | wall | `fun-lock` |
| J1.9 | An any-day job sits under This week until done. | built | wall | `kid-chores` |
| J1.10 | Six Star Jobs and six habits fit the wall without scrolling the page. | built | wall | `kid-chores` |
| J1.11 | Name my own star goal with a picture and a star price, keep a few, and choose which one my jar shows. | built | wall | `kid-star-goals` |
| J1.12 | Log reading or practice minutes: a star lands at once for every full block, up to the daily cap. | built | wall | `practice-log` |
| J1.13 | Undo a logged session within 10 seconds and its star comes back off. | built | wall | `practice-log` |
| J1.14 | Save allowance dollars toward a real thing: add a money goal in My goals, watch the jar fill, and get a party when there is enough. | built | wall | `money-goals` |
| J1.15 | See my reading and practice week: minutes per day, today lit up, the week total and stars. | built | wall | `practice-week` |
| J1.16 | See myself on the kid screen even on a day with no chores, and still reach my jar, goals, Shop and Log reading. | built | wall | `kid-visibility` |
| J1.17 | Tap any text box on the wall and an on-screen keyboard comes up and types into it. | built | wall | `wall-keyboard` |
| **J2** | **Kid runs a routine** (Kid at the wall, critical) | | | |
| J2.1 | Open a routine from the kid's board, including a kid who has only routines. | built | wall | `routine-only-kid`, `routines` |
| J2.2 | Step through it, reload to resume, and see the celebration at the end. | built | wall | `routines` |
| J2.3 | A step tapped offline survives a reload and is saved once back online. | built | wall | `offline` |
| **J3** | **Parent approves and adjusts stars** (Parent at the wall, critical) | | | |
| J3.1 | The header badge shows pending Star Jobs and leads to the PIN, then Approvals. | built | wall | `approvals` |
| J3.2 | Approve one or all; the star turns gold on the wall. | built | wall, iphone, ipad | `approvals`, `celebrate`, `critical-flows` |
| J3.3 | Send a job back with a note, and no stars are paid. | built | wall | `approvals` |
| J3.4 | Give or remove bonus stars with a note; the kid sees the bonus celebration. | built | wall | `bonus-stars` |
| J3.5 | Undo an approved job any time later. | built | wall | `approvals` |
| J3.6 | Read the weekly summary for each child. | built | wall, iphone, ipad | `weekly-summary` |
| J3.7 | A failed approve puts the row back with a message. | built | wall | `approvals` |
| **J4** | **Kid spends stars in the reward shop** (Kid at the wall) | | | |
| J4.1 | Browse the shop and make a reward my goal. | built | wall | `reward-shop` |
| J4.2 | Reach the goal: the header badge counts it for grown-ups. | built | wall | `attention-badge`, `goal-jar` |
| J4.3 | Get it now: preview, then the PIN. | built | wall, iphone, ipad | `critical-flows`, `reward-shop` |
| J4.4 | A grown-up redeems; the stars come off and it is logged. | built | wall, iphone, ipad | `critical-flows`, `redemption` |
| J4.5 | A failed redeem puts the stars back. | built | wall | `redemption` |
| J4.6 | Earn a badge: it celebrates once and fills the kid's sticker book. | built | wall | `badges` |
| J4.7 | A grown-up sets an allowance rate; the kid cashes out and the parent marks it paid. | built | wall | `allowance` |
| J4.8 | A grown-up marks a kid's saved-up money goal as bought: the price comes off the allowance balance. | built | wall | `money-goals` |
| **J5** | **Family calendar: today, week, add an event** (Parent at the wall, critical) | | | |
| J5.1 | Agenda shows today with members and location; a tap opens details. | built | wall, iphone, ipad | `calendar-view`, `critical-flows` |
| J5.2 | Week and month views show timed, spanning and all-day events; swipe changes the period. | built | wall | `calendar-view`, `critical-flows` |
| J5.3 | Filter the calendar by member. | built | wall, iphone, ipad | `calendar-member-filter` |
| J5.4 | Add an event from the wall or a phone; it shows pending, then confirmed. | built | wall, iphone | `calendar-create` |
| J5.5 | Edit or delete an event; a conflict rolls back. | built | wall | `calendar-edit` |
| J5.6 | Connect a calendar link (including a published Outlook link) or Google and see its health. | built | wall, iphone | `calendar-settings` |
| J5.7 | The now line follows the time; the view is remembered. | built | wall | `calendar-now-line`, `calendar-view` |
| J5.8 | The calendar fits phone and tablet screens. | built | iphone, ipad | `calendar-phone`, `calendar-sizes` |
| **J6** | **Lists: add, check off, offline replay** (Everyone) | | | |
| J6.1 | Add an item with the wall keyboard, check it off, clear checked. | built | wall | `lists-night-contrast`, `lists-tap-race`, `lists` |
| J6.2 | Add an item from a phone. | built | iphone | `lists` |
| J6.3 | An item added in one browser shows in another within a second. | built | wall, iphone | `lists-live` |
| J6.4 | A check made before its add returns still lands once the network is back. | built | wall, iphone | `lists-temp-tap` |
| J6.5 | Long-press an item to delete it; create and delete a list. | built | wall, iphone | `lists` |
| J6.6 | Assign a list to a grown-up or the House; group and filter lists by owner. | built | wall, iphone | `lists` |
| J6.7 | Open Home upkeep under Lists, add a house job with the wall keyboard, tap Done (the next due day moves on by its frequency), and Undo a mistaken Done. | built | wall | `maintenance` |
| J6.8 | An overdue house job sorts first and badges the Lists menu item and the Home upkeep tab until it is done. | built | wall | `maintenance` |
| J6.9 | A grown-up edits a house job's frequency, time and notes, or deletes it. | built | wall, iphone | `maintenance` |
| **J7** | **Meals plan and saved meals to grocery** (Parent at the wall) | | | |
| J7.1 | Plan a dinner; it shows in Meals and on the calendar week. | built | wall, iphone | `meals` |
| J7.2 | Edit or delete a planned meal. | built | wall, iphone | `meals` |
| J7.3 | Save a meal, add its ingredients to Grocery, plan a day from it. | built | wall | `saved-meals` |
| J7.4 | A meal edited offline is saved once back online. | built | wall | `offline` |
| J7.5 | Meals fit a phone with no sideways scroll. | built | iphone | `meals` |
| J7.6 | Saved meal writes need a grown-up; reading and adding to Grocery do not. | built | wall | `saved-meals` |
| **J8** | **Photo frame slideshow and sleep schedule** (The wall unattended, critical) | | | |
| J8.1 | When idle the wall returns Home, then starts the photo frame; a touch leaves it. | built | wall | `critical-flows`, `display-role`, `idle`, `slideshow` |
| J8.2 | The slideshow plays on its interval, preloads, and fills both photo shapes. | built | wall | `slideshow` |
| J8.3 | The frame overlay shows the clock, date, weather and next event. | built | wall | `frame-overlay` |
| J8.4 | On this day favors past-year photos. | built | wall | `slideshow` |
| J8.5 | The sleep schedule and Sleep now power the display down and back. | built | wall | `display-power-poll`, `display-power`, `shell`, `sleep-schedule-settings`, `wall-power-settings`. Simulated: the screen-power calls are proven against the API; the real panel is only checked on the Pi (hub-xcr) |
| J8.6 | At night the dim, warm clock names the morning's first event; a touch wakes the app. | built | wall | `night-clock` |
| J8.7 | A grown-up adds photo folders, hides a photo, and sets the interval. | built | wall | `photo-library`, `slideshow` |
| J8.8 | A grown-up connects Google and imports photos with the Google Photos picker. | built | wall | `photo-google-import` |
| J8.9 | The photo frame plays Live Photo clips. | built | wall | `slideshow` |
| **J9** | **Parent sets up the household** (Parent on a phone or iPad, critical) | | | |
| J9.1 | A fresh hub shows setup, creates the first grown-up and PIN, then guards the routes. | built | wall | `setup` |
| J9.2 | Add and edit family members. | built | wall | `family` |
| J9.3 | Unlock with the PIN; five wrong attempts lock it; Lock ends the session. | built | wall, iphone, ipad | `lock`, `pin-phone`, `pin` |
| J9.4 | Create, edit and archive chores, habits, routines and rewards. | built | wall | `chores-admin`, `habits-admin`, `rewards`, `routines-admin` |
| J9.5 | Choose wall or personal device, screen direction, idle timers and the sleep schedule. | built | wall, iphone, ipad | `display-role`, `idle`, `orientation` |
| J9.6 | Choose appearance, sounds, quiet hours and the wave palette. | built | wall | `appearance`, `birthdays-settings`, `sound-settings`, `sound-themes`, `wave-background` |
| J9.7 | Pick the household time zone and weather location. | built | wall | `time-zone`, `weather` |
| J9.8 | Set up notifications and send a test. | built | wall | `notifications-settings` |
| J9.9 | Export all data as JSON; a bad import is refused. | built | wall | `data-export` |
| J9.10 | Every admin page and form fits a phone without sideways scroll. | built | iphone, ipad | `phone-admin` |
| J9.11 | Set the reading and practice activities kids earn stars for. | built | wall | `practice-settings` |
| **J10** | **Music** (Kid at the wall) | | | |
| J10.1 | Pick a playlist; it plays with big controls and pause. | built | wall | `music-tab`. Simulated: Spotify and the Pi speaker are fakes in the tests |
| J10.2 | Volume stops at the parent cap. | built | wall | `music-tab` |
| J10.3 | An asleep speaker shows a sheet and Try again starts the music. | built | wall | `music-tab` |
| J10.4 | A grown-up connects Spotify, curates playlists and sets limits. | built | wall | `music-order`, `music` |
| J10.5 | A grown-up changes the speaker: scan, pair, test sound. | built | wall | `music-speaker` |
| **J11** | **Timers** (Everyone) | | | |
| J11.1 | Open Timers from Home and start one. | built | wall, iphone, ipad | `home-screen`, `timers` |
| J11.2 | Pause, add a minute, cancel; the pill follows along. | built | wall | `timers` |
| J11.3 | A finished timer shows a banner and sounds the alarm until dismissed. | built | wall | `timers` |
| **J12** | **Family notes and message board** (Everyone) | | | |
| J12.1 | A kid posts a sticky note without a PIN; an adult pins it; anyone dismisses it. | built | wall | `notes` |
| J12.2 | A note that has expired is gone. | built | wall | `notes` |
| J12.3 | The same flow works on a phone. | built | iphone | `notes` |
| **J13** | **Vacation mode and streaks** (Parent at the wall) | | | |
| J13.1 | Set vacation: the kid board pauses, and ending it restores the jobs. | built | wall | `vacation` |
| J13.2 | A grown-up sets and ends vacation from Settings. | built | wall | `vacation-order`, `vacation` |
| J13.3 | The kid sees a streak badge and a milestone banner paid exactly once. | built | wall | `streaks` |
| **J14** | **Games** (Kid at the wall) | | | |
| J14.1 | A grown-up adds a game; it shows on the Games tab, opens in a frame, and Back returns. | built | wall | `games` |
| J14.2 | A game that cannot load shows a friendly message. | built | wall | `games` |
| J14.3 | The game form warns about home-network addresses but still saves. | built | wall | `games` |
| J14.4 | Open the built-in Space Junk from the Games tab, pick level 1, fling a Junkbot, restart, and go back to the levels. | built | wall | `space-junk` |
| J14.5 | Winning a level unlocks the next and keeps the best in-game stars (no hub stars); a used-up level shows the end card. | built | wall | `space-junk` |
| J14.6 | Space Junk waits behind the same lock as Games. | built | wall | `space-junk` |
| **J15** | **Siri shortcuts API** (Parent on a phone or iPad) | | | |
| J15.1 | A grown-up makes a Siri token, sees it once, then revokes it. | built | wall | `siri-settings` |
| J15.2 | Siri adds a list item and does a Star Job with the token. | built | iphone | `src/routes/api/siri.spec.ts`. Simulated: the Shortcuts app on a real iPhone is not driven; the API is covered by unit tests |
| **J16** | **Every screen fits every device** (Everyone, critical) | | | |
| J16.1 | Every tap target meets 60 px (96 px on kid screens) and nothing sits behind hover. | built | wall | `calendar-view`, `design`, `shell`, `tap-targets` |
| J16.2 | All wall text is legible and the layout has no overflow in portrait. | built | wall | `legibility`, `portrait-layout` |
| J16.3 | Phones and iPads in both orientations fit the shell, clear the safe areas, and avoid input zoom. | built | iphone, ipad | `ios-input-zoom`, `ipad-pages`, `ipad-shell`, `nav-long-label`, `phone-landscape-pages`, `phone-landscape`, `safe-areas`, `setup-phone-width` |
| J16.4 | Pages have no serious accessibility violations. | built | wall | `a11y`, `kid-chores` |
| J16.5 | Taps and celebrations stay fast. | built | wall | `celebrate-perf`, `interaction-perf` |
| J16.6 | The hub installs to the Home Screen and the container serves health and shuts down cleanly. | built | wall, iphone, ipad | `body-size-limit`, `home-screen`, `home`, `shutdown` |
| **J17** | **Home controls (Home Assistant)** (Everyone) | | | |
| J17.1 | Tap a big Home controls tile: it flips at once and settles with the server. | built | wall | `home-assistant` |
| J17.2 | A failed tap rolls back and says so. | built | wall | `home-assistant` |
| J17.3 | Unreachable Home Assistant is handled gracefully, and the card is hidden when nothing is configured. | built | wall | `home-assistant` |
| J17.4 | A grown-up connects Home Assistant, tests it, picks, renames and reorders entities. | built | wall | `home-assistant`. Simulated: Home Assistant is a fake server in the tests |
| J17.5 | Home sensors show temperature, humidity and door or window state, read-only, with Not updating and Unavailable states. | built | wall | `home-assistant`. Simulated: Home Assistant is a fake server in the tests |
| J17.6 | A grown-up makes a screen token for Home Assistant (shown once, with a ready-to-paste snippet) so automations can wake or sleep the wall, and can revoke it. | built | wall | `home-assistant`. Simulated: Home Assistant is a fake server in the tests |
| J17.7 | A grown-up picks a Home Assistant motion sensor (or None) and the wall wakes when it turns on, but not just because it was already on. | built | wall | `home-assistant`. Simulated: Home Assistant is a fake server in the tests |
| J17.8 | A grown-up finds the WiZ bulbs, names them, and switches and dims each one; a bulb that does not answer says so. | built | wall | `lights-settings`. Simulated: The bulbs are mocked API responses in the tests |
| **J18** | **Drawing board** (Kid at the wall) | | | |
| J18.1 | Draw with a pen or finger on the Home notes card and post it to the board. | built | wall | `drawing` |
| J18.2 | Tap a drawing to enlarge it; anyone dismisses it. | built | wall | `drawing` |
| J18.3 | Pick any color from the big grid, reuse recent colors, choose a brush size, or highlight. | built | wall | `drawing` |
| J18.4 | Open Shapes, pick a shape or stamp, then tap or drag on the canvas to place it; Undo takes it back. | built | wall | `drawing-line-styles`, `drawing-new-shapes`, `drawing` |
| J18.5 | Tap Fill, pick a color, then tap inside a closed area to paint it (a small gap in a hand-drawn outline still keeps the color inside); Undo takes the fill back. | built | wall | `drawing` |
| J18.6 | Save an unfinished drawing, then reopen or delete it later from My drawings. | built | wall | `drawing` |
| J18.7 | Pick a coloring page and color it in with Fill and the pens; the outlines stay put. | built | wall | `drawing` |
| J18.8 | After placing a shape or stamp (now including a speech bubble and animals), move, resize and turn it before it is committed. | built | wall | `drawing` |
| J18.9 | While a placed shape is still selected, picking a color, brush size or outline/filled restyles it. | built | wall | `drawing` |
| J18.10 | Pick a background color for the board; erasing shows that color, and it is saved and posted with the drawing. | built | wall | `drawing` |
| J18.11 | Pick a photo from the family photo library and draw on it; the photo cannot be erased and is saved with the drawing. | built | wall | `drawing` |
| J18.12 | Open Layers to hide or show the drawing and the picture (photo or coloring page); posting leaves out a hidden layer. | built | wall | `drawing` |
| J18.13 | With no background picked, the saved thumbnail and the posted drawing are white paper, not black. | built | wall | `drawing` |
| J18.14 | Tap Clear all to reset ink, page, photo and background; tap Undo clear (or Undo) to bring the board back, and Redo to re-apply. | built | wall | `drawing-clear-all` |
| J18.15 | Pick white, grey, brown or skin-tone colors and an opacity step (25 to 100 percent) for pen strokes and shapes; opacity also restyles a selected shape. | built | wall | `drawing-colors` |
| J18.16 | The drawing board shows a daily prompt, a random pick that stays for the day and skips recently shown ones; Shuffle gives another, Start it (on every prompt) puts a half-done sketch on the board as ink to finish, Hide removes it for the day, and a grown-up can turn prompts off in Settings > Drawing. | built | wall | `drawing-prompt` |
| J18.17 | Turn on Snap shapes and draw a rough circle, rectangle, triangle, line or arrow to get the clean shape; tap Keep my line (or Undo) to get the original stroke back. Snap is off until you turn it on. | built | wall | `drawing-snap` |
| J18.18 | Tap Share on the board; another device is invited and joins with one tap. Strokes show on every board as they are drawn, each person undoes only their own, and drawing carries on offline and syncs on reconnect. | built | wall | `drawing-live` |
| J18.19 | With Kids' drawings on in Settings, a posted drawing shows in the photo frame among the photos with the artist's name and a gentle pan; with it off, drawings never appear. | built | wall | `drawing-frame` |
| J18.20 | Turn on Kaleidoscope (6 or 8 slices) under Magic and every stroke repeats around the middle of the board, turned and reflected like a snowflake. One Undo removes all the copies, it works with every brush, and turning it off draws plain ink again. | built | wall | `drawing-kaleidoscope` |
| J18.21 | Posting a drawing made while the daily prompt shows earns the artist one star, once a day; Who drew it? shows the star on offer and the day streak, and a grown-up can turn prompt stars off in Settings > Drawing. | built | wall | `drawing-prompt-stars` |
| J18.22 | With the paint bucket, pick Stripes, Dots, Stars, Scales or Bricks (or Solid) and tap a closed area: it fills with that pattern in the chosen color, only inside the area. Undo removes it, and it stays when the drawing is saved, reopened or posted. | built | wall | `drawing-pattern-fill` |
| J18.23 | Pick a letter (A to Z) or number (0 to 9) tracing page from the page picker: a dotted guide with a start circle and arrow for each stroke appears under your pen, the eraser cannot rub it out, and it saves and reopens with the drawing like a coloring page. | built | wall | `drawing-tracing` |
| J18.24 | Turn on Smooth lines and a wobbly freehand line comes out steadier, ending right where you lift your finger; it is off until you turn it on and is remembered on this device. | built | wall | `drawing-smooth` |
| J18.25 | Pick Lasso and circle some of the ink: the lines inside get a dashed box. Drag to move them, pull the corner to resize, or tap Copy for a duplicate; each is one Undo step. | built | wall | `drawing-lasso` |
| J18.26 | In My drawings, open Art book and pick a kid: their posted drawings sit by month, newest first, and Then and now shows their earliest drawing beside their latest, or any two months side by side; a kid with no drawings gets a friendly empty book. | built | wall | `drawing-art-book` |
| J18.27 | Replay a saved drawing and tap Make a video: the replay is recorded as a short WebM clip (at most 15 seconds, small file) and a Save video button downloads it. Nothing is uploaded. | built | wall | `drawing-replay` |
| J18.28 | Play the Monster game on one screen: each player draws only their band (head, body, legs, or feet), the earlier parts are folded away except a thin strip to line up the neck, and Reveal! shows the whole monster to post like any drawing. | built | wall | `drawing-monster` |
| J18.29 | With the paint bucket, pick Gradient, choose a second color, and tap a closed area: it fills from your current color at the top to the second color (white at first) at the bottom, only inside the area. Undo removes it, and it stays when the drawing is saved, reopened or posted. | built | wall | `drawing-gradient-fill` |
| J18.30 | Tap Wiggle and the lines boil like a hand-drawn cartoon (still if reduced motion is on); the strokes underneath never change, Undo works, it is still when off, and a drawing saved with Wiggle wiggles again when reopened. | built | wall | `drawing-wiggle` |
| J18.31 | After circling some ink with the Lasso, tap Swim, Fly, Bounce or Launch and it loops across the board while the rest stays still; circle other ink for a second motion. Stop or Undo takes it off. The motion is saved with the drawing and plays again when it is reopened; posting shares the still picture, and reduced-motion settings keep it still. | built | wall | `drawing-animate` |
| J18.32 | Under Magic, tap How to draw and pick a guide (cat, dog, house, car, flower or fish): faint lines show on the board to trace, Next adds the next step with the earlier ones staying faint, Back goes back and Done hides the guide. The guide lines are never ink: they are not erased, saved or posted. | built | wall | `drawing-guide` |
| J18.33 | A grown-up sets a drawing challenge for one kid in Settings > Drawing; it shows on the board instead of the daily prompt ("A challenge for <name>"), and tapping Done or posting as that kid clears it. | built | wall | `drawing-challenges` |
| J18.34 | Turn on Ruler in Magic and a see-through ruler appears: drag its grip to move it, drag the turn handle or twist two fingers to rotate it. A stroke that starts by its edge comes out dead straight; strokes elsewhere are normal. The ruler is never ink and is not saved or posted. | built | wall | `drawing-ruler` |
| J18.35 | While sharing, tap Guess game under Together: one board gets a secret word to draw, the other sees the strokes live and four big answers. A right pick celebrates on both boards, a wrong one says try again, New round swaps who draws, and if a board drops the round ends cleanly. | built | wall | `drawing-guess` |
| J18.36 | Post a drawing, then dismiss its note (or let it expire): the drawing stays in that kid's art book. A parent can tap Remove under a drawing to take it out of the book for good. | built | wall | `drawing-art-book` |
| J18.37 | Turn on Protractor in Magic (it swaps with Ruler) and a see-through half-circle with degree marks appears: drag its grip to move it, drag the turn handle to rotate it. Start a stroke at its center and pull away: the line comes out dead straight at the nearest 15 degrees. The protractor is never ink and is not saved or posted. | built | wall | `drawing-protractor` |
| J18.38 | Circle ink with the Lasso and move, resize or copy it while drawing together: the other board sees the ink move too. Eraser scribbles over that ink come along, so the erased gaps stay in the right place. | built | wall | `drawing-lasso-live` |
| J18.39 | Post a drawing made with Wiggle on and its note on the board boils like the drawing did, and it boils again when enlarged (still if reduced motion is on). A drawing posted without Wiggle stays a still picture. | built | wall | `drawing-wiggle` |
| J18.40 | In Draw and guess each board picks Who's playing first. When the guess is right, both kids playing earn one star in the star ledger, once per solved round (grown-ups earn none), and a grown-up can turn it off under Settings > Drawing > Stars for the guess game. | built | wall | `drawing-guess-stars` |
| **J19** | **Sitter mode** (Parent at the wall) | | | |
| J19.1 | A grown-up fills in the info card: emergency contacts, address, allergies, bedtimes, house rules, pets with the vet and pet emergency hospital, Wi-Fi and notes for tonight. | built | wall | untested: undefined |
| J19.2 | Start a sitter session now or on a schedule, with an optional sitter name, 4-digit PIN and permissions. | built | wall | untested: undefined |
| J19.3 | Extend a session or end it early; it ends itself at its end time. | built | wall | untested: undefined |
| J19.4 | The wall gets the info card only during an active session, and with a PIN only after the sitter enters it. | built | wall | untested: undefined |
| J19.5 | The sitter always has the Emergency info button (behind the sitter PIN when one is set), and the parent-only parts of the wall are locked while a session runs. | built | wall | `sitter-load-race`, `sitter-wall` |
| J19.6 | A parent starts, extends and ends a session from their phone, and the sitter can check in (kids in bed, all good, call me). | built | wall | `sitter-load-race` |
| J19.7 | After a session, the parents read a short log of the check-ins and when they happened. | built | wall | untested: undefined |
| J19.8 | When the parents allow it, the sitter checks Star Jobs with the sitter PIN; otherwise approving stays with the parents. | built | wall | `sitter-wall` |
| J19.9 | While a session runs the wall's home is tonight's plan: dinner, evening routines, each child's bedtime and when the parents are back, plus the house rules. | built | wall | `sitter-wall` |
| J19.10 | On the sitter's home each child's To-Dos for tonight can be ticked off, and the Kids in bed / All good / Call me buttons tell the parents. | built | wall | untested: undefined |
| **J20** | **Check the home network** (Parent on a phone or iPad) | | | |
| J20.1 | See which devices are online, room by room on a floor plan of the house. | built | wall | `network` |
| J20.2 | Import the floor plan and move devices to the rooms they are in. | built | wall | `network` |
| J20.3 | Get told when a device drops off, and name a device the hub hasn't seen before. | built | wall | `network` |
| **J21** | **Local AI helpers on the Mac Studio** (Parent on a phone or iPad) | | | |
| J21.1 | A grown-up sees which Studio models are working, tests one, and turns the household AI switch on; with AI not set up, the page says how to set it up. | built | wall | `ai-settings`. Simulated: The Studio is mocked API responses in the tests |
| J21.2 | A grown-up sees the AI work queue (what is running, what waits and why, recent jobs with outcome and error), cancels a waiting job and retries a failed one, including while the Studio is offline. | built | wall | `ai-queue`. Simulated: The queue and the Studio are mocked API responses in the tests |

<!-- journeys:end -->
