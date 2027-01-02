// Shopping list rules: reading what was typed, which aisle it belongs to, adding without doubles, and what is due again.
// Pure (no storage, no clock). THE SAME FILE lives in two repos, keep them byte-identical:
//   my-aws-environment/terraform/mcp/src/shopping.mjs   (MCP server)
//   mgksahan.github.io/src/app/lib/shopping.mjs         (website)
//
// One item per product, kept after it is bought. `need` puts it on the list, `got` means it is in the cart. Finishing a trip
// takes what is in the cart off the list and adds the day to `bought`, so the next list can suggest it again.

/**
 * @typedef {{ id: string, name: string, aisle: string, qty?: string, store?: string, note?: string, from?: string, need: boolean, addedAt: number, got?: number, bought?: string[], updatedAt: number }} ShopItem
 * @typedef {{ name: string, qty?: string, store?: string, aisle?: string, note?: string, from?: string }} ShopSpec
 */

/** In the order most stores are walked. */
export const AISLES = [
  { id: "produce", name: "Produce" },
  { id: "bakery", name: "Bakery" },
  { id: "meat", name: "Meat & fish" },
  { id: "dairy", name: "Dairy & eggs" },
  { id: "pantry", name: "Pantry" },
  { id: "frozen", name: "Frozen" },
  { id: "snacks", name: "Snacks & drinks" },
  { id: "household", name: "Household" },
  { id: "health", name: "Health & beauty" },
  { id: "other", name: "Other" },
];

