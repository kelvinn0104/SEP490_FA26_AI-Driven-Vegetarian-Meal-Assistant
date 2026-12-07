import React, { useState, useEffect } from "react";
import { PortalBoundary } from "./user/PortalBoundary";
import { getAuthToken, getStoredUser, authApi, moderationApi, normalizeRole } from "./api";
import { useAuth } from "./context/AuthContext.jsx";
const AdminView = React.lazy(() => import("./AdminView.jsx"));
const UserPortal = React.lazy(() => import("./user/UserPortal.jsx"));

const adminScreens = [
  "dashboard",
  "user-management",
  "mod-management",
  "role-management",
  "system-settings",
  "system-logs",
  "category-management",
  "ingredient-management",
  "content-moderation",
  "recipe-management",
  "challenge-management",
  "product-scanner",
  "ai-model-monitoring",
  "feedback-management",
  "nutrition-analytics",
  "broadcast-notification",
];

const userScreens = [
  "me",
  "welcome",
  "home",
  "discover",
  "notifications",
  "login",
  "register",
  "planner",
  "create-plan",
  "create-mealplan",
  "meal-history",
  "chatbot",
  "scan",
  "community",
  "post-detail",
  "blog",
  "videos",
  "article-detail",
  "video-detail",
  "user-profile",
  "user-nutrition",
  "user-collection",
  "user-posts",
  "user-settings",
  "create-post",
  "create-video",
  "challenges",
  "user-product-scans",
  "vegan-shops",
];

const SUPERADMIN_EXCLUSIVE_SCREENS = [
  "mod-management",
  "role-management",
  "system-settings",
  "system-logs",
  "ai-model-monitoring",
];

const MOD_OPERATIONAL_SCREENS = [
  "category-management",
  "ingredient-management",
  "content-moderation",
  "recipe-management",
  "challenge-management",
  "product-scanner",
  "feedback-management",
  "nutrition-analytics",
  "broadcast-notification",
];

