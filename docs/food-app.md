# Food app (calorie tracker)

MyFitnessPal-style food log for Sahan (only user). Component: `FoodApp` in `src/app/pages/food/FoodApp.tsx`
(mounted by the `/app` shell). Logging is mostly done by Claude (photo or "I ate…"); the page shows, edits and sets goals.

## Pages (tabs)

| Tab | File | What |
|---|---|---|
| Today | `FoodToday.tsx` | Date stepper, kcal-left ring, protein/carbs/fat bars vs targets, entries by meal with subtotals. Tap an entry to edit all fields or delete; "+ Add" per meal. `source: "estimate"` shows an EST. badge. |
| Trends | `FoodTrends.tsx` | 7 / 30 days: kcal bars vs target (amber = over), protein line vs target, Renpho body weight (kg). One chart per measure, tap a day to read it. |
| Goal | `FoodGoal.tsx` | Goal form (`foodgoal` fields) and the computed maintenance, method, kcal + protein targets, projected date. |

## Data flow

```mermaid
flowchart LR
  ui["FoodApp"] --> store["trackStore.ts<br/>kinds food, foodgoal"]
  store <--> ls[("localStorage track_state_v1")]
  store -- "PUT/DELETE /track/{kind}/{id}, GET /track" --> api["TrackFunction → TrackerItems"]
  ui -- "fetchFitnessHistory('Body Weight')" --> fit["/fitness (Renpho, lbs)"]
  claude["Claude (MCP)"] -- "writes food items" --> api
```

- Same sync as the Time app (offline queue, last write wins by `updatedAt`, tombstones). `saveFood`, `removeFood`,
  `saveFoodGoal`, `useFood()` in `trackStore.ts`.
- `food` item: id = `uid()`, `{date, time?, meal, name, qty?, kcal, protein, carbs, fat, fibre?, source, note?, photoUrl?}`.
- `foodgoal` item: id `current`, `{targetWeight, ratePerWeek (kg/wk, negative = lose), startDate, startWeight?, heightCm?, age?, sex?, activity?, proteinPerKg?, kcalOverride?}`.
- Weigh-ins: Renpho rows `{workout_date, one_rep_max_lbs}` → kg, cached in localStorage `food_weights_v1` for offline use.
- The backend must know both kinds before this ships (an unknown kind stalls the sync queue).

## Targets math (`src/app/lib/food.ts`, pure; keep in step with the backend)

- **Maintenance**, first that applies:
  1. **Adaptive**: the 28 days before today have ≥ 10 days with food logged and ≥ 2 weigh-ins →
     avg kcal on logged days − (least-squares weight slope kg/day × 7700). Today is excluded (not finished).
  2. **Mifflin-St Jeor** × activity (default 1.45) when height, age and sex are set.
  3. Latest weight × 33.
  Weight = latest Renpho weigh-in, else `startWeight`.
- **kcal target** = `kcalOverride` ?? round(maintenance + ratePerWeek × 7700 / 7).
- **Protein** = proteinPerKg (default 1.8) × weight. Fat = 25% of kcal; carbs = the rest (page-only split).
- **Projected date** = today + (target − weight) / ratePerWeek weeks; none when the rate points the wrong way.