const WORDS = {
  produce: "apple apricot arugula asparagus avocado banana basil beet berry blackberry blueberry broccoli cabbage carrot cauliflower celery cherry chive cilantro coriander corn cucumber dill eggplant fruit garlic ginger grape grapefruit herb kale kiwi leek lemon lettuce lime mango melon mint mushroom nectarine onion orange papaya parsley peach pear pepper pineapple plantain plum potato pumpkin radish raspberry salad scallion shallot spinach sprout squash strawberry thyme tomato vegetable veggie watermelon yam zucchini",
  bakery: "bagel baguette bread bun cake croissant donut muffin naan pastry pie pita roll sourdough tortilla wrap",
  meat: "bacon beef brisket chicken cod drumstick duck fish ham lamb meat meatball pepperoni pork prawn salami salmon sausage shrimp steak thigh tilapia tuna turkey",
  dairy: "butter cheddar cheese cream egg feta kefir margarine milk mozzarella paneer parmesan skyr yoghurt yogurt",
  pantry: "almond bean breadcrumb broth cashew cereal chickpea chili cinnamon cornstarch cumin curry dressing flour granola honey hummus jam ketchup lentil macaroni marinade mayo mayonnaise mustard noodle nut nutella oat oatmeal oil paprika pasta paste peanut penne powder quinoa rice salsa salt sauce seasoning seed soup spaghetti spice spread sriracha stock sugar syrup turmeric vanilla vinegar walnut yeast",
  frozen: "frozen fry popsicle",
  snacks: "bar beer biscuit brownie candy chip chocolate coffee coke cola cookie cracker drink gatorade gum juice pop popcorn pretzel snack soda tea water wine",
  household: "bag battery bleach bulb candle cleaner detergent dishwasher foil kleenex napkin parchment plastic pod softener sponge tissue ziploc",
  health: "advil conditioner creatine deodorant electrolyte floss lotion medicine moisturizer mouthwash multivitamin razor shampoo soap sunscreen toothbrush toothpaste tylenol vitamin whey",
};
// Names of two or more words that mean something else than their words do. They win over single words.
const PHRASES = {
  "bean sprout": "produce", "bok choy": "produce", "green bean": "produce", "green onion": "produce", "sweet potato": "produce", "bell pepper": "produce",
  "hot dog bun": "bakery", "hot dog": "meat", "ground beef": "meat", "fish stick": "frozen",
  "cream cheese": "dairy", "sour cream": "dairy", "egg white": "dairy", "almond milk": "dairy", "oat milk": "dairy", "soy milk": "dairy",
  "coconut milk": "pantry", "peanut butter": "pantry", "almond butter": "pantry", "black pepper": "pantry", "tomato paste": "pantry", "canned tuna": "pantry", "black bean": "pantry", "kidney bean": "pantry", "tomato sauce": "pantry", "baking soda": "pantry", "garlic powder": "pantry",
  "ice cream": "frozen", "french fry": "frozen", "frozen": "frozen",
  "potato chip": "snacks", "tortilla chip": "snacks", "protein bar": "snacks", "granola bar": "snacks", "rice cake": "snacks",
  "dish soap": "household", "garbage bag": "household", "trash bag": "household", "paper towel": "household", "toilet paper": "household", "plastic wrap": "household", "laundry pod": "household", "aluminum foil": "household",
  "band aid": "health", "hand cream": "health", "hand soap": "health", "body wash": "health", "body soap": "health", "face wash": "health", "fish oil": "health", "protein powder": "health", "cough drop": "health",
};
const singular = (w) => (/^(cook|brown|smooth|p|vegg)ies$/.test(w) ? w.slice(0, -1) : w.length > 4 && w.endsWith("ies") ? w.slice(0, -3) + "y" : /(toes|shes|ches|sses|xes|goes)$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !/(ss|us)$/.test(w) ? w.slice(0, -1) : w);
const words = (name) => String(name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").replace(/\([^)]*\)/g, " ").split(/[^a-z0-9%]+/).filter(Boolean).map(singular);
const AISLE_OF = new Map(Object.entries(WORDS).flatMap(([aisle, list]) => list.split(" ").map((w) => [singular(w), aisle])));

/** Which aisle a product is most likely in. The last known word decides ("tomato sauce" is a sauce). @param {string} name */
export function guessAisle(name) {
  const list = words(name), text = ` ${list.join(" ")} `;
  let best = null;
  for (const [phrase, aisle] of Object.entries(PHRASES)) {
    const at = text.lastIndexOf(` ${phrase} `);
    if (at >= 0 && (!best || phrase.length > best.phrase.length)) best = { phrase, aisle };
  }
  if (best) return best.aisle;
  for (const w of [...list].reverse()) if (AISLE_OF.has(w)) return AISLE_OF.get(w);
  return "other";
}

/** Two names with the same key are the same product: "Eggs" and "egg". @param {string} name */
export const itemKey = (name) => words(name).join(" ") || String(name).trim().toLowerCase();

const clean = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const UNIT = "(?:kg|g|lbs?|oz|ml|l|litres?|liters?|cups?|tbsp|tsp|packs?|packets?|pkgs?|cans?|bottles?|bags?|boxes|box|bunch(?:es)?|dozen|loaf|loaves|cartons?|jars?|rolls?|heads?|cloves?|blocks?|slices?|pieces?)";
const AMOUNT = "\\d+(?:[.,/]\\d+)?";

/** "2 avocados", "milk 2L", "3x yogurt", "500 g ground beef" -> name and amount. @param {string} text @returns {ShopSpec} */
export function parseLine(text) {
  const line = clean(String(text).replace(/^\s*(?:[-*•]\s*)?(?:\[[ x]?\]\s*)?(?:\d+[.)]\s+)?/i, ""), 160);
  const first = new RegExp(`^(${AMOUNT}\\s*${UNIT})\\.?\\s+(?:of\\s+)?(.+)$`, "i").exec(line) || new RegExp(`^(${AMOUNT})\\s*x?\\s+(.+)$`, "i").exec(line);
  const last = new RegExp(`^(.+?)\\s+(${AMOUNT}\\s*${UNIT}|x\\s*${AMOUNT}|${AMOUNT}\\s*x|${AMOUNT})$`, "i").exec(line);
  const [name, qty] = first ? [first[2], first[1]] : last ? [last[1], last[2].replace(/^x\s*|\s*x$/i, "")] : [line, ""];
  return { name: clean(name, 80), ...(qty ? { qty: clean(qty, 40) } : {}) };
}

/** Anything typed or pasted: one product per line or between commas. @param {string} text */
export const parseList = (text) => String(text).split(/[\n;]|,(?!\d)/).map(parseLine).filter((s) => s.name);

/** @param {ShopItem[]} items @param {string} name */
export const findItem = (items, name) => items.find((i) => itemKey(i.name) === itemKey(name));

