import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import {
  getStoredUser,
  setStoredUser,
  getAuthToken,
  setAuthToken,
  clearAuthStorage,
  authService,
  rolesApi,
  normalizeRole,
} from '../api';

const AuthContext = createContext(null);

function extractPermissions(res) {
  if (Array.isArray(res?.permissions)) return res.permissions;
  if (Array.isArray(res)) return res;
  return [];
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const stored = getStoredUser();
      if (stored && getAuthToken()) return stored;
      const saved = localStorage.getItem('veggieai_user');
      return saved && getAuthToken() ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Track whether live permissions have been refreshed from /roles/my-permissions
  const [permissionsLoaded, setPermissionsLoaded] = useState(() => !getAuthToken());

  const refreshStaffPermissions = useCallback(async () => {
    try {
      const res = await rolesApi.getMyPermissions();
      const perms = extractPermissions(res);
      setUser((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, permissions: perms };
        setStoredUser(updated);
        return updated;
      });
    } catch {
      // If fetching fails, fall back to stored permissions (or [])
    } finally {
      setPermissionsLoaded(true);
    }
  }, []);

  // Check token validity & refresh live permissions on mount
  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setPermissionsLoaded(true);
      return;
    }

    let cancelled = false;
    setPermissionsLoaded(false);

    authService
      .getMe()
      .then(async (u) => {
        if (cancelled) return;
        if (u) {
          const norm = normalizeRole(u.role);
          const isAdmin = norm === 'SuperAdmin';
          const isMod = norm === 'Mod';
          const normalized = {
            name: u.displayName || u.name || u.email,
            email: u.email,
            hasHealthProfile: u.hasHealthProfile !== false,
            ...u,
            role: isAdmin ? 'SuperAdmin' : isMod ? 'Mod' : (u.role || 'AuthorizedUser'),
            roleLabel: isAdmin
              ? 'Super Admin'
              : isMod
              ? 'Điều phối viên (Mod)'
              : 'Thành viên chính thức',
          };
          setUser(normalized);
          setStoredUser(normalized);

          if (isMod && !Array.isArray(u.permissions)) {
            await refreshStaffPermissions();
          } else {
            setPermissionsLoaded(true);
          }
        } else {
          setPermissionsLoaded(true);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err?.status === 401) {
          clearAuthStorage();
          setUser(null);
        }
        setPermissionsLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [refreshStaffPermissions]);

  useEffect(() => {
    const expire = () => {
      setUser(null);
      setPermissionsLoaded(true);
    };
    window.addEventListener('veggie:session-expired', expire);
    return () => window.removeEventListener('veggie:session-expired', expire);
  }, []);

  const login = (userData, token = null) => {
    if (token) {
      setAuthToken(token);
    }
    const finalUser = userData || {
      name: 'Người dùng VeggieAI',
      email: 'user@veggieai.vn',
      role: 'AuthorizedUser',
      roleLabel: 'Thành viên chính thức',
      hasHealthProfile: true,
    };
    setUser(finalUser);
    setStoredUser(finalUser);
    try {
      localStorage.setItem('veggieai_user', JSON.stringify(finalUser));
    } catch {}

    const norm = normalizeRole(finalUser?.role);
    if (norm === 'Mod' && !Array.isArray(finalUser?.permissions)) {
      setPermissionsLoaded(false);
      refreshStaffPermissions();
    } else {
      setPermissionsLoaded(true);
    }
  };

  const logout = async () => {
    try {
      await authService.logout();
    } catch {}
    setUser(null);
    setStoredUser(null);
    setAuthToken(null);
    setPermissionsLoaded(true);
    clearAuthStorage();
  };

  const normalizedRole = normalizeRole(user?.role) || 'User';
  const isSuperAdmin = normalizedRole === 'SuperAdmin';
  const isMod = normalizedRole === 'Mod';
  const permissions = Array.isArray(user?.permissions) ? user.permissions : [];
  const hasPermission = useCallback(
    (perm) => isSuperAdmin || permissions.includes(perm),
    [isSuperAdmin, permissions]
  );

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
        permissionsLoaded,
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
      setUser: () => {},
      isAuthenticated: false,
      isSuperAdmin: false,
      isMod: false,
      userRole: null,
      permissions: [],
      permissionsLoaded: true,
      hasPermission: () => false,
      login: () => {},
      logout: () => {},
    };
  }
  return context;
}
