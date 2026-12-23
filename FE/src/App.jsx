import React, { useState, useEffect, useCallback } from 'react';
import { PortalBoundary } from './user/PortalBoundary';
import { getAuthToken, getStoredUser, authApi, moderationApi, normalizeRole } from './api';
import { normalizeModerationItem } from './utils/adminHelpers';
import { useAuth } from './context/AuthContext.jsx';

const AdminView = React.lazy(() => import('./AdminView.jsx'));
const UserPortal = React.lazy(() => import('./user/UserPortal.jsx'));

const adminScreens = [
  'dashboard',
  'user-management',
  'mod-management',
  'role-management',
  'system-settings',
  'system-logs',
  'category-management',
  'ingredient-management',
  'content-moderation',
  'recipe-management',
  'challenge-management',
  'product-scanner',
  'ai-model-monitoring',
  'feedback-management',
  'nutrition-analytics',
  'broadcast-notification',
];

const userScreens = [
  'me',
  'welcome',
  'home',
  'discover',
  'notifications',
  'login',
  'register',
  'planner',
  'create-plan',
  'create-mealplan',
  'meal-history',
  'chatbot',
  'scan',
  'community',
  'post-detail',
  'blog',
  'videos',
  'article-detail',
  'video-detail',
  'user-profile',
  'user-nutrition',
  'user-collection',
  'user-posts',
  'user-settings',
  'create-post',
  'create-video',
  'challenges',
  'user-product-scans',
  'vegan-shops',
];

const SUPERADMIN_EXCLUSIVE_SCREENS = [
  'mod-management',
  'role-management',
  'system-settings',
  'system-logs',
  'ai-model-monitoring',
];

const MOD_OPERATIONAL_SCREENS = [
  'category-management', 'ingredient-management', 'content-moderation',
  'recipe-management', 'challenge-management', 'product-scanner',
  'feedback-management', 'nutrition-analytics', 'broadcast-notification',
];

function isModScreenAllowed(screen, hasPermission) {
  if (SUPERADMIN_EXCLUSIVE_SCREENS.includes(screen)) return false;
  switch (screen) {
    case 'dashboard':
      return true;
    case 'user-management':
      return hasPermission('usr_read');
    case 'category-management':
    case 'ingredient-management':
    case 'recipe-management':
    case 'nutrition-analytics':
      return hasPermission('nutri_read');
    case 'content-moderation':
    case 'feedback-management':
      return hasPermission('content_approve') || hasPermission('content_delete');
    case 'challenge-management':
    case 'product-scanner':
    case 'broadcast-notification':
      return hasPermission('ops_manage');
    default:
      return true;
  }
}

function isModGatedScreen(screen) {
  return (
    screen !== 'dashboard' &&
    adminScreens.includes(screen)
  );
}

