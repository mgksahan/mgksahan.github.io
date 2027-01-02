import { createContext, useCallback, useContext, useState, useEffect, ReactNode } from 'react';
import { cognitoService } from '../../cognitoService';
import { apiService } from '../../apiService';
import { themeFromAccount, themeSignedOut } from '../lib/themeStore';
import { claimDevice } from '../lib/deviceData';

interface User {
  email: string;
  name: string;
  token?: string;
}

// The parts of the app the owner can switch on per person (admin page, /app/people)
export type Section = 'food' | 'organizer' | 'gym' | 'shopping';
export const SECTIONS: Section[] = ['food', 'organizer', 'gym', 'shopping'];
// 'loading': asking the API what this person has. 'error': that failed and there is no earlier answer to use.
type AccessState = 'loading' | 'ready' | 'error';

interface AuthContextType {
  user: User | null;
  login: (email: string, password: string) => Promise<boolean>;
  signup: (email: string, password: string, name: string) => Promise<boolean>;
  confirmSignUp: (email: string, code: string) => Promise<boolean>;
  logout: () => void;
  isLoading: boolean;
  isAdmin: boolean;
  sections: Section[];
  can: (section: Section) => boolean;
  accessState: AccessState;
  refreshAccess: () => Promise<void>;
}

const OWNER_SUB = import.meta.env.VITE_OWNER_SUB;

// Only decides whether to show owner controls; the API checks the token itself
export function tokenSub(token?: string): string | null {
  try {
    const payload = token?.split('.')[1];
    if (!payload) return null;
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).sub ?? null;
  } catch {
    return null;
  }
}

// The last answer per person, so the app opens without waiting and works offline
const ACCESS_KEY = 'apps_access_v1';
function cachedSections(sub: string): Section[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(ACCESS_KEY) || 'null');
    return saved?.sub === sub ? SECTIONS.filter(s => saved.sections.includes(s)) : null;
  } catch {
    return null;
  }
}

export const isOwnerToken = (token?: string) => !!OWNER_SUB && tokenSub(token) === OWNER_SUB;

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const savedUser = cognitoService.getCurrentUser();
    if (savedUser) {
      setUser(savedUser);
    }
    setIsLoading(false);
  }, []);

  const sub = tokenSub(user?.token);
  const isAdmin = isOwnerToken(user?.token);
  const [access, setAccess] = useState<{ sub: string; sections: Section[] | null; failed?: boolean } | null>(null);
  // While `access` still belongs to someone else (or nobody), fall back to this person's saved answer
  const known = access?.sub === sub ? access.sections : sub ? cachedSections(sub) : null;
  const sections = isAdmin ? SECTIONS : known ?? [];
  const accessState: AccessState = !user || isAdmin || known ? 'ready' : access?.sub === sub && access.failed ? 'error' : 'loading';

  const refreshAccess = useCallback(async () => {
    if (!sub) return;
    let next: Section[] | null;
    try {
      const me = await apiService.fetchMe();
      themeFromAccount(sub, me.theme);
      next = SECTIONS.filter(s => me.sections?.includes(s));
    } catch (err: any) {
      next = err?.status === 403 ? [] : null;   // 403: signed in, but nothing is switched on
    }
    if (isAdmin) return;   // the owner has every section; only the theme was needed
    if (next) {
      try { localStorage.setItem(ACCESS_KEY, JSON.stringify({ sub, sections: next })); } catch { /* storage blocked */ }
    }
    setAccess({ sub, sections: next ?? cachedSections(sub), failed: !next });
  }, [sub, isAdmin]);
  useEffect(() => { void refreshAccess(); }, [refreshAccess]);

  const login = async (email: string, password: string): Promise<boolean> => {
    try {
      const sessionUser = await cognitoService.signIn(email, password);
      // Someone else used the apps on this device before: their data is cleared, and the page starts over without it
      if (claimDevice(tokenSub(sessionUser.token), OWNER_SUB)) {
        window.location.reload();
        return false;
      }
      setUser(sessionUser);
      return true;
    } catch (err: any) {
      console.error('[AuthContext] Login failed:', err);
      throw err; // Throw to handle display in the UI
    }
  };

  const signup = async (email: string, password: string, name: string): Promise<boolean> => {
    try {
      await cognitoService.signUp(email, password, name);
      return true;
    } catch (err: any) {
      console.error('[AuthContext] Signup failed:', err);
      throw err;
    }
  };

  const confirmSignUp = async (email: string, code: string): Promise<boolean> => {
    try {
      await cognitoService.confirmSignUp(email, code);
      return true;
    } catch (err: any) {
      console.error('[AuthContext] Verification failed:', err);
      throw err;
    }
  };

  const logout = () => {
    cognitoService.signOut();
    themeSignedOut();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, login, signup, confirmSignUp, logout, isLoading, isAdmin, sections, can: s => sections.includes(s), accessState, refreshAccess }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
