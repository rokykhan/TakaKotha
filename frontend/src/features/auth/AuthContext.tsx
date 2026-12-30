import React, { createContext, useContext, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';
import { authSnapshotKey, offlineStore, type AuthSnapshot } from '@/lib/offlineStorage';
import { isNetworkError } from '@/lib/offlineSync';
import type { Account, User } from '@/types';
import { useUiStore } from '@/stores/uiStore';
import i18n from '@/i18n';

interface AuthContextValue {
  user: User | null;
  accounts: Account[];
  activeAccount: Account | null;
  currencySymbol: string;
  isLoading: boolean;
  isAuthenticated: boolean;
  isOfflineAuth: boolean;
  setActiveAccount: (id: number) => void;
  refetchAuth: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const activeAccountId = useUiStore((s) => s.activeAccountId);
  const setActiveAccountId = useUiStore((s) => s.setActiveAccountId);
  const setTheme = useUiStore((s) => s.setTheme);
  const setFontFamily = useUiStore((s) => s.setFontFamily);
  const setLocale = useUiStore((s) => s.setLocale);
  const setNumeralStyle = useUiStore((s) => s.setNumeralStyle);
  const setPrivacyMode = useUiStore((s) => s.setPrivacyMode);
  const [isOfflineAuth, setIsOfflineAuth] = useState(false);

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        const res = await apiRequest<{ user: User; accounts: Account[] }>('/me');
        setIsOfflineAuth(false);
        await offlineStore.setSnapshot<AuthSnapshot>(authSnapshotKey(), {
          user: res.user,
          accounts: res.accounts,
          savedAt: new Date().toISOString(),
        });
        return res;
      } catch (err) {
        if (isNetworkError(err)) {
          const cached = await offlineStore.getSnapshot<AuthSnapshot>(authSnapshotKey());
          if (cached?.user) {
            setIsOfflineAuth(true);
            return { user: cached.user, accounts: cached.accounts };
          }
        }
        setIsOfflineAuth(false);
        return null;
      }
    },
    staleTime: 60_000,
    retry: false,
  });

  const user = meQuery.data?.user ?? null;
  const accounts = meQuery.data?.accounts ?? [];

  useEffect(() => {
    if (!user) return;
    if (user.preferences) {
      if (user.preferences.theme === 'dark' || user.preferences.theme === 'light') {
        setTheme(user.preferences.theme);
      }
      setFontFamily(user.preferences.font_family);
      setLocale(user.preferences.locale);
      setNumeralStyle(user.preferences.numeral_style);
      setPrivacyMode(Boolean(user.preferences.privacy_mode));
      i18n.changeLanguage(user.preferences.locale);
    }
  }, [user, setTheme, setFontFamily, setLocale, setNumeralStyle, setPrivacyMode]);

  useEffect(() => {
    if (accounts.length === 0) return;
    const exists = accounts.some((a) => a.id === activeAccountId);
    if (!exists) {
      setActiveAccountId(accounts[0].id);
    }
  }, [accounts, activeAccountId, setActiveAccountId]);

  useEffect(() => {
    const onPinRequired = () => {
      void queryClient.invalidateQueries({ queryKey: ['me'] });
    };
    window.addEventListener('aybay:pin-required', onPinRequired);
    return () => window.removeEventListener('aybay:pin-required', onPinRequired);
  }, [queryClient]);

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;

  const currencySymbol = activeAccount?.settings?.custom_currency_symbol || '৳';

  const refetchAuth = async () => {
    await queryClient.invalidateQueries({ queryKey: ['me'] });
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setIsOfflineAuth(false);
    await offlineStore.deleteSnapshot(authSnapshotKey());
    setActiveAccountId(null);
    queryClient.clear();
    queryClient.setQueryData(['me'], null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        accounts,
        activeAccount,
        currencySymbol,
        isLoading: meQuery.isLoading,
        isAuthenticated: Boolean(user),
        isOfflineAuth,
        setActiveAccount: (id: number) => {
          setActiveAccountId(id);
          queryClient.invalidateQueries();
        },
        refetchAuth,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
