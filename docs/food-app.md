# Food app (calorie tracker)

MyFitnessPal-style food log. Each person with the Food section on (`/app/people`, see "People and sections") has their own. Component: `FoodApp` in `src/app/pages/food/FoodApp.tsx`
(mounted by the `/app` shell). Logging is mostly done by Claude (photo or "I ate…"); the page shows, edits and sets goals.

## Pages (tabs)

| Tab | File | What |
|---|---|---|
| Today | `FoodToday.tsx` | Date stepper, kcal-left ring, protein/carbs/fat bars vs targets, "Base − Food + Exercise = Remaining" row (Exercise + ⓘ popover only when that day has a `burn` item; active kcal, steps, synced time below), entries by meal with subtotals. Tap an entry to edit all fields in a dialog (changing the Amount scales kcal/macros/fibre, and a recipe entry's portion, by the ratio of its leading number to the saved one: "1 piece" → "3 pieces" is ×3, `qtyNumber`/`scaleEntry` in `food.ts`; typing a macro by hand makes that the new reference; a "Scaled ×N … Reset" line shows meanwhile) (`Modal.tsx`: centered on desktop, bottom sheet on phone; Save / Delete / Cancel, Esc or backdrop closes; never size it in vh/dvh, which are 0 in the Android app's web view; a recipe entry also shows its recipe version, portion and "Open recipe →"); "+ Add", "From recipe" or "Copy" per meal. `source: "estimate"` shows an EST. badge; entries with `recipeId` show a RECIPE tag that opens that recipe version. **Copy** (each meal): pick any food ever logged, today included (newest first, one row per name + amount + kcal; the search matches every word against name and amount) or "All of yesterday's <meal>"; it is added to that meal on the viewed day as a new entry (`copyEntry`: same macros, amount and recipe link; time = now when copying into today). |
| Friend's day: quick add | `FoodQuick.tsx` | One box above the meals on a friend's day, when they let you add. Your own Today doesn't have it (Sahan's choice, 2026-12-28): use Add, From recipe or Copy on a meal. Empty: the foods usually logged at the chosen meal (`usualFoods`: last 60 days, recent times and this meal count more) and "Same as yesterday's <meal>", one tap each. Typing searches everything ever logged (today included) and recipes; "Latte 180" logs a new food with 180 kcal (`parseQuick`); "Add … with details" opens the full form. The meal is preset by time of day. Every add shows a toast with Undo. Inputs are 16px on phones, because iPhones zoom the page into smaller ones. |
| Recipes | `FoodRecipes.tsx` | Search + list of the latest non-archived version per recipe (date, kcal & protein per serving, else per batch). Detail: batch / per serving / per 100 g totals, ingredients table, version history (tap to view an older one), Log a portion, Edit (new version), Fix typo in this version (in place), Archive / Restore. Editor: name, servings, cooked weight, note, ingredient rows, live totals. `LogPortion` and `RecipePicker` are reused by Today's "From recipe". |
| Trends | `FoodTrends.tsx` | 7 / 30 days: kcal eaten vs estimated burned per day (`BalanceChart`: burned = maintenance + exercise credit for that day; eaten bar green = deficit, rose = surplus; net kcal per day and over the range), protein line vs target, Renpho body weight (kg). One chart per measure, tap a day to read it. |
| Goal | `FoodGoal.tsx` | Goal form (`foodgoal` fields) and the computed maintenance, method, kcal + protein targets, projected date. Notes that the base excludes exercise when burn data exists. |

A recipe has "Add to shopping list" (`RecipeToList` in `components/shopkit.tsx`), and the header has a basket that opens the list; in the Android app that is the way to it. See `docs/shopping-app.md`.

## People and sections

- Sections (`food`, `organizer`, `gym`, `shopping`) are switched on per person by the owner on `/app/people` (`PeoplePage.tsx`). `AuthContext` loads
  them from `GET /me`; `Gate.tsx` hides pages that are off. That is display only: the API checks every request.
