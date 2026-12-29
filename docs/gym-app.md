# Gym app ("Peak") at sahangamage.click/gym

Read this first when working on `/gym`. It is the map of how the training app fits together.
Backend resources (API, Lambdas, DynamoDB) live in the other repo: `my-aws-environment/README.md`.

## What it is

A personal training app (for each person with the Gym section on; the plan itself is still the owner's).
It shows the next session from a rule-based powerbuilding plan, lets you log the workout in the app
(Jefit-style, works offline), and charts history. It is an installed web app (PWA) on the owner's phone.

**Two layouts.** Phones (< 1024px) get the plan + logging view below. Desktop (>= 1024px) gets an
**overview** (`GymOverview`): hero stats, strength per ranked lift with sparklines, weekly volume, an 18-week
consistency grid, muscle split, recent sessions and the 5-day plan. Clicking a lift, session, muscle or plan day
opens a right-hand drawer (lift = `ExerciseHistory` in drawer mode). Desktop never starts or logs a workout, but sets already logged can be edited there too.

## Data flow

```mermaid
flowchart LR
  subgraph Phone["Browser / installed PWA"]
    plan["/gym  GymPlanPage<br/>phone: timeline · plan · rank"]
    overview["GymOverview (desktop ≥1024px)<br/>stats · drill-down drawer"]
    session["WorkoutSession<br/>sets · rest timer · notes"]
    hist["ExerciseHistory<br/>graph · session list"]
    queue["offlineLog.ts<br/>pending queue (localStorage)"]
    cache["history cache (localStorage)"]
    sw["sw.js<br/>app + pictures cache"]
  end

  subgraph AWS["website-backend (my-aws-environment)"]
    api["HTTP API + JWT"]
    fitness[("FitnessTracker<br/>exercise_name + workout_date")]
    jefit["JefitSync Lambda<br/>every 3 hours"]
    renpho["RenphoSync Lambda<br/>body weight"]
  end

  jefitapi(["Jefit"])
  renphoapi(["Renpho"])

  plan -- "GET /fitness?exercise_name=" --> api
  api --> fitness
  plan --> cache
  plan --> session
  plan --> hist
  plan -- "same history, no logging" --> overview
  overview --> hist
  session -- "every tick" --> queue
  queue -- "POST /fitness (retry until it works)" --> api
  jefit -- "put, skips source=peak" --> fitness
  jefit --> jefitapi
  renpho --> fitness
  renpho --> renphoapi
```

## Files

| File | Job |
|---|---|
| `src/app/pages/GymPlanPage.tsx` | The page: session timeline, the plan for the selected session, rank card, Start workout bar. |
| `src/app/components/GymOverview.tsx` | Desktop overview (>= 1024px): stats, charts, drill-down drawers. Gets `history` from `GymPlanPage`. |
| `src/app/lib/gymPlan.ts` | All plan logic and the routine itself (`getPowerbuildingRoutine`). Read its header comment for the progression rules. |
| `src/app/components/WorkoutSession.tsx` | Logging screen: swipe pager, set rows, rest timer, session clock, plates, notes. |
| `src/app/lib/offlineLog.ts` | Queue + sync + `buildPayload` (turns entered sets into a cloud row). |
| `src/app/lib/editRow.ts`, `src/app/components/SetEditor.tsx` | Editing a logged session (see below): the rules, and the editor used by the history list, the desktop session drawer and the phone's finished-day view. |
| `src/app/lib/resumeWorkout.ts` | Resuming a workout finished by accident (see below). |
| `src/app/components/ExerciseHistory.tsx` | Graph (1RM, volume, x bodyweight), ranges, tier ladder, every past session. For the three main lifts each session shows the plan's target (replayed from the history before it) vs what was done, Hit / Missed. |
| `src/app/components/ExerciseNotes.tsx` | Past notes list. |
| `src/app/components/gymkit.tsx` | Gym look on top of the hub's `appkit.tsx` (glass cards, emerald `ACC.gym` accent, pills, chips). Button text colours carry `!` because global CSS colours every `<button>`/`<a>`. |
| `src/app/lib/strengthStandards.ts` | Bodyweight-ratio tiers (Beginner to Elite). Approximate numbers; edit freely. |
| `src/app/lib/exerciseMedia.ts` | Exercise pictures (public domain, `public/exercises/`), muscle, and display names. |
| `src/app/pages/GymPage.tsx` | The old tracker at `/gym/tracker`. Separate, kept for now. |
| `public/sw.js`, `public/manifest.json` | Offline caching and install metadata (scope `/gym/`). |

## The one cloud row

`FitnessTracker` has **one row per exercise per day** (key: `exercise_name` + `workout_date`).
A row holds: `raw_logs` (`"kgxreps,kgxreps"`, always **kg**), `set_types` (same length: `warm-up`,
`default`, `drop`, `failure`), `one_rep_max_kg/lbs`, `total_volume_lbs`, optional `notes`, and `source`
(`jefit`, `peak`, or none for old rows). The plan works in **lb**; the conversion happens when reading
(`parseSets`) and writing (`buildPayload`).

- Logging the same exercise in two sessions on one day shares one row. `WorkoutSession` keeps earlier sets
  as `base` and appends to them without altering their stored values.
- The Jefit sync replaces rows it owns but skips `source = peak`.
- Pull-ups are stored as **total load** (body + added), and the body part is whatever weigh-in had synced when the set was logged. Don't
  subtract another day's weigh-in from it. `onDayWeight` (`gymPlan.ts`) re-bases every session when reading: added weight as it was on the belt,
  on **that day's** weigh-in (no weigh-in that day: the last one before it). The plan, charts, lists and the hub trend use those rows; stored
  rows stay as they are, and editing works on `row.stored`. Pull-up targets round the **added** weight to 5 lb, not the total.
- `/gym` asks for a Renpho sync on opening when today has no weigh-in yet (owner, at most every 30 minutes); the scheduled one runs at 23:00 UTC.
- Rows are read from `GET /me/fitness` and are private to each person. `POST /fitness` needs the Gym section and replaces the whole row, so retrying is safe. Notes need the `notes` field
  (backend change applied 2026-11).
- **Editing a logged session** (`editRow.ts`; Android port in `GymLog.kt`, change them together) rebuilds the whole row: weight, reps, set type,
  note, sets added or removed. Weights left alone keep their exact kg, and changing only tags or the note keeps the stored 1RM and volume. The row
  becomes `source = peak`, so the Jefit sync won't undo it. Weight and rep changes re-plan the lift, since the plan replays history. The website
  refuses to save when the row changed on another device since the page loaded. Today can't be edited while its workout is open, because the
  workout screen re-sends today's whole rows.
- No delete route: unticking every set does not remove a row already saved.

## How the plan decides things

- **Plan start** is `PLAN_START` in `gymPlan.ts`. Week 1 is the calendar week (Mon to Sun) containing it.
- **Which day a session was** is inferred, not stored: `assignedSessions()` looks at main lifts per date
  (bench = Day 1/4, squat + pull-up = Day 2/5, accessory-day lifts = Day 3). `nextDayIndex` follows from it.
- **Main lifts** (bench, squat, weighted pull-up): top set + back-offs on a 4-week wave; estimated max replayed
  from history; deload every 4th cycle or after two misses. A miss floors the max at 95% of the 60-day best, or 97.5% when it was one rep short at the target weight. **Accessories**: double progression, 8-12 reps, from the heaviest weight done for 8+ reps in two sets over the last 3 sessions (warm-ups, drop sets and heavy low-rep sets don't set it). Rep targets aim for one more than last time; weight goes up when every set hits 12, or a step early when the 5-session trend is rising and the other sets are strong enough.
  Barbell accessories snap to 5 lb. Back-offs never drive progression; the top set does.
- **Effort indicator** (display only, no rule change; `effortCheck` / `effortTrend` in `gymPlan.ts`): tag the top set
  F (failure: tap the set number until it shows F) to mean "that was my last rep". A tagged top set shows a line under the
  lift in `WorkoutSession`: green when every back-off hit its weight × reps, amber when any fell short (it cost volume).
  `ExerciseHistory` shows it per session plus a trend over the last 6 sessions. Untagged top sets show nothing.
  Web only; the MCP and Android ports don't show it.
- **The timeline** (`SessionStrip`) is: logged sessions since the plan started (skipped days between them, from `missedDays()`, show as red "Missed" cards and use up their slot in the week), then the next sessions. Sessions
  still due this calendar week use this week's numbers; later ones use the +1 week projection (the plan can
  only project one week ahead).
- **Effort notes** (`effortNote` in `gymPlan.ts`, ported to Android): on Day 3 the workout screen tells you to hold back on triceps (2 reps in
  reserve, 3 sets) and not to grind the last side delt set, because bench is next. Advice only; planned sets don't change.
- Swaps: either/or exercises are defined in `ALTERNATIVE_PAIRS` (`gymPlan.ts`); the page opens on the one done
  most recently.

The MCP server (`my-aws-environment/terraform/mcp`, tool `gym_history`) has a JS port of the main-lift replay
(`src/gymPlan.mjs`), and the Android app (`track-android`, `data/GymPlan.kt`, fixtures from `tools/gym-fixtures.mjs`) has
a Kotlin port. Change the progression rules in all three places (Android: new APK via `build-apk.sh` + `publish-update.sh`).

## Offline behaviour

- Every tick is saved to `localStorage` and queued (`peak_pending_logs`); it is sent immediately when online and
  retried on reconnect and every 30 seconds. The header and workout bar show the sync state.
- Pseudo-exercises start with `__` and are hidden from exercise lists: `__SESSION_STATE__` (below) and `__WEIGH_TAGS__`
  (weigh-in tags from the Body page, see food-app.md). Both ride the same offline queue.
- Whether today's workout is open or finished is a cloud row: pseudo-exercise `__SESSION_STATE__` (one row per
  date, `raw_logs` = `open` | `finished`, like `Body Weight`). The first ticked set writes `open`; Finish and
  Discard write `finished`. It rides the same queue, so it works offline, and every device agrees. The `/app` hub also
  reads these markers for "last workout" and the 14-day dots (cached in `hub_gym_days_v1`). "Resume"
  shows when the marker is `open`. The hub's Gym panel/tile also shows a **strength trend** (`src/app/lib/liftTrend.ts`):
  it fetches bench, squat, barbell row and weighted pull-up history itself (cached in `hub_lift_rows_v1`, seeded from
  `peak_history_cache` on first visit), takes the best Epley e1RM per session (pull-ups as total load), and calls
  each lift up / flat / down from the least-squares slope over its last 5 sessions (±1% = flat). With no marker (older days) the device's own `peak_active_session` draft
  (version 2, today only, needs a ticked set) is used, then the fallback "today has app-logged sets and this
  device's `peak_finished_date` is not today".
