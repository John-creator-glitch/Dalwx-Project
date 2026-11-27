// Minimal auth state for the demo. Module D may replace this file; keep the same exports.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, tokenStore } from '@/lib/api';

type User = { id: string; name: string; email: string; role?: 'super_admin' | 'admin' | 'manager' | 'staff'; team?: 'sales' | 'marketing' };
type Ctx = { user: User | null; loading: boolean; login: (e: string, p: string) => Promise<void>; logout: () => void };
const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!tokenStore.get());

  const logout = useCallback(() => { tokenStore.clear(); setUser(null); }, []);

  useEffect(() => {
    if (!tokenStore.get()) return;
    api.me().then((r) => setUser(r.data)).catch(() => tokenStore.clear()).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    window.addEventListener('dawlx:unauthorized', logout);
    return () => window.removeEventListener('dawlx:unauthorized', logout);
  }, [logout]);

  const login = async (email: string, password: string) => {
    const r = await api.login(email, password);
    tokenStore.set(r.data.token);
    setUser(r.data.user);
  };
  return <AuthCtx.Provider value={{ user, loading, login, logout }}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const c = useContext(AuthCtx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="boot">Loading…</div>;
  if (!user) return <Navigate to="/admin/login" replace state={{ from: loc.pathname + loc.search }} />;
  return <>{children}</>;
}