- With one section, `/app` goes straight to it and the "‹ Apps" link is hidden.
- `claimDevice` (`lib/deviceData.ts`) clears this browser's saved data when a different account signs in.
- Installs on its own as "Food": `public/food_manifest.json` (start `/app/food`), icons `food_icon_*.png`. On iPhone: Safari, Share, Add to Home Screen.

## Tap-to-save links (ChatGPT)

ChatGPT can't write to the tracker, so its reply ends with a link that carries the foods. `FoodFromLink.tsx` shows them to check and
edit, and saves only when Save is tapped. Parser and link format: `lib/foodLink.ts`; the text to paste into ChatGPT once is
`chatInstructions` there, with a Copy button on the Goal tab. Change the format and that text together: people keep the old text, so old links must keep working.

`/app/food#log=breakfast&f=Scrambled_eggs~2_large~180~12~2~14&f=…&day=yesterday` (name, amount, kcal, protein, carbs, fat)

- Everything is after the `#`, so it never reaches a server. `Gate` and `LoginPage` carry the `#` part through sign-in.
- Values are untrusted: text is cleaned and cut, numbers are range-checked, at most 20 foods, unreadable foods are counted and reported.
- ChatGPT opens links in its own browser, which has its own sign-in. The page says when the food has reached the account, so closing it early isn't a silent loss.
- The same foods already in that meal bring a warning, so tapping a link twice doesn't count them twice unnoticed.

## Activity from an iPhone

`/app/activity` (`ActivityPage.tsx`, linked from the Goal tab) sets up a Shortcut that sends active calories from Apple Health.

- A Shortcut can't sign in, so each person makes an address there with a key in it. The key only works for `POST /activity`; Disconnect
  cancels it, a new one replaces it. The address stays in localStorage (`activity_address_v1`) until the first sync.
- A web page can't build a Shortcut or an automation. It can open the editor and run the Shortcut by name (`shortcuts://` links).
- Shortcuts doesn't show what the API answers, so the API remembers what was wrong with the last try and the page shows it. During setup the page checks every 4 s.
- It runs when an app is opened, not at a set time: Health data can't be read while the phone is locked.
- It sends one line per Health sample in `dates` (ISO 8601 with offset) and `kcal`. The API keeps today and yesterday and adds up samples of the same day.
- Weight is optional (step 5): the same request also carries `weightdates` and `weight` (kg), one line per weigh-in of the last 30 days. The API saves the last one
  of each day as a `Body Weight` row, like the Renpho sync, so targets and charts use it with no change here. Calories and weight are checked separately:
  a mistake in one doesn't stop the other. The page shows the newest weigh-in in kg and lb, to catch a wrong unit.
- Once someone has built the Shortcut on an iPhone, put its iCloud link in `SHORTCUT_LINK` and the page shows a button instead of the build steps.
- `POST /activity` must be deployed (my-aws-environment) before this page is useful.

## Friends

`/app/friends` (`FriendsPage.tsx`, `lib/friends.ts`): ask by email, accept, and choose what each friend may do with your food log
(nothing, see it, add and edit). Sharing goes one way at a time. The API checks it on every request; see `Friends` in my-aws-environment.

- When someone shares with you, Today shows "Me" and their name. `FriendDay.tsx` reads their entries from `GET /track?person=` every
  30 s and never stores them on the device. No goal, weight or exercise comes back, so it shows what was eaten, not what is left.
- The Copy search also finds foods from friends who share with you, after your own, with a "<name>'s diary" tag.
  A food you have logged yourself (same name) shows only as yours. Adding one makes a plain entry of your own, without their note or
  recipe link. `useFriendFoods` in `lib/friends.ts` reads them; they are never stored on the device, and go when the sharing stops.
