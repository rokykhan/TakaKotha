import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export type AppbarTheme = 'default' | 'blue' | 'teal' | 'emerald' | 'indigo' | 'rose' | 'amber' | 'slate';

interface UiState {
  sidebarCollapsed: boolean;
  mobileMenuOpen: boolean;
  activeAccountId: number | null;
  privacyMode: boolean;
  theme: 'light' | 'dark';
  appbarTheme: AppbarTheme;
  fontFamily: 'hind' | 'noto' | 'inter';
  locale: 'bn' | 'en';
  numeralStyle: 'bn' | 'en';
  searchAsCategory: boolean;
  showDescriptionLabel: boolean;
  showMonthlyPercentBar: boolean;
  showHomeWidgets: boolean;
  toasts: ToastMessage[];
  setSidebarCollapsed: (v: boolean) => void;
  toggleSidebar: () => void;
  setMobileMenuOpen: (v: boolean) => void;
  setActiveAccountId: (id: number | null) => void;
  setPrivacyMode: (v: boolean) => void;
  togglePrivacyMode: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  setAppbarTheme: (theme: AppbarTheme) => void;
  setFontFamily: (font: 'hind' | 'noto' | 'inter') => void;
  setLocale: (locale: 'bn' | 'en') => void;
  setNumeralStyle: (style: 'bn' | 'en') => void;
  setSearchAsCategory: (v: boolean) => void;
  setShowDescriptionLabel: (v: boolean) => void;
  setShowMonthlyPercentBar: (v: boolean) => void;
  setShowHomeWidgets: (v: boolean) => void;
  pushToast: (type: ToastMessage['type'], text: string) => void;
  removeToast: (id: string) => void;
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      mobileMenuOpen: false,
      activeAccountId: null,
      privacyMode: false,
      theme: 'light',
      appbarTheme: 'default',
      fontFamily: 'hind',
      locale: 'bn',
      numeralStyle: 'bn',
      searchAsCategory: false,
      showDescriptionLabel: true,
      showMonthlyPercentBar: false,
      showHomeWidgets: false,
      toasts: [],
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setMobileMenuOpen: (mobileMenuOpen) => set({ mobileMenuOpen }),
      setActiveAccountId: (activeAccountId) => set({ activeAccountId }),
      setPrivacyMode: (privacyMode) => set({ privacyMode }),
      togglePrivacyMode: () => set((s) => ({ privacyMode: !s.privacyMode })),
      setTheme: (theme) => set({ theme }),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      setAppbarTheme: (appbarTheme) => set({ appbarTheme }),
      setFontFamily: (fontFamily) => set({ fontFamily }),
      setLocale: (locale) => set({ locale }),
      setNumeralStyle: (numeralStyle) => set({ numeralStyle }),
      setSearchAsCategory: (searchAsCategory) => set({ searchAsCategory }),
      setShowDescriptionLabel: (showDescriptionLabel) => set({ showDescriptionLabel }),
      setShowMonthlyPercentBar: (showMonthlyPercentBar) => set({ showMonthlyPercentBar }),
      setShowHomeWidgets: (showHomeWidgets) => set({ showHomeWidgets }),
      pushToast: (type, text) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        set((s) => ({ toasts: [...s.toasts, { id, type, text }] }));
        setTimeout(() => {
          set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
        }, 3800);
      },
      removeToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: 'aybay-ui-store',
      partialize: (s) => ({
        sidebarCollapsed: s.sidebarCollapsed,
        activeAccountId: s.activeAccountId,
        privacyMode: s.privacyMode,
        theme: s.theme,
        appbarTheme: s.appbarTheme,
        fontFamily: s.fontFamily,
        locale: s.locale,
        numeralStyle: s.numeralStyle,
        searchAsCategory: s.searchAsCategory,
        showDescriptionLabel: s.showDescriptionLabel,
        showMonthlyPercentBar: s.showMonthlyPercentBar,
        showHomeWidgets: s.showHomeWidgets,
      }),
    }
  )
);
