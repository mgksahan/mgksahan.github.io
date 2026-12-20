# Organizer at sahangamage.click/app/time (alias /app/organizer)

Read this first when working on the Organizer (formerly the "Time" tracker; code and kinds still say track/Track). It lives at `/app/time`, with `/app/organizer` as an alias route (same `TrackPage`), the "Organizer" app inside the personal app hub at `/app` (`HubPage.tsx`, owner only: phone shows a hero strip, tiles and the next tasks; desktop is a control center with a hero row (points today vs 7-day average, kcal ring, weight, focus time) and Organizer/Food/Body/Gym panels; tasks can be ticked from "Up next"). Old `/track` URLs redirect to `/app/time`, keeping query and hash (`TrackRedirect` in `routes.tsx`). Owner only (signed-out visitors go to `/login?next=/app/time`). The "‹" before the title goes back to `/app`.
Backend resources live in `my-aws-environment/terraform/website-backend` (`TrackerItems` table, `TrackFunction`).

## What it is

Tasks with story points, a calendar, and a timer, all tagged Work / Learning / Personal. Time adds up per activity
(a linked task, or a typed label). Switching activity while the timer runs saves the old stretch and starts the new one.
Optional focus blocks (15 to 90 min) alert you when a block ends while the clock keeps counting; the alert offers a break.
If no alert button is clicked, it nags again at +1 and +2 min (louder each time) and stops tracking at +3 min, saving time only up to the block end (page must be open).
Tasks can have no due date (shown as "No due date", not on the calendar). The reward is story points (below), not time: the timer and tracked time work as before (for long tasks) but earn nothing.

