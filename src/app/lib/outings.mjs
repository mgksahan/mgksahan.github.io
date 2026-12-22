// Outing rules: how a stretch away from home becomes time on a task, and how that is undone.
// Pure (no storage, no clock). THE SAME FILE lives in two repos, keep them byte-identical:
//   my-aws-environment/terraform/mcp/src/outings.mjs   (MCP server)
//   mgksahan.github.io/src/app/lib/outings.mjs         (website)
//
// Linking writes one time entry on the task and marks the outing "used" with that entry's id. The entry is the only
// record of which task it is, so moving or deleting the entry on the site can never disagree with the outing.

/**
 * @typedef {{ id: string, start: number, end: number, source: string, status: 'new' | 'used' | 'dismissed', entryId?: string, updatedAt: number }} Outing
 * @typedef {{ id: string, start: number, end: number, cat: 'work' | 'learn' | 'life', taskId?: string | null, note: string, updatedAt: number }} Entry
 */

/** One fixed entry id per outing: linking twice, even from two devices, overwrites instead of adding. @param {string} outingId */
export const outingEntryId = (outingId) => "eo_" + outingId;

/** No end yet. The phone only sends finished outings today, so this is a safeguard. @param {{ end?: number | null }} o */
export const isOutingInProgress = (o) => !o.end;

/**
 * The time entry this outing was turned into, or null.
 * Outings linked before entryId existed, or by the Android app, are matched by identical start and end.
 * @param {Outing} o @param {Entry[]} entries @returns {Entry | null}
 */
export function findOutingEntry(o, entries) {
  return (
    (o.entryId && entries.find((e) => e.id === o.entryId)) ||
    entries.find((e) => e.id === outingEntryId(o.id)) ||
    (o.status === "used" && !o.entryId && entries.find((e) => e.start === o.start && e.end === o.end)) ||
    null
  );
}

/** Marked used, but by an old link whose entry was since edited or deleted: linking again could count it twice. @param {Outing} o @param {Entry[]} entries */
export const isOutingLinkUnknown = (o, entries) => o.status === "used" && !o.entryId && !findOutingEntry(o, entries);

/**
 * What to save to put an outing on a task. An existing entry is moved (keeping any edited times), never duplicated.
 * @param {Outing} o @param {{ id: string, cat: Entry['cat'] }} task @param {Entry[]} entries
 * @returns {{ entry: Omit<Entry, 'updatedAt'>, outing: Outing }}
 */
export function linkOutingChanges(o, task, entries) {
  const old = findOutingEntry(o, entries);
  const base = old || { id: outingEntryId(o.id), start: o.start, end: o.end };
  const entry = { ...base, cat: task.cat, taskId: task.id, note: "" };
  return { entry, outing: { ...o, status: "used", entryId: entry.id } };
}

/** The outing as it was before it was linked: back in the inbox. The caller deletes its entry. @param {Outing} o @returns {Outing} */
export function unlinkedOuting(o) {
  const { entryId: _gone, ...rest } = o;
  return { ...rest, status: "new" };
}

/**
 * Time already on the task that falls inside [entry.start, entry.end]: saved entries, plus the timer if it is on that task.
 * The timer's stretch is placed where stopping it would save it (a paused one ends when it was paused).
 * @param {{ id: string, start: number, end: number, taskId?: string | null }} entry @param {Entry[]} entries
 * @param {any} timerDoc @param {number} now
 * @returns {{ ms: number, parts: { start: number, end: number, timer: boolean }[] }} ms counts shared time once
 */
export function overlapOnTask(entry, entries, timerDoc, now) {
  const spans = entries.filter((e) => e.taskId === entry.taskId && e.id !== entry.id).map((e) => ({ start: e.start, end: e.end, timer: false }));
  const sg = timerDoc?.timer;
  if (sg && sg.taskId === entry.taskId) {
    const end = sg.since ? now : Math.min(now, sg.pausedAt ?? (timerDoc.updatedAt || now));
    spans.push({ start: end - (sg.acc + (sg.since ? now - sg.since : 0)), end, timer: true });
  }
  const parts = spans
    .map((s) => ({ ...s, start: Math.max(s.start, entry.start), end: Math.min(s.end, entry.end) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  let ms = 0, upTo = 0;
  for (const p of parts) {
    ms += Math.max(0, p.end - Math.max(p.start, upTo));
    upTo = Math.max(upTo, p.end);
  }
  return { ms, parts };
}
