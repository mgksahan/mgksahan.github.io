# Themes at sahangamage.click/app/theme

Each person picks their own colours for the apps (`/app`, `/gym`, `/fitness`). The public site keeps its own look. The
Android app follows the same theme: its Food tab is `/app/food`, and its own screens use a port of `lib/theme.ts`. The palette button in each app's header opens it.

- A theme is five `#rrggbb` colours: `bg`, `food`, `organizer`, `gym`, `body`. `null` is the original look.
- `lib/theme.ts` (pure): the ready-made themes, and `themeVars()`, which turns the five colours into CSS variables. It moves a
  colour lighter or darker until text in it has a contrast of at least 4.5 on that background, so no choice is unreadable.
- `lib/themeStore.ts`: applies it (`<style id="my-theme">` plus `themed` / `light-theme` on `<html>`), keeps a copy on the device
  (`app_theme_v1`, so it shows before the first paint and offline) and saves to the account with `PUT /me/theme`. `GET /me` returns
  it. A change that couldn't be saved is sent again on the next load. Signing out removes the copy.

The Android app has its own copy of the colour rules in `data/ThemeColors.kt` (track-android). When `lib/theme.ts` changes, change it too:
its test compares with fixtures made by `tools/theme-fixtures.mjs` there.

## Writing screens that follow the theme

- `white` and `zinc-*` mean "text and lines", so they are dark on a light theme. Never use them for something that must stay white.
- Section colours: `cyan` = organizer, `amber` = food, `emerald` = gym, `violet` = body, or `ACC` from `appkit.tsx` in inline styles.
  `ACC` values are CSS variables: use `fade(ACC.food, 12)` for a see-through one, not `${ACC.food}1f`.
- Colours with a meaning don't follow the section: `mint-*` / `ACC.good` (done, good), `gold-*` (warning), `rose` / `ACC.late`.
- Text on a filled button: `text-[var(--on-accent,#000)]`. Menus and sheets: `bg-[var(--raise,#17181b)]`. The value after the
  comma is the original look, used when there is no theme.