- The forms save through `useFoodLog()` (`foodLog.ts`), so the same quick add and entry form work on either log. Never call `saveFood` in them.
- `by` and `editedBy` on an entry are the friend's name, set by the server, and show under the entry.

## Layout

- Look: the /app hub's (`components/appkit.tsx`): near-black page, glass cards (`Card.tsx`, the hub's `Glass` with an
  unclipped glow so popovers show), amber `ACC.food` accent, macro colours `ACC.protein/carbs/fat`, rose `ACC.late` for
  over target, uppercase labels, tabular numbers. Tokens in `ui.ts`. Never use `<section>` for cards (global CSS pads it).
- Phone (< 1024px): header ("‹ Apps", title, sync), segmented tab row, one column per tab.
- Desktop (Tailwind `lg`, ≥ 1024px, container up to 1760px, same frame as the hub): one header row with "‹ Apps", segmented tabs and (Today) the date stepper.
  Today = a hero row (Fuel ring, Macros meters, Budget "Base − Food + Exercise"), then meals with Protein/Carbs/Fat/kcal columns
  on the left and sticky 7-day eaten-vs-burned and weight charts on the right;
  Recipes = list | detail/editor split pane (`useIsDesktop()` in `ui.ts`); Trends = wide kcal chart, protein + weight side by side;
  Goal = form | targets + "How it's worked out". Mostly `lg:` classes, so the phone markup is unchanged.
- The "‹ Apps" link has class `shell-hide` (the native app shell hides it and shows its own back button).

## Data flow

```mermaid
flowchart LR
  ui["FoodApp"] --> store["trackStore.ts<br/>kinds food, recipe, foodgoal, burn"]
  store <--> ls[("localStorage track_state_v1")]
  store -- "PUT/DELETE /track/{kind}/{id}, GET /track" --> api["TrackFunction → TrackerItems"]
  ui -- "fetchFitnessHistory('Body Weight')" --> fit["/fitness (Renpho, lbs)"]
  ui -- "fetchFitnessHistory('__WEIGH_TAGS__')" --> fit
  body["/fitness Body page"] -- "POST /fitness __WEIGH_TAGS__ row (offline queue)" --> fit
  claude["Claude (MCP)"] -- "writes food + recipe items" --> api
  phone["Android app<br/>(Health Connect / Fitbit)"] -- "PUT /track/burn/{date}" --> api
  iphone["iPhone Shortcut<br/>(Apple Health)"] -- "POST /activity with the person's key" --> api
```

- Opening the app syncs at once, and it syncs again on window focus and when the tab becomes visible (Claude logs food from elsewhere); the header pill shows "Syncing" / "Saving" meanwhile.
- Same sync as the Organizer (time tracker) (offline queue, last write wins by `updatedAt`, tombstones). `saveFood`, `removeFood`,
  `saveFoodGoal`, `useFood()` in `trackStore.ts`.
