import { useCallback, useEffect, useState } from 'react';
import { apiService } from '../../apiService';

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
