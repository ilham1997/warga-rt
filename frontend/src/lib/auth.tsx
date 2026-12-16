import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, TOKEN_KEY } from './api';
import type { AuthSession } from '../types';

interface LoginPayload {
  email: string;
  password: string;
  otp?: string;
}

export interface RegisterPayload {
  tenant_name: string;
  rt_number: string;
  rw_number: string;
  province_code: string;
  regency_code: string;
  district_code: string;
  village_code: string;
  postal_code?: string;
  secretariat_address?: string;
  head_name?: string;
  contact_phone?: string;
  owner_name: string;
  email: string;
  password: string;
  password_confirmation: string;
  plan_code: string;
  purchase_type: 'trial' | 'subscription' | 'lifetime';
  billing_interval?: 'monthly' | 'yearly';
  privacy_accepted?: boolean;
}

interface AuthContextValue {
  session: AuthSession | null;
  loading: boolean;
  login: (payload: LoginPayload) => Promise<AuthSession>;
  register: (payload: RegisterPayload) => Promise<AuthSession>;
  logout: () => Promise<void>;
  refresh: () => Promise<AuthSession | null>;
  hasPermission: (permission: string) => boolean;
  isSocialAllowed: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function persistSession(payload: AuthSession): AuthSession {
  if (payload.token) {
    localStorage.setItem(TOKEN_KEY, payload.token);
  }

  return payload;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<AuthSession | null> => {
    if (!localStorage.getItem(TOKEN_KEY)) {
      setSession(null);
      setLoading(false);

      return null;
    }

    try {
      const { data } = await api.get<AuthSession>('/auth/me');
      setSession(data);

      return data;
    } catch {
      localStorage.removeItem(TOKEN_KEY);
      setSession(null);

      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();

    const onUnauthorized = () => {
      setSession(null);
    };

    window.addEventListener('wargart:unauthorized', onUnauthorized);

    return () => window.removeEventListener('wargart:unauthorized', onUnauthorized);
  }, [refresh]);

  const login = useCallback(async (payload: LoginPayload) => {
    const { data } = await api.post<AuthSession>('/auth/login', payload);
    const stored = persistSession(data);
    setSession(stored);

    return stored;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const { data } = await api.post<AuthSession>('/auth/register', payload);
    const stored = persistSession(data);
    setSession(stored);

    return stored;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Token may already be invalid; local state is cleared regardless.
    }

    localStorage.removeItem(TOKEN_KEY);
    setSession(null);
  }, []);

  const hasPermission = useCallback(
    (permission: string) => {
      if (session?.context === 'platform') {
        return true;
      }

      return session?.permissions.includes(permission) ?? false;
    },
    [session],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      loading,
      login,
      register,
      logout,
      refresh,
      hasPermission,
      isSocialAllowed: hasPermission('social.view'),
    }),
    [session, loading, login, register, logout, refresh, hasPermission],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider');
  }

  return context;
}