export default function App() {
  const {
    user: authUser,
    login: authLogin,
    logout: authLogout,
    hasPermission,
    permissionsLoaded,
  } = useAuth();

  const currentUser = authUser || getStoredUser();
  const isAuthenticated = !!(currentUser && getAuthToken());
  const userRole = (() => {
    const normalized = normalizeRole(currentUser?.role);
    if (normalized === 'SuperAdmin') return 'admin';
    if (normalized === 'Mod') return 'mod';
    return 'user';
  })();

  const checkAdminAccess = useCallback(
    (targetUser) => {
      const u = targetUser || currentUser || authUser || getStoredUser();
      const token = getAuthToken();
      if (!u || !token) {
        return { isAuthed: false, isAdmin: false, isMod: false, role: 'user' };
      }
      const normalized = normalizeRole(u.role);
      const isAdmin = normalized === 'SuperAdmin';
      const isMod = normalized === 'Mod';
      return {
        isAuthed: true,
        isAdmin,
        isMod,
        role: isAdmin ? 'admin' : isMod ? 'mod' : 'user',
      };
    },
    [currentUser, authUser]
  );

  const [staffQuery, setStaffQuery] = useState(() => window.location.search);
  const [currentScreen, setCurrentScreen] = useState(() => {
    let path = window.location.pathname.replace('/', '');
    if (path === 'vision') {
      window.history.replaceState({}, '', '/discover');
      path = 'discover';
    }
    if (path === 'admin' || path === 'mod') path = 'dashboard';
    if (path === 'moderation') path = 'content-moderation';

    const { isAuthed, isAdmin, isMod } = checkAdminAccess();

    if ((path === '' || path === 'home') && isAuthed && (isAdmin || isMod)) {
      window.history.replaceState({}, '', '/dashboard');
      return 'dashboard';
    }
    if (path === 'login' && isAuthed) {
      return isAdmin || isMod ? 'dashboard' : 'home';
    }
    if (adminScreens.includes(path)) {
      if (!isAuthed) {
        window.history.replaceState({}, '', '/login');
        return 'login';
      }
      if (!isAdmin && !isMod) {
        window.history.replaceState({}, '', '/home');
        return 'home';
      }
      if ((isMod && SUPERADMIN_EXCLUSIVE_SCREENS.includes(path)) || (isAdmin && MOD_OPERATIONAL_SCREENS.includes(path))) {
        window.history.replaceState({}, '', '/dashboard');
        return 'dashboard';
      }
      return path;
    }
    if (userScreens.includes(path)) {
      return path;
    }
    return 'home';
  });

  const [selectedArticleData, setSelectedArticleData] = useState(null);
  const [selectedVideoData, setSelectedVideoData] = useState(null);
  const [pendingCount, setPendingCount] = useState(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Enforce Mod permission route guard once live permissions have loaded
  useEffect(() => {
    if (!permissionsLoaded) return;
    if (isAuthenticated && userRole === 'mod' && adminScreens.includes(currentScreen)) {
      if (!isModScreenAllowed(currentScreen, hasPermission)) {
        window.history.replaceState({}, '', '/dashboard');
        setCurrentScreen('dashboard');
      }
    }
  }, [permissionsLoaded, isAuthenticated, userRole, currentScreen, hasPermission]);

  useEffect(() => {
    const handlePopState = () => {
      setStaffQuery(window.location.search);
      let path = window.location.pathname.replace('/', '');
      if (path === 'vision') {
        window.history.replaceState({}, '', '/discover');
        path = 'discover';
      }
      if (path === 'admin' || path === 'mod') path = 'dashboard';
      if (path === 'moderation') path = 'content-moderation';

      const { isAuthed, isAdmin, isMod } = checkAdminAccess();

      if ((path === '' || path === 'home') && isAuthed && (isAdmin || isMod)) {
        window.history.replaceState({}, '', '/dashboard');
        setCurrentScreen('dashboard');
      } else if (path === 'login' && isAuthed) {
        setCurrentScreen(isAdmin || isMod ? 'dashboard' : 'home');
      } else if (adminScreens.includes(path)) {
        if (isAuthed && (isAdmin || isMod)) {
          if ((isMod && SUPERADMIN_EXCLUSIVE_SCREENS.includes(path)) || (isAdmin && MOD_OPERATIONAL_SCREENS.includes(path))) {
            window.history.replaceState({}, '', '/dashboard');
            setCurrentScreen('dashboard');
          } else if (isMod && permissionsLoaded && !isModScreenAllowed(path, hasPermission)) {
            window.history.replaceState({}, '', '/dashboard');
            setCurrentScreen('dashboard');
          } else {
            setCurrentScreen(path);
          }
        } else if (isAuthed) {
          window.history.replaceState({}, '', '/home');
          setCurrentScreen('home');
        } else {
          window.history.replaceState({}, '', '/login');
          setCurrentScreen('login');
        }
      } else if (userScreens.includes(path)) {
        setCurrentScreen(path);
      } else {
        setCurrentScreen('home');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [authUser, checkAdminAccess, hasPermission, permissionsLoaded]);

  // Recover staff session if authUser is restored asynchronously
  useEffect(() => {
    const path = window.location.pathname.replace('/', '');
    if (
      isAuthenticated &&
      (userRole === 'admin' || userRole === 'mod') &&
      (currentScreen === 'home' || currentScreen === 'login') &&
      (path === '' || path === 'home' || path === 'login' || path === 'admin' || path === 'mod')
    ) {
      window.history.replaceState({}, '', '/dashboard');
      setCurrentScreen('dashboard');
    }
  }, [isAuthenticated, userRole, currentScreen]);

  const canReadModeration = userRole === 'mod' && permissionsLoaded && isModScreenAllowed('content-moderation', hasPermission);

  // Only count community posts awaiting moderation (standalone recipes are managed in RecipeManagement).
  useEffect(() => {
    if (!isAuthenticated || !canReadModeration) {
      setPendingCount(null);
      return;
    }
    let cancelled = false;
    moderationApi
      .getPending()
      .then((items) => {
        if (!cancelled && Array.isArray(items)) {
          const communityItems = items
            .map(normalizeModerationItem)
            .filter((item) => !item.isUnlinkedRecipe);
          setPendingCount(communityItems.length);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, canReadModeration]);

  const handleNavigate = (screen, data = null, overrideUser = null) => {
    let target = screen;
    if (target === 'admin' || target === 'mod') target = 'dashboard';
    if (target === 'moderation') target = 'content-moderation';

    if (target === 'article-detail' && data) {
      setSelectedArticleData(data);
    }
    if (target === 'video-detail' && data) {
      setSelectedVideoData(data);
    }

    const { isAuthed, isAdmin, isMod } = checkAdminAccess(overrideUser);

    if (adminScreens.includes(target)) {
      if (!isAuthed) {
        setCurrentScreen('login');
        window.history.pushState({}, '', '/login');
        window.scrollTo(0, 0);
        return;
      }
      if (!isAdmin && !isMod) {
        setCurrentScreen('home');
        window.history.pushState({}, '', '/home');
        window.scrollTo(0, 0);
        return;
      }
      if ((isMod && SUPERADMIN_EXCLUSIVE_SCREENS.includes(target)) || (isAdmin && MOD_OPERATIONAL_SCREENS.includes(target))) {
        setCurrentScreen('dashboard');
        window.history.pushState({}, '', '/dashboard');
        window.scrollTo(0, 0);
        return;
      }
      if (isMod && !overrideUser && permissionsLoaded && !isModScreenAllowed(target, hasPermission)) {
        setCurrentScreen('dashboard');
        window.history.pushState({}, '', '/dashboard');
        window.scrollTo(0, 0);
        return;
      }
    }

    if (target === 'login' && isAuthed) {
      const dest = isAdmin || isMod ? 'dashboard' : 'home';
      setCurrentScreen(dest);
      window.history.pushState({}, '', dest === 'home' ? '/' : `/${dest}`);
      window.scrollTo(0, 0);
      return;
    }

    setCurrentScreen(target);
    const query = target === 'product-scanner' && data?.filter === 'queue'
      ? '?filter=queue'
      : target === 'challenge-management' && (data?.filter === 'active' || data?.filter === 'checkins')
      ? `?filter=${data.filter}`
      : ['content-moderation', 'category-management', 'recipe-management', 'ingredient-management', 'user-management', 'mod-management'].includes(target) && data?.itemId
      ? `?item=${encodeURIComponent(data.itemId)}`
      : '';
    setStaffQuery(query);
    const newPath = target === 'home' ? '/' : `/${target}${query}`;
    window.history.pushState({}, '', newPath);
    window.scrollTo(0, 0);
  };

  const handleLogin = (role, user) => {
    authLogin(user);
    const normalized = normalizeRole(role || user?.role);

    if (normalized === 'SuperAdmin' || normalized === 'Mod') {
      handleNavigate('dashboard', null, user);
    } else {
      handleNavigate('home', null, user);
    }
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {}
    authLogout();
    handleNavigate('home');
  };

  const isAdminView =
    adminScreens.includes(currentScreen) &&
    isAuthenticated &&
    (userRole === 'admin' || userRole === 'mod');

  const waitingForModPermissions =
    isAdminView && userRole === 'mod' && !permissionsLoaded && isModGatedScreen(currentScreen);

  const isDisallowedModScreen =
    isAdminView &&
    userRole === 'mod' &&
    permissionsLoaded &&
    !isModScreenAllowed(currentScreen, hasPermission);

  const effectiveScreen = waitingForModPermissions
    ? 'loading-permissions'
    : isDisallowedModScreen
    ? 'dashboard'
    : currentScreen;

  if (isAdminView) {
    return (
      <React.Suspense
        fallback={
          <div role="status" style={{ padding: 40 }}>
            Đang tải giao diện quản trị…
          </div>
        }
      >
        <AdminView
          staffQuery={staffQuery}
          currentScreen={effectiveScreen}
          handleNavigate={handleNavigate}
          userRole={userRole}
          pendingCount={pendingCount}
          isMobileSidebarOpen={isMobileSidebarOpen}
          setIsMobileSidebarOpen={setIsMobileSidebarOpen}
          setIsDocModalOpen={setIsDocModalOpen}
          currentUser={currentUser}
          handleLogout={handleLogout}
          setIsSearchOpen={setIsSearchOpen}
          setPendingCount={setPendingCount}
          isSearchOpen={isSearchOpen}
          isDocModalOpen={isDocModalOpen}
        />
      </React.Suspense>
    );
  }

  return (
    <PortalBoundary resetKey={currentScreen}>
      <React.Suspense
        fallback={
          <div role="status" style={{ padding: 40 }}>
            Đang tải VeggieAI…
          </div>
        }
      >
        <UserPortal
          screen={currentScreen}
          onNavigate={handleNavigate}
          onLogin={handleLogin}
          selectedArticleData={selectedArticleData}
          selectedVideoData={selectedVideoData}
        />
      </React.Suspense>
    </PortalBoundary>
  );
}
