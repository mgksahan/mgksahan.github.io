import type { Meal } from './trackStore';

// Tap-to-save links: an assistant that can't write to the tracker (ChatGPT) ends its reply with a link to the food page
// that carries the foods. The page shows them to check and edit, and saves nothing until Save is tapped.
//   /app/food#log=breakfast&f=Scrambled_eggs~2_large~180~12~2~14&f=Toast~1_slice~90~4~17~1
//   f = name ~ amount ~ kcal ~ protein ~ carbs ~ fat. Optional: day=yesterday.
// It all sits after the #, so it is never sent to a server. Anyone can make such a link: treat every value as untrusted.

export interface LinkFood { name: string; qty: string; kcal: number; protein: number; carbs: number; fat: number }
export interface FoodLink { meal: Meal | null; yesterday: boolean; foods: LinkFood[]; bad: number }

const MAX_FOODS = 20, MAX_KCAL = 5000, MAX_GRAMS = 1000;
const MEAL_WORDS: Record<string, Meal> = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', supper: 'dinner', snack: 'snack', snacks: 'snack' };

const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
// Control and direction-changing characters could make a name read as something else
const text = (s: string, max: number) => s.replace(/[_+]/g, ' ').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
// "180", "180kcal" and "12.5g" are fine; anything else is not a number
const amount = (s: string | undefined, max: number) => {
  const m = (s ?? '').replace(/_/g, ' ').trim().match(/^(\d{1,5}(?:\.\d+)?)\s*(?:k?cals?|g|grams?)?$/i);
  const n = m ? Number(m[1]) : NaN;
  return n <= max ? n : NaN;
};

/** Reads the part after the #. Null when it isn't a food link at all. */
export function parseFoodLink(hash: string): FoodLink | null {
  // Some apps add their own tracking to the end of a link
  const raw = hash.replace(/^#/, '').replace(/[?&]utm_[^&]*/g, '');
  const parts = raw.split('&').map(p => { const i = p.indexOf('='); return i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i + 1)]; });
  const meal = parts.find(([k]) => k === 'log');
  if (!meal) return null;
  const foods: LinkFood[] = [];
  let bad = 0;
  for (const [k, v] of parts) {
    if (k !== 'f') continue;
    const [name, qty, kcal, protein, carbs, fat, ...extra] = decode(v).split('~');
    const f = { name: text(name, 100), qty: text(qty ?? '', 60), kcal: amount(kcal, MAX_KCAL), protein: amount(protein, MAX_GRAMS), carbs: amount(carbs, MAX_GRAMS), fat: amount(fat, MAX_GRAMS) };
    if (extra.length || !f.name || [f.kcal, f.protein, f.carbs, f.fat].some(Number.isNaN) || foods.length >= MAX_FOODS) bad++;
    else foods.push(f);
  }
  return { meal: MEAL_WORDS[decode(meal[1]).toLowerCase()] ?? null, yesterday: parts.some(([k, v]) => k === 'day' && v.toLowerCase() === 'yesterday'), foods, bad };
}

/** What to paste into ChatGPT once (its custom instructions or a project's instructions, which allow 1,500 characters). */
export const chatInstructions = (origin: string) => `When I tell you what I ate or drank, or send a photo of food, estimate the calories and macros. Reply with a short list of the foods and the total calories. Only ask a question if you can't make a reasonable guess.

Always end that reply with one Markdown link called "Save to my food log", built like this:
${origin}/app/food#log=MEAL&f=NAME~AMOUNT~KCAL~PROTEIN~CARBS~FAT

Rules for the link:
- MEAL is breakfast, lunch, dinner or snack. If I don't say, choose by the time of day.
- Add one &f=... part for each food. Each has exactly 6 values separated by ~
- KCAL, PROTEIN, CARBS and FAT are plain numbers for the amount I ate, macros in grams. Use 0 if there is none. No units.
- In NAME and AMOUNT use only letters, numbers, hyphens and full stops, with _ instead of spaces.
- If I ate it yesterday, add &day=yesterday at the end.
- Never shorten the link or change its start. If I correct something, send a new full link with everything in it that I haven't saved yet.

Example:
[Save to my food log](${origin}/app/food#log=breakfast&f=Scrambled_eggs~2_large~180~12~2~14&f=Buttered_toast~1_slice~120~3~15~5)`;
