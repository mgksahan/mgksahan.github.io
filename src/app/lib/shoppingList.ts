import { currentShop, currentTasks, removeShop, saveShop, saveTask, toggleTaskDone, uid, type Task } from './trackStore';
import { addItem, finishTrip, openTrip, tripTask, type ShopItem, type ShopSpec } from './shopping.mjs';
import { todayKey } from './food';

// What the shopping pages do to the store. The rules themselves are in shopping.mjs, shared with the MCP server.

/** Puts products on the list. Returns how many are new there, and an undo. */
export function addToList(specs: ShopSpec[]): { added: number; names: string[]; undo: () => void } {
  const before = new Map<string, ShopItem | undefined>();
  let added = 0;
  const names: string[] = [];
  for (const spec of specs) {
    const r = addItem(Object.values(currentShop()), spec, { id: uid(), now: Date.now() });
    if (!r) continue;
    if (!before.has(r.item.id)) before.set(r.item.id, currentShop()[r.item.id]);
    if (r.was !== 'listed') added++;
    names.push(r.item.name);
    saveShop(r.item);
  }
  return { added, names, undo: () => before.forEach((old, id) => (old ? saveShop(old) : removeShop(id))) };
}

export const tick = (item: ShopItem) => { const { got, ...rest } = item; saveShop(got ? rest : { ...rest, got: Date.now() }); };

/** Take it off the list without counting it as bought. */
export const takeOff = (item: ShopItem) => { const { got: _g, ...rest } = item; saveShop({ ...rest, need: false }); };

/** Everything in the cart is bought, and the planned trip is done. Returns an undo. */
export function finishShopping(hasOrganizer: boolean): { count: number; trip?: Task; undo: () => void } {
  const before = currentShop();
  const bought = finishTrip(Object.values(before), todayKey(), Date.now());
  bought.forEach(saveShop);
  const trip = hasOrganizer ? openTrip(Object.values(currentTasks())) : undefined;
  if (trip) toggleTaskDone(trip);
  return {
    count: bought.length, trip,
    undo: () => {
      bought.forEach(i => saveShop(before[i.id]));
      const t = trip && currentTasks()[trip.id];
      if (t?.done) toggleTaskDone(t);
    },
  };
}

/** One task for the trip: made the first time, moved after that. */
export function planTrip(due: string, store?: string) {
  const trip = openTrip(Object.values(currentTasks()));
  const fresh = tripTask(uid(), due, store);
  saveTask(trip ? { ...trip, due, title: store ? fresh.title : trip.title } : fresh as Omit<Task, 'updatedAt'>);
}
