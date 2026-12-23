import './moderator.css';
import './admin.css';
import { useState } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { SearchModal } from './components/ui/SearchModal';
import { DocModal } from './components/ui/DocModal';
import { LoadingSkeleton } from './components/admin/AdminPrimitives';
import { cn } from './utils/adminHelpers';

// Admin & Mod screens
import { DashboardScreen } from './pages/DashboardScreen';
import {
  UserManagementScreen,
  AiMonitoringScreen,
  RoleManagementScreen,
  SystemSettingsScreen,
  SystemLogsScreen,
} from './pages/admin';
import {
  CategoryManagementScreen,
  ContentModerationScreen,
  RecipeManagementScreen,
  IngredientManagementScreen,
  VeganChallengeManagementScreen,
  VeganProductScannerScreen,
} from './pages/mod';
import { FeedbackManagementScreen } from './pages/FeedbackManagementScreen';
import { NutritionAnalyticsScreen } from './pages/NutritionAnalyticsScreen';
import { BroadcastNotificationScreen } from './pages/BroadcastNotificationScreen';
import { DialogProvider } from './components/ui/DialogProvider';

import './index.css';
import './admin-fonts.css';

const THEME_STORAGE_KEY = 'veggie:admin-theme';
const SIDEBAR_STORAGE_KEY = 'veggie:admin-sidebar-collapsed';

export default function AdminView({
  currentScreen,
  staffQuery,
  handleNavigate,
  userRole,
  pendingCount,
  isMobileSidebarOpen,
  setIsMobileSidebarOpen,
  setIsDocModalOpen,
  currentUser,
  handleLogout,
  setIsSearchOpen,
  setPendingCount,
  isSearchOpen,
  isDocModalOpen,
}) {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {}
      return next;
    });
  };

  const handleToggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {}
      return next;
    });
  };

  const isSuperAdminReadOnly = userRole === 'admin' || userRole === 'SuperAdmin';

  return (
    <DialogProvider>
    <div
      data-theme={theme}
      className={cn('va-shell min-h-screen bg-background text-on-surface antialiased font-sans', isSuperAdminReadOnly ? 'va-admin' : 'va-mod', sidebarCollapsed && 'va-shell-collapsed')}
    >
      <a href="#staff-main" className="va-skip-link">Đến nội dung chính</a>
      <Sidebar
        currentScreen={currentScreen}
        onNavigate={handleNavigate}
        userRole={userRole}
        pendingCount={pendingCount}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onOpenDocModal={() => setIsDocModalOpen(true)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
      />

      <div className="va-workspace min-w-0 flex flex-col">
          <Header
            currentScreen={currentScreen}
            userRole={userRole}
            pendingCount={pendingCount}
            currentUser={
              currentUser || { name: 'Admin', email: 'admin@veggie.vn' }
            }
            onNavigate={handleNavigate}
            onLogout={handleLogout}
            onOpenSearch={() => setIsSearchOpen(true)}
            onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
            theme={theme}
            onToggleTheme={handleToggleTheme}
          />

          <main key={staffQuery} id="staff-main" tabIndex={-1} className="va-main relative px-4 sm:px-6 lg:px-8 pb-12 w-full max-w-[1560px] mx-auto">
            {currentScreen === 'loading-permissions' && (
              <div className="space-y-6 py-4">
                <LoadingSkeleton rows={4} variant="cards" />
                <LoadingSkeleton rows={5} variant="table" />
              </div>
            )}

            {currentScreen === 'dashboard' && (
              <DashboardScreen onNavigate={handleNavigate} onPendingChange={setPendingCount} />
            )}

            {currentScreen === 'user-management' && <UserManagementScreen mode="users" />}
            {currentScreen === 'mod-management' && <UserManagementScreen mode="mods" />}
            {currentScreen === 'role-management' && <RoleManagementScreen />}
            {currentScreen === 'system-settings' && <SystemSettingsScreen />}
            {currentScreen === 'system-logs' && <SystemLogsScreen />}
            {currentScreen === 'ai-model-monitoring' && <AiMonitoringScreen />}

            {currentScreen === 'category-management' && (
              <CategoryManagementScreen readOnly={isSuperAdminReadOnly} />
            )}

            {currentScreen === 'ingredient-management' && (
              <IngredientManagementScreen readOnly={isSuperAdminReadOnly} />
            )}

            {currentScreen === 'content-moderation' && (
              <ContentModerationScreen
                onNavigate={handleNavigate}
                readOnly={isSuperAdminReadOnly}
                onUpdatePendingCount={setPendingCount}
              />
            )}

            {currentScreen === 'recipe-management' && (
              <RecipeManagementScreen readOnly={isSuperAdminReadOnly} />
            )}

            {currentScreen === 'challenge-management' && (
              <VeganChallengeManagementScreen readOnly={isSuperAdminReadOnly} />
            )}

            {currentScreen === 'product-scanner' && (
              <VeganProductScannerScreen readOnly={isSuperAdminReadOnly} />
            )}

            {currentScreen === 'feedback-management' && (
              <FeedbackManagementScreen readOnly={isSuperAdminReadOnly} userRole={userRole} />
            )}

            {currentScreen === 'nutrition-analytics' && (
              <NutritionAnalyticsScreen readOnly={isSuperAdminReadOnly} userRole={userRole} />
            )}

            {currentScreen === 'broadcast-notification' && (
              <BroadcastNotificationScreen readOnly={isSuperAdminReadOnly} />
            )}

          </main>
        </div>

        <SearchModal
          isOpen={isSearchOpen}
          onClose={() => setIsSearchOpen(false)}
          onNavigate={handleNavigate}
          userRole={userRole}
        />

        <DocModal
          isOpen={isDocModalOpen}
          onClose={() => setIsDocModalOpen(false)}
        />
      </div>
    </DialogProvider>
  );
}