**Story points (data contract, shared with the MCP server and the Android app).** A task has `pts` (Fibonacci 1, 2, 3, 5, 8, 13; 0 / absent = unpointed), `ptsBy?: "manual" | "claude"` and `ptsNote?` (Claude's one-line reason). A task counts as pointed only when `ptsBy` is set **and** `pts` is on the scale (`taskPts` in `trackStore.ts`): older tasks carry a legacy `pts: 10` from when the field was unused, and those count as unpointed. Points are earned when the task is completed (`done && !missed`), on the day of `doneAt` (`earnedPts`). Recurring series (`settings.series`) may carry the same three fields; `ensureRecurring` copies them onto each day's task.
UI: the Add task form and the Recurring tab have a points picker (chips 1 2 3 5 8 13; `PtsPicker`); every task row, calendar day task, board card with a task, subtask and series row has a small badge (`PtsBadge` in `TrackPoints.tsx`: "5 pts", a violet ✦ when Claude set it, tooltip = `ptsNote`). Click the badge to change or clear (also on done tasks); setting from the UI stores `ptsBy: "manual"` and drops the note (`setTaskPts`, `setSeriesPts`, which also updates the series' open day).
Score: the left card shows points today, total points and a level (50 pts per level). Stats opens with **Points earned** for the range (per category, per day bars, the pointed tasks done) and a small "Legacy (time-based)" figure (the old 1 per 10 min); Time allocation follows below.
Board tab: sticky-note cards in swim lanes (default Ideas / Next up / Doing / Done; rename, add, delete lanes). Drag a card by its grip to reorder or move lanes (animated with `motion`).
"To tasks" on a card creates a no-due-date task linked to it; the card then shows "On task list" / "Task done". Deleting a card keeps its task.
Every task also gets a board card (id `c_<taskId>`, made by `adoptTasks` when the Board opens: open -> Next up, done -> Done). Deleting a task deletes that card; deleting a card keeps the task.
**Epic model.** An epic is a board card with `epic: true` and no task of its own. It lives only on the Board; the Tasks page shows it just as the chip on its subtasks. Its own time is logged against the card id, its due date and done flag live on the card (`card.due`, `card.done`). `convertToEpic` (task card -> epic, also the Layers button on a Tasks-page row via `convertTaskToEpic`) removes the task and moves its time to the card; `convertToTask` creates a task again and turns every subtask into a free task with its own card. Old data where an epic still had a task is normalised by `migrateSubs`.
**Plain notes in Done.** A jotted card with no task is not a task, so it used to just change lane (no strike-through, nothing in Tasks). `completeDoneNotes` (run when the Board opens or changes) now gives every non-epic card sitting in Done a completed task `d_<cardId>` and links it, so it is struck through and listed under Completed; it also repairs a card whose task was deleted. Dragging it out of Done reopens the task.
Done: dragging a card into the Done lane completes it (a task, or an epic and all its subtasks); dragging out reopens it. The epic checkbox does the same. Dropping a plain card on an epic makes it a subtask (`moveIntoEpic`); the unlink icon on a subtask frees it (`detachSubtask`). Cards have a Track button: time goes to the linked task, or to the card id when there is no task, and an epic's total includes its subtasks' tasks.
A task ticked off on the phone widget (which cannot move cards) is settled when the Board opens: `settleDoneTasks` moves its card to Done if the task was completed after the card was last touched.
Category can be changed after creation: click the category on a task row, a board card's dot, or an activity's dot in Stats (`setActivityCat`: changes the task, its cards and all its time entries, so Stats follow); a dot on a Calendar time entry changes just that entry.
Stop / switch on a paused timer saves the stretch ending when it was paused (`Segment.pausedAt`; for older or phone pauses, the timer doc's `updatedAt`), so a timer paused days ago lands on that day, not on the day Stop is pressed. Accidental time: a stretch under 30 s is not saved (`MIN_ENTRY_MS`), Stats lists only activities of a minute or more, deleting a task also deletes its entries if they total under a minute (real time is kept), and `pruneTinyEntries` removes old sub-30 s entries after the first sync of a session.
Names are shared: click a task title (Tasks, Calendar), a board card, an epic or a subtask to rename. `renameTask` / `renameCard` keep the task, its card, epic subtasks and (for cards tracked on their own) time entries in step; a card's first line is the task title.
Safety: a blank name is never saved (editing a card and leaving it blank restores the old name; it used to delete the card). Deleting a card shows an Undo bar for 12 s; deleting a task with a minute or more of tracked time asks first.
Tab changes fade (`goTab`: fade out, swap `view` after 140 ms, fade in; content is never unmounted mid-fade, so fast clicks cannot leave it blank). Ticking a task done (`toggleTaskDone`) moves its card to the top of Done; reopening moves it to Next up. Going to Board collapses the left column (width animation on `motion.aside`, content fixed at 360px inside) while the right card grows with flex; the new content fades in after a delay so it never shows mid-resize.
Epics look rich (tint, thick edge, bold title); plain cards are quiet. Due date is editable on any card: it is the linked task's due, or `card.due` when there is no task.
**Subtasks are tasks.** A subtask is a normal task with `epicId` set to its epic card (and `ord` for its order). It shows on the Tasks page and Calendar like any task (with an epic chip) and inside its epic on the Board, where you can tick, rename, set category and due date, track time, or delete it. Adding a subtask on the Board creates the task. Old in-card `subs` are converted by `migrateSubs()` (same ids on every device). Subtasks do not get their own board card (`adoptTasks` skips tasks whose epic card exists).
Time: an epic card shows its own time plus its subtasks' (each entry counted once, `Set` of ids). Stats sums entries, so nothing is double counted; subtask rows read "Epic › Subtask".
Ticking a task done while the timer is on it (running or paused) stops the timer and saves the time to it (`toggleDone` in TrackPage; also used for subtask ticks on the Board).
Calendar: an open epic with its own due date (`card.due`) shows on that day as a diamond in its category colour, and in the day's list as an epic row ("Epic due · 2 of 3 subtasks done") with a tick that completes the epic and its subtasks (`setEpicDone`). Finished epics are not shown. Ticking the last subtask does not complete the epic.
Stats opens on Day (today); presets 7/14/30 days or a custom from/to range. ‹ › (or ← →) step back and forward by one day or one whole period (never past today); clicking a bar in Per day opens that day.
**Calendar** is full width like the Board (timer column slides away, compact timer in the tab bar). Day cells show up to 3 task names (struck when done, red when not done), tracked time and a category bar; the right panel is the selected day: ‹ › or arrow keys step days (↑ ↓ a week, the month follows), totals by category, tasks (compact `DayTask` rows), an add box, and time entries with start–end times. Under the entries, **+ Add time you forgot to track** (`AddTime`) saves a stretch on that day: start and end (an end before the start runs past midnight), on a task (due that day or open) or a typed label with a category; warns on overlap or more than 16 h.
Corner mode shrinks the page to just the timer.
**Outings (time away from home).** The phone app (`track-android`: home geofence, plus a Google Timeline import) sends `outing` items `{start, end, source: 'geofence' | 'timeline', status: 'new'}` (id `o<start minute in base 36>`, so the same trip is never added twice). The Tasks tab shows `status: 'new'` outings in an "Outings" inbox (`OutingsInbox`): **Add** puts the stretch on a chosen open task as a time entry, **Make errand** creates a Personal task and logs the stretch on it, X dismisses. Either way the outing becomes `used` / `dismissed` and leaves the inbox. Stretches under 30 s are hidden. Location itself never reaches the server: only start and end times do. Backend kind `outing` in `TRACK_KINDS` (`terraform/website-backend/src/index.js`).
**Layout (app shell).** `/app/time` is one viewport tall (`.track-shell` in `RootLayout.tsx`: `100dvh`, safe-area padding, `html.track-route` has no page scroll and no overscroll bounce). From 1024px up, only panes scroll: the left column (`aside`, scrolls alone if taller than the window) and the tab content (Tasks / Calendar / Stats), so the timer never moves. The Board has one scroller (`.board-scroll`, a `motion.div layoutScroll`) holding all lanes; each lane's "Jot something…" is `sticky bottom-0`, so it stays at the bottom of the window however long the lane is. Lanes are deliberately not scroll containers themselves: an inner `overflow` would clip a dragged card and break the drop hit-testing (`laneAt`, `epicAt`). Below 1024px the layout is stacked and `.track-app` scrolls as one column. Native-feel CSS (thin themed scrollbars, no tap highlight, no text selection on chrome but yes on inputs and cards, `overscroll-behavior`) lives at the end of `src/styles/theme.css`. The board's horizontal scrollbar is hidden (webkit only) so no bar sits along the bottom edge.
**Look.** Same style as the hub (`components/appkit.tsx`): glass cards (hairline border, gradient, cyan `ACC.org` glow; `glass` + `Glow` in TrackPage, because the main card is a flex column that panes scroll inside, so appkit's `Glass` wrapper does not fit), small uppercase labels with pill counts (`Head`), tabular numbers, pill tabs, round tick circles, hub-style pts badges. The page uses the full window width (no centred column): on wide screens Tasks puts Completed beside To do, Stats puts Points and Time side by side, Recurring uses two columns from 1536px. On phones task-row actions wrap under the title and board lanes are 264px wide (scroll sideways). The main card has `overflow-hidden` (for the glow), so it carries `max-lg:shrink-0` or the stacked phone column would squash it.
It installs as an app named "Organizer" (Chrome/Edge: Install button in the card or the address bar icon): `public/track_manifest.json` (id still `/track` so existing installs stay the same app; `start_url` `/app/time`, scope `/app/`), service worker `sw.js` registered with scope `/app/` from `RootLayout.tsx`. `npm run build` copies `index.html` into `dist/app/`, `dist/app/time/` and `dist/app/organizer/` (and keeps `dist/track/` for the redirect); `public/404.html` covers any other deep link.
**Recurring tasks (series).** A series lives in `settings.series` (`{id, title, cat, repeat, start, paused?, epicId?}`; daily / weekdays / weekly / monthly, weekly keeps the start's weekday, monthly its day). `ensureRecurring()` runs after every sync, once the cloud copy has been read: it makes today's task for each active series due today (id `r_<day>_<series>`, so devices agree; a tombstone stops it coming back after X) and closes any open recurring task from an earlier day as **not done** (`missed: true` plus `done: true`, so it leaves every open list, the phone widget included, and is not counted in Stats or "done today"). Ticking no longer creates the next one, and X deletes only that day. Ticking a past not-done day marks it done. Old data is turned into series once (`initSeries`, flag `settings.seriesInit`). Days are only made while a tracker page is open (web or installed app); midnight triggers a sync.
**Recurring tab.** Add a series (name, rhythm, category, start), rename it, change its rhythm, category or start, pause it or delete it (past days stay). Each row has a 14-day strip (done / not done / open / no entry) with a count and streak, plus Done today / Not done buttons. Task rows that repeat have a **Not done** button; the Repeat chip on a task row or board card (`setTaskRepeat`) turns the task into a series, changes the rhythm, or stops it. Code: `src/app/pages/TrackRecurring.tsx`.
**Future repeats stay hidden.** Older clients still create the next day's task when one is ticked; a task with id `r_<day>_…` due after today is hidden from every view until its day (`currentView`, `isFutureRepeat`). It is the same id `ensureRecurring` would make, so there are no duplicates.
**Pomodoro ring.** `Ring` in TrackPage shows the focus block time left (block length from the Block setting; hidden when Block is Off). It is in the timer card and in the floating window.
**Floating timer.** The PiP button in the timer card opens a Document Picture-in-Picture mini window (activity, time, pause/play; Chrome/Edge only). Once used, it also opens by itself when you leave the tab while tracking (browser permitting: needs the `enterpictureinpicture` media action or a user gesture) and closes when you return. Right-click the button to turn it off (`track_float` in localStorage).

## Data flow

```mermaid
flowchart LR
  subgraph Browser["Browser / phone"]
    page["/app/time  TrackPage"]
    store["trackStore.ts<br/>state + pending queue"]
    ls[("localStorage<br/>track_state_v1")]
  end
  subgraph AWS["website-backend"]
    api["HTTP API + JWT"]
    fn["TrackFunction<br/>owner only"]
    ddb[("TrackerItems<br/>pk=owner · sk=kind#id")]
  end
  page --> store
  store <--> ls
  store -- "PUT / DELETE /track/{kind}/{id}" --> api
  store -- "GET /track on open, focus, every 30 s" --> api
  api --> fn --> ddb
```

## How sync works

- One cloud item per task, board card (`card#id`; lanes live in `settings#main`), time entry, the running timer (`timer#active`) and settings (`settings#main`).
- Every change is saved locally first, queued, and sent (retried until it works).
- Last write wins per item, compared by `updatedAt`. A delete leaves a tombstone so an old copy cannot bring the item back.
- The running timer is an item, so a timer started on the laptop shows on the phone after the next sync.
- Not covered: two devices both open when a focus block ends can each count it and alert.

## Files

| File | Job |
|---|---|
| `src/app/pages/TrackPage.tsx` | The page: timer card, tasks, calendar, stats, focus blocks and alerts. |
| `src/app/pages/TrackBoard.tsx` | The Board tab: lanes, cards, drag and drop. |
| `src/app/pages/TrackPoints.tsx` | Story points picker and badge. |
| `src/app/pages/TrackRecurring.tsx` | The Recurring tab: series list, 14-day strip, add / edit / pause / delete. |
| `src/app/lib/trackStore.ts` | State, localStorage copy, sync queue and merge. |
| `src/apiService.js` | `fetchTrack`, `putTrack`, `deleteTrack`. |