- **Resume a finished workout** (`resumeWorkout.ts`; Android port in `GymLog.kt` / `GymRepository.kt`, change them together): after Finish or
  Discard, "Resume today's workout" shows under Start and on the Today card until midnight. Finish keeps a copy of the draft in
  `peak_finished_session`; resuming moves it back to `peak_active_session` and writes the marker `open`. Each kept draft is used only if it still
  matches the saved row, so sets edited after Finish win. With no copy (another device) the workout is rebuilt from today's rows.
- Last good history per exercise is kept in `peak_history_cache`, and `sw.js` caches the app shell and pictures,
  so `/gym` opens with no signal (after one online visit).

## Gotchas

- **New routes need a build copy.** It is a single-page app on GitHub Pages: `npm run build` copies
  `dist/index.html` into each route folder (`dist/gym/`, `dist/gym/tracker/`, ...). Add new URLs to that script.
- **Access checks here are display only:** `Gate.tsx` uses the sections from `GET /me`, and `isAdmin` (Jefit sync, `/app/people`)
  compares the token's `sub` with `VITE_OWNER_SUB`. The real enforcement is the API.
- **Global CSS fights Tailwind in places.** `section`, `h1`/`h2` get margins and `button` colours from global
  styles. Use `div` or inline style when a utility class does not apply.
- **Never put `overscroll-behavior` on `body`** (only `html`): `body` is a scroll container here and it blocks
  touch scrolling.
- **Today looks "done" once a set is ticked** (rows save to the cloud immediately). While today is open (marker, or a draft with a
  ticked set), `GymPlanPage` plans from `planHistory` (today's rows removed) so the day and targets stay put and
  Resume reopens the same workout. `WorkoutSession` still gets the full history.
- Exercise names are keys into history. Renaming one in code splits its history; use `displayName` in
  `exerciseMedia.ts` to change what is shown.
- **No `position: sticky` for side panels.** `body` is the scroll container (`overflow-x: hidden`) but never scrolls,
  so sticky does nothing. The desktop drawers use `position: fixed` (`DRAWER` in `ExerciseHistory.tsx`).
- Pictures: two frames per exercise from free-exercise-db. The single-arm triceps press machine has no picture.

## Deploy

Push to `main` deploys via GitHub Pages (`.github/workflows/pages-deploy.yml`). Frontend PRs can be merged after
review. Backend changes go through `my-aws-environment` (branch, PR, CI plan, merge, CI applies).
