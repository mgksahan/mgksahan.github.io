import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { Lock, RefreshCw } from 'lucide-react';
import { useAuth, type Section } from '../context/AuthContext';
import { Glass } from './appkit';

const Wait = () => <div className="flex-1 flex items-center justify-center text-zinc-400">Loading...</div>;

// Shows a page only to someone who has one of `anyOf` switched on (or to the owner, with `ownerOnly`).
// Signed-out visitors go to the login page and come back. This is only what to show: the API checks every request itself.
export function Gate({ anyOf, ownerOnly, children }: { anyOf?: Section[]; ownerOnly?: boolean; children: ReactNode }) {
  const { user, isLoading, isAdmin, can, accessState } = useAuth();
  const { pathname, search, hash } = useLocation();
  if (isLoading) return <Wait />;
  // The part after the # goes along as it is: a food link from ChatGPT keeps its foods there
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(pathname + search)}${hash}`} replace />;
  if (accessState === 'loading') return <Wait />;
  if (ownerOnly ? isAdmin : anyOf?.some(can)) return <>{children}</>;
  return <NotOn />;
}

// Signed in, but this page isn't theirs (yet)
export function NotOn() {
  const { user, logout, refreshAccess, accessState } = useAuth();
  const failed = accessState === 'error';
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.05] px-4 py-2 text-sm font-semibold text-zinc-100! hover:bg-white/10';
  return (
    <div className="flex-1 flex items-center justify-center px-4 py-16">
      <Glass className="p-6 max-w-sm w-full">
        <div className="flex flex-col items-center gap-3 text-center">
          <Lock size={22} className="text-zinc-500" aria-hidden />
          <div className="text-[17px] font-semibold text-white">{failed ? "Couldn't load your account" : "This isn't switched on for you yet"}</div>
          <div className="text-[13.5px] text-zinc-400">{failed ? 'Check your connection and try again.' : 'Ask Sahan to switch it on, then check again.'}</div>
          <div className="flex gap-2 mt-1">
            <button className={btn} onClick={() => void refreshAccess()}><RefreshCw size={14} />Check again</button>
            <button className={btn} onClick={logout}>Sign out</button>
          </div>
          <div className="text-[12px] text-zinc-500">Signed in as {user?.email}</div>
        </div>
      </Glass>
    </div>
  );
}