- `food` item: id = `uid()`, `{date, time?, meal, name, qty?, kcal, protein, carbs, fat, fibre?, source, note?, photoUrl?}`.
- `recipe` item (one per version): `{id, name, date (version date), ingredients: [{name, qty?, kcal, protein, carbs, fat, fibre?, source}],
  servings?, cookedWeightG?, note?, familyId (= first version's id), prevId?, superseded?, archived?}`. Totals are never stored
  (sum the ingredients: `recipeTotals` in `food.ts`). Editing saves a new version (`saveRecipeVersion`: new id, same family,
  prevId = old id, dated today; the old version and any other open head get `superseded: true`); "fix in place" uses `saveRecipe`.
  `archiveRecipe(familyId)` archives every version. Claude (MCP) writes versions too, so the list picks the head per family
  with `latestRecipes` (not superseded and not anyone's prevId, else newest) and history order follows the prevId chain.
  `useRecipes()` exposes all versions by id.
- A food entry from a recipe is a normal `food` item plus `recipeId` (the version used) and `portion`: `{servings}` | `{grams}` |
  `{fraction}`. Numbers are a snapshot: recipe totals × fraction (servings/servings, grams/cookedWeightG, fraction); name = recipe
  name, qty = "1/4 of batch" / "350 g" / "1.5 servings" (`portionEntry`). Editing the recipe later never changes logged entries.
- `foodgoal` item: id `current`, `{targetWeight, ratePerWeek (kg/wk, negative = lose), startDate, startWeight?, heightCm?, age?, sex?, activity?, proteinPerKg?, kcalOverride?}`.
- `burn` item (read-only on the web, written by the Android app or an iPhone Shortcut): id = date, `{date, activeKcal?, totalKcal?, steps?, source: "health-connect" or "apple-health", syncedAt, updatedAt}`. Exposed as `useFood().burn` (by date).
- Weigh-ins: Renpho rows `{workout_date, one_rep_max_lbs}` → kg, cached in localStorage `food_weights_v1` for offline use.
- **Weigh-in tags** (`lib/weighTags.ts`, set on the Body page `/fitness`): per date, "Pooped" and "Drink" (pre-workout /
  morning drink, default 0.45 kg, adjustable with −/+ on that page, stored per device in `weigh_drink_kg`). Stored as a
  pseudo-exercise row `__WEIGH_TAGS__` per date in the fitness table (`raw_logs` = `poop,drink` | `poop` | `drink` | `none`,
  `one_rep_max_kg` = drink kg subtracted that day), written through the gym's offline queue (`offlineLog.queueLog`). Not a
  field on the Body Weight row because the Renpho sync rewrites every Body Weight row daily with a full PutItem.
  Cached in localStorage `weigh_tags_v1` (unsynced local edits win over the cloud until it matches: `weigh_tags_dirty`).
  `weighInsFromFitness` returns `kg` = scale − drink for tagged days (plus `raw` and `tag`), so Food targets, Food charts and
  the hub weight hero all use the adjusted weight. It applies the cached tags and refreshes them in the background, so tags
  set on another device show up on the next open. Poop is never adjusted numerically; the Body page can filter the chart and
  28-day trend to post-poop or pre-poop weigh-ins. The MCP `food_summary` still uses raw Renpho weights (follow-up).
- The backend must know every kind (including `recipe`) before the frontend ships (an unknown kind stalls the sync queue).

## Targets math (`src/app/lib/food.ts`, pure; keep in step with the backend)

- **Maintenance**, first that applies:
  1. **Adaptive**: the 28 days before today have ≥ 10 days with food logged and ≥ 2 weigh-ins →
     avg kcal on logged days − (least-squares weight slope kg/day × 7700). Today is excluded (not finished).
  2. **Mifflin-St Jeor** × activity (default 1.45) when height, age and sex are set.
  3. Latest weight × 33.
  Weight = latest Renpho weigh-in, else `startWeight`.
- **kcal target** = `kcalOverride` ?? round(maintenance + ratePerWeek × 7700 / 7) = the **base**; the day's target = base + exercise.
- **Exercise** (`burn` kind): `EXERCISE_FACTOR` = 0.6 (trackers overestimate burn by 20–50%).
  active(day) = activeKcal ?? max(0, totalKcal − BMR × share of the day gone (today: now/24h, past: 1)) ?? 0;
  BMR = Mifflin-St Jeor when height/age/sex are set, else weight × 22. Exercise added = round(0.6 × active).
  When any burn item exists in the last 28 days the base **excludes exercise** so it is not counted twice:
  adaptive also subtracts avg(0.6 × active) over the logged days; Mifflin uses × 1.2 (activity ignored); fallback weight × 27.
  With no burn data the rules above apply unchanged. `kcalOverride` replaces only the base.
- **Protein** = proteinPerKg (default 1.8) × weight. Fat = 25% of kcal; carbs = the rest (page-only split).
- **Projected date** = today + (target − weight) / ratePerWeek weeks; none when the rate points the wrong way.
