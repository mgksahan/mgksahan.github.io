import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiService } from '../../apiService';
import type { FoodEntry } from './trackStore';

// Friends share a food log one way at a time: `shares` is what I let them do, `theirs` is what they let me do.
export type Level = 'view' | 'edit';
export interface Friend { id: string; name: string; email: string; shares: { food?: Level }; theirs: { food?: Level } }
export interface FriendList { friends: Friend[]; requests: { id: string; name: string; email: string }[]; sent: { id: string; email: string }[] }

export function useFriends(on: boolean) {
  const [list, setList] = useState<FriendList | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setList(await apiService.fetchFriends()); setError(''); } catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => {
    if (!on) return;
    void load();
    const wake = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', wake);
    return () => document.removeEventListener('visibilitychange', wake);
  }, [on, load]);
  return { list, error, load };
}

/** A food from a friend's diary: `from` is their name. */
export type FriendFood = FoodEntry & { from: string };

const foodName = (e: FoodEntry) => e.name.trim().toLowerCase();

/**
 * Foods in friends' diaries that I have never logged (by name), newest first, for searching. Only friends who share now
 * count, and nothing is stored on this device. Read again whenever `people` is (each time the app comes to the front).
 */
export function useFriendFoods(people: FriendList | null, mine: FoodEntry[]): FriendFood[] {
  const [foods, setFoods] = useState<FriendFood[]>([]);
  useEffect(() => {
    let live = true;
    const sharing = people?.friends.filter(f => f.theirs.food) ?? [];
    void Promise.allSettled(sharing.map(async f =>
      foodEntries(await apiService.fetchFriendFood(f.id)).map(e => ({ ...e, from: f.name })),
    )).then(all => { if (live) setFoods(all.flatMap(r => (r.status === 'fulfilled' ? r.value : []))); });   // a friend that fails is left out
    return () => { live = false; };
  }, [people]);
  return useMemo(() => {
    const have = new Set(mine.map(foodName));
    return foods.filter(e => foodName(e) && !have.has(foodName(e))).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  }, [foods, mine]);
}

/** The live food entries in a GET /track?person= answer. */
export const foodEntries = (items: any[]): FoodEntry[] => items.filter(i => i.kind === 'food' && !i.deleted && i.data).map(i => i.data);
