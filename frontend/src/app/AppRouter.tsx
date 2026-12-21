import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { AppShell } from './AppShell';
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  RestoreAccountPage,
} from '@/features/auth/AuthPages';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { DuesPage } from '@/features/dues/DuesPage';
import { BudgetsPage } from '@/features/budgets/BudgetsPage';
import { SavingsPage } from '@/features/savings/SavingsPage';
import { TasksPage } from '@/features/tasks/TasksPage';
import { NotesPage } from '@/features/notes/NotesPage';
import { WalletHistoryPage, WalletsPage } from '@/features/wallets/WalletsPage';
import { AccountsPage } from '@/features/accounts/AccountsPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { ReportSettingsPage } from '@/features/reports/ReportSettingsPage';
import { PinSettingsPage } from '@/features/pin/PinSettingsPage';
import { AccountSettingsPage, SettingsHubPage } from '@/features/settings/SettingsPages';
import { SecurityPage } from '@/features/settings/SecurityPage';
import {
  ActivityPage,
  FamilyPage,
  NotificationsPage,
  PremiumPage,
  StarsPage,
} from '@/features/platform/PlatformPages';
import { ToolsPage } from '@/features/standout/ToolsPage';
import { SamityPage } from '@/features/standout/SamityPage';
import { ZakatPage } from '@/features/standout/ZakatPage';
import { SharedDuePage } from '@/features/standout/SharedDuePage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="h-10 w-10 rounded-full border-4 border-brand-200 border-t-brand-600 animate-spin" />
      </div>
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function AppRouter() {
  return (
    <Routes>
      <Route path="/d" element={<SharedDuePage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/restore-account" element={<RestoreAccountPage />} />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="tools" element={<ToolsPage />} />
        <Route path="samity" element={<SamityPage />} />
        <Route path="zakat" element={<ZakatPage />} />
        <Route path="dues" element={<DuesPage />} />
        <Route path="budget" element={<BudgetsPage />} />
        <Route path="savings" element={<SavingsPage />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="notes" element={<NotesPage />} />
        <Route path="wallets" element={<WalletsPage />} />
        <Route path="wallets/history" element={<WalletHistoryPage />} />
        <Route path="profile" element={<AccountsPage />} />
        <Route path="report" element={<ReportsPage />} />
        <Route path="report/settings" element={<ReportSettingsPage />} />
        <Route path="pin" element={<PinSettingsPage />} />
        <Route path="family" element={<FamilyPage />} />
        <Route path="premium" element={<PremiumPage />} />
        <Route path="settings" element={<SettingsHubPage />} />
        <Route path="settings/account" element={<AccountSettingsPage />} />
        <Route path="security" element={<SecurityPage />} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="stars" element={<StarsPage />} />
        <Route path="activity" element={<ActivityPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