export default function App() {
  const { user: authUser, login: authLogin, logout: authLogout, hasPermission } = useAuth();

  const currentUser = authUser || getStoredUser();
  const isAuthenticated = !!(currentUser && getAuthToken());
  const userRole = (() => {
    const normalized = normalizeRole(currentUser?.role);
    if (normalized === "SuperAdmin") return "admin";
    if (normalized === "Mod") return "mod";
    return "user";
  })();

  // Helper kiểm tra quyền Admin/Mod động không phụ thuộc stale closure
  const checkAdminAccess = (targetUser) => {
    const u = targetUser || currentUser || authUser || getStoredUser();
    const token = getAuthToken();
    if (!u || !token)
      return { isAuthed: false, isAdmin: false, isMod: false, role: "user" };
    const normalized = normalizeRole(u.role);
    const isAdmin = normalized === "SuperAdmin";
    const isMod = normalized === "Mod";
    return {
      isAuthed: true,
      isAdmin,
      isMod,
      role: isAdmin ? "admin" : isMod ? "mod" : "user",
    };
  };

  // Mặc định khi truy cập trang web luôn là Trang chủ (HomePage) hoặc Dashboard nếu là Admin/Mod
  const [currentScreen, setCurrentScreen] = useState(() => {
    let path = window.location.pathname.replace("/", "");
    if (path === "vision") {
      window.history.replaceState({}, "", "/discover");
      path = "discover";
    }
    if (path === "admin" || path === "mod") path = "dashboard";
    if (path === "moderation") path = "content-moderation";

    const { isAuthed, isAdmin, isMod } = checkAdminAccess();

    // Mở tab mới tại '/' khi Admin/Mod vẫn còn phiên đăng nhập -> vào Dashboard
    if ((path === "" || path === "home") && isAuthed && (isAdmin || isMod)) {
      window.history.replaceState({}, "", "/dashboard");
      return "dashboard";
    }
    if (path === "login" && isAuthed) {
      return isAdmin || isMod ? "dashboard" : "home";
    }
    if (adminScreens.includes(path)) {
      if (!isAuthed || (!isAdmin && !isMod)) return "login";
      if (isMod && SUPERADMIN_EXCLUSIVE_SCREENS.includes(path)) return "dashboard";
      if (isAdmin && MOD_OPERATIONAL_SCREENS.includes(path)) return "dashboard";
      return path;
    }
    if (userScreens.includes(path)) {
      return path;
    }
    return "home";
  });

  const [selectedArticleData, setSelectedArticleData] = useState(null);
  const [selectedVideoData, setSelectedVideoData] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  useEffect(() => {
    const handlePopState = () => {
      let path = window.location.pathname.replace("/", "");
      if (path === "vision") {
        window.history.replaceState({}, "", "/discover");
        path = "discover";
      }
      if (path === "admin" || path === "mod") path = "dashboard";
      if (path === "moderation") path = "content-moderation";

      const { isAuthed, isAdmin, isMod } = checkAdminAccess();

      if ((path === "" || path === "home") && isAuthed && (isAdmin || isMod)) {
        window.history.replaceState({}, "", "/dashboard");
        setCurrentScreen("dashboard");
      } else if (path === "login" && isAuthed) {
        setCurrentScreen(isAdmin || isMod ? "dashboard" : "home");
      } else if (adminScreens.includes(path)) {
        if (isAuthed && (isAdmin || isMod)) {
          if (
            (isMod && SUPERADMIN_EXCLUSIVE_SCREENS.includes(path)) ||
            (isAdmin && MOD_OPERATIONAL_SCREENS.includes(path))
          ) {
            setCurrentScreen("dashboard");
          } else {
            setCurrentScreen(path);
          }
        } else {
          setCurrentScreen("login");
        }
      } else if (userScreens.includes(path)) {
        setCurrentScreen(path);
      } else {
        setCurrentScreen("home");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [authUser]);

  // Trường hợp authUser được khôi phục bất đồng bộ (refresh token/getMe) sau lần render đầu
  useEffect(() => {
    const path = window.location.pathname.replace("/", "");
    if (
      isAuthenticated &&
      (userRole === "admin" || userRole === "mod") &&
      (currentScreen === "home" || currentScreen === "login") &&
      (path === "" || path === "home" || path === "login" || path === "admin" || path === "mod")
    ) {
      window.history.replaceState({}, "", "/dashboard");
      setCurrentScreen("dashboard");
    }
  }, [isAuthenticated, userRole, currentScreen]);

  // Nạp số lượng bài chờ duyệt thực tế cho phiên Mod (SuperAdmin không quản lý mục vận hành)
  useEffect(() => {
    if (!isAuthenticated || userRole !== "mod") {
      setPendingCount(0);
      return;
    }
    let cancelled = false;
    moderationApi
      .getPendingCount()
      .then((res) => {
        if (!cancelled) {
          const count = typeof res === "number" ? res : (res?.count ?? 0);
          setPendingCount(Number(count) || 0);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, userRole]);

  const handleNavigate = (screen, data = null, overrideUser = null) => {
    let target = screen;
    // Map screen aliases
    if (target === "admin" || target === "mod") target = "dashboard";
    if (target === "moderation") target = "content-moderation";

    if (target === "article-detail" && data) {
      setSelectedArticleData(data);
    }
    if (target === "video-detail" && data) {
      setSelectedVideoData(data);
    }

    const { isAuthed, isAdmin, isMod, role } = checkAdminAccess(overrideUser);

    // Bảo vệ các màn hình Admin/Mod: nếu chưa đăng nhập thì chuyển hướng sang trang Đăng nhập chung
    if (adminScreens.includes(target)) {
      if (!isAuthed || (!isAdmin && !isMod)) {
        setCurrentScreen("login");
        window.history.pushState({}, "", "/login");
        window.scrollTo(0, 0);
        return;
      }
      // Mod không truy cập được các màn hình quản trị hệ thống độc quyền của SuperAdmin
      if (isMod && SUPERADMIN_EXCLUSIVE_SCREENS.includes(target)) {
        setCurrentScreen("dashboard");
        window.history.pushState({}, "", "/dashboard");
        window.scrollTo(0, 0);
        return;
      }
      // Admin chỉ quản trị hệ thống, ẩn và chặn điều hướng vào các màn hình vận hành của Mod
      if (isAdmin && MOD_OPERATIONAL_SCREENS.includes(target)) {
        setCurrentScreen("dashboard");
        window.history.pushState({}, "", "/dashboard");
        window.scrollTo(0, 0);
        return;
      }
      // Mod cần quyền usr_read mới vào Quản lý Tài khoản
      if (isMod && target === "user-management" && !overrideUser && !hasPermission("usr_read")) {
        setCurrentScreen("dashboard");
        window.history.pushState({}, "", "/dashboard");
        window.scrollTo(0, 0);
        return;
      }
    }

    // Nếu đã đăng nhập mà bấm vào login -> chuyển về dashboard hoặc home
    if (target === "login" && isAuthed) {
      const dest = isAdmin || isMod ? "dashboard" : "home";
      setCurrentScreen(dest);
      window.history.pushState({}, "", dest === "home" ? "/" : `/${dest}`);
      window.scrollTo(0, 0);
      return;
    }

    setCurrentScreen(target);
    const newPath = target === "home" ? "/" : `/${target}`;
    window.history.pushState({}, "", newPath);
    window.scrollTo(0, 0);
  };

  const handleLogin = (role, user) => {
    authLogin(user);
    const normalized = normalizeRole(role || user?.role);

    if (normalized === "SuperAdmin" || normalized === "Mod") {
      handleNavigate("dashboard", null, user);
    } else {
      handleNavigate("home", null, user);
    }
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {}
    authLogout();
    handleNavigate("home");
  };

  const isAdminView =
    adminScreens.includes(currentScreen) &&
    isAuthenticated &&
    (userRole === "admin" || userRole === "mod");

  // NẾU LÀ GIAO DIỆN QUẢN TRỊ (ADMIN/MOD)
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
          currentScreen={currentScreen}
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
        />
      </React.Suspense>
    </PortalBoundary>
  );
}