/**
 * Put a product on the list. One that is known comes back with its store and aisle; one already on the list is not added twice.
 * @param {ShopItem[]} items @param {ShopSpec} spec @param {{ id: string, now: number }} at
 * @returns {{ item: ShopItem, was: 'new' | 'back' | 'listed' } | null} null when there is no name
 */
export function addItem(items, spec, { id, now }) {
  const name = clean(spec.name, 80);
  if (!name) return null;
  const qty = clean(spec.qty, 40), store = clean(spec.store, 40), note = clean(spec.note, 200), from = clean(spec.from, 80);
  const aisle = AISLES.some((a) => a.id === spec.aisle) ? spec.aisle : "";
  const old = findItem(items, name);
  if (!old) return { was: "new", item: tidy({ id, name: name === name.toLowerCase() ? name[0].toUpperCase() + name.slice(1) : name, aisle: aisle || guessAisle(name), qty, store, note, from, need: true, addedAt: now, updatedAt: now }) };
  const base = { ...old, aisle: aisle || old.aisle, store: store || old.store, note: note || old.note, updatedAt: now };
  // Off the list, or already in the cart and wanted again: a fresh start. The old amount was for the last trip.
  if (!old.need) return { was: "back", item: tidy({ ...base, qty, from, need: true, got: undefined, addedAt: now }) };
  // Two recipes that both need it: keep both amounts
  const both = from && from !== old.from && qty && old.qty ? clean(`${old.qty} + ${qty}`, 40) : qty || old.qty;
  const sources = from && old.from && !old.from.split(", ").includes(from) ? clean(`${old.from}, ${from}`, 80) : old.from || from;
  return { was: "listed", item: tidy({ ...base, qty: both, from: sources, got: undefined }) };
}

/** Drops the optional fields that are empty. @param {ShopItem} item */
export function tidy(item) {
  const out = { ...item };
  for (const k of ["qty", "store", "note", "from", "got", "bought"]) if (!out[k] || (Array.isArray(out[k]) && !out[k].length)) delete out[k];
  return out;
}

const KEEP_DAYS = 12;
/** What changes when the cart is paid for: bought today, off the list. What was not found stays on it. @param {ShopItem[]} items @param {string} day @param {number} now @returns {ShopItem[]} */
export const finishTrip = (items, day, now) =>
  items.filter((i) => i.need && i.got).map((i) => tidy({ ...i, need: false, got: undefined, from: undefined, qty: undefined, bought: [...new Set([...(i.bought || []), day])].sort().slice(-KEEP_DAYS), updatedAt: now }));

const dayNumber = (day) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86400000);

/**
 * Products not on the list, the ones to suggest first at the top. `due`: bought at least twice, and about as long ago as usual.
 * @param {ShopItem[]} items @param {string} today @returns {{ item: ShopItem, due: boolean, every: number | null, ago: number | null }[]}
 */
export function suggestions(items, today) {
  return items.filter((i) => !i.need).map((item) => {
    const days = (item.bought || []).map(dayNumber);
    const gaps = days.slice(1).map((d, n) => d - days[n]).sort((a, b) => a - b);
    const every = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
    const ago = days.length ? dayNumber(today) - days[days.length - 1] : null;
    return { item, every, ago, due: every !== null && ago !== null && ago >= every * 0.8 };
  }).sort((a, b) => Number(b.due) - Number(a.due) || (b.item.bought?.length || 0) - (a.item.bought?.length || 0) || (a.ago ?? 999) - (b.ago ?? 999) || a.item.name.localeCompare(b.item.name));
}

/** A planned trip is one normal Organizer task whose id starts like this. */
export const TRIP_ID = "shop_";
/** The open trip, the soonest if there are several. @template {{ id: string, done: boolean, due?: string }} T @param {T[]} tasks @returns {T | undefined} */
export const openTrip = (tasks) => tasks.filter((t) => t.id.startsWith(TRIP_ID) && !t.done).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"))[0];
/** @param {string} id @param {string} due @param {string} [store] */
export const tripTask = (id, due, store) => ({ id: TRIP_ID + id, title: store ? `Shopping: ${clean(store, 40)}` : "Shopping", cat: "life", pts: 2, ptsBy: "claude", ptsNote: "Grocery run: drive, shop, put away", due, done: false });
