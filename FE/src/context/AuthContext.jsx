import React, { createContext, useState, useContext, useEffect } from "react";
import {
  getStoredUser,
  setStoredUser,
  getAuthToken,
  setAuthToken,
  authService,
  rolesApi,
  normalizeRole,
} from "../api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const stored = getStoredUser();
      if (stored && getAuthToken()) return stored;
      const saved = localStorage.getItem("veggieai_user");
      return saved && getAuthToken() ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });

  // Check token validity on mount
  useEffect(() => {
    const token = getAuthToken();
    if (token) {
      authService
        .getMe()
        .then((u) => {
          if (u) {
            const norm = normalizeRole(u.role);
            const isAdmin = norm === "SuperAdmin";
            const isMod = norm === "Mod";
            const normalized = {
              name: u.displayName || u.name || u.email,
              email: u.email,
              hasHealthProfile: u.hasHealthProfile !== false,
              ...u,
              role: isAdmin ? "SuperAdmin" : isMod ? "Mod" : (u.role || "AuthorizedUser"),
              roleLabel: isAdmin ? "Super Admin" : isMod ? "Điều phối viên (Mod)" : "Thành viên chính thức",
            };
            setUser(normalized);
            setStoredUser(normalized);

            if ((isAdmin || isMod) && (!Array.isArray(normalized.permissions) || normalized.permissions.length === 0)) {
              rolesApi
                .getMyPermissions()
                .then((res) => {
                  const perms = Array.isArray(res?.permissions) ? res.permissions : [];
                  if (perms.length > 0) {
                    setUser((prev) => {
                      if (!prev) return prev;
                      const updated = { ...prev, permissions: perms };
                      setStoredUser(updated);
                      return updated;
                    });
                  }
                })
                .catch(() => {});
            }
          }
        })
        .catch((err) => {
          if (err.status === 401) {
            setAuthToken(null);
            setStoredUser(null);
            setUser(null);
          }
        });
    }
  }, []);

  useEffect(() => {
    const expire = () => setUser(null);
    window.addEventListener('veggie:session-expired', expire);
    return () => window.removeEventListener('veggie:session-expired', expire);
  }, []);

  const login = (userData, token = null) => {
    if (token) {
      setAuthToken(token);
    }
    const finalUser = userData || {
      name: "Người dùng VeggieAI",
      email: "user@veggieai.vn",
      role: "AuthorizedUser",
      roleLabel: "Thành viên chính thức",
      hasHealthProfile: true,
    };
    setUser(finalUser);
    setStoredUser(finalUser);
    try {
      localStorage.setItem("veggieai_user", JSON.stringify(finalUser));
    } catch (e) {}

    const norm = normalizeRole(finalUser?.role);
    if ((norm === "SuperAdmin" || norm === "Mod") && !Array.isArray(finalUser?.permissions)) {
      rolesApi
        .getMyPermissions()
        .then((res) => {
          const perms = Array.isArray(res?.permissions) ? res.permissions : [];
          if (perms.length > 0) {
            setUser((prev) => {
              if (!prev) return prev;
              const updated = { ...prev, permissions: perms };
              setStoredUser(updated);
              return updated;
            });
          }
        })
        .catch(() => {});
    }
  };

  const logout = async () => {
    try {
      await authService.logout();
    } catch (e) {}
    setUser(null);
    setStoredUser(null);
    setAuthToken(null);
    try {
      localStorage.removeItem("veggieai_user");
      localStorage.removeItem("veggieai_active_tab");
      localStorage.removeItem("token");
      localStorage.removeItem("veggie_token");
      localStorage.removeItem("veggie_user_profile");
      localStorage.removeItem("veggie_weekly_plan");
    } catch (e) {}
  };

  const normalizedRole = normalizeRole(user?.role) || "User";
  const isSuperAdmin = normalizedRole === "SuperAdmin";
  const isMod = normalizedRole === "Mod";
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const hasPermission = (perm) => isSuperAdmin || permissions.includes(perm);

  return (
    <AuthContext.Provider
      value={{
        user,
        currentUser: user,
        setUser,
        login,
        logout,
        isAuthenticated: !!user,
        isSuperAdmin,
        isMod,
        userRole: normalizedRole,
        permissions,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    return {
      user: null,
      currentUser: null,
      isAuthenticated: false,
      isSuperAdmin: false,
      isMod: false,
      userRole: null,
      permissions: [],
      hasPermission: () => false,
      login: () => {},
      logout: () => {},
    };
  }
  return context;
}
