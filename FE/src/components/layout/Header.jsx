import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  ScrollText,
  Search,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { dashboardApi, getRoleDisplayLabel } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { AvatarBadge } from '../admin/AdminPrimitives';
import { cn } from '../../utils/adminHelpers';

const SCREEN_NAMES = {
  dashboard: { admin: 'Tổng quan hệ thống', mod: 'Tổng quan công việc' },
  'user-management': { admin: 'Tài khoản', mod: 'Tài khoản' },
  'mod-management': { admin: 'Moderator', mod: 'Moderator' },
  'role-management': { admin: 'Vai trò và quyền', mod: 'Vai trò và quyền' },
  'system-settings': { admin: 'Cấu hình hệ thống', mod: 'Cấu hình hệ thống' },
  'system-logs': { admin: 'Nhật ký hệ thống', mod: 'Nhật ký hệ thống' },
  'ai-model-monitoring': { admin: 'Giám sát AI', mod: 'Giám sát AI' },
  'category-management': { admin: 'Danh mục', mod: 'Danh mục' },
  'ingredient-management': { admin: 'Nguyên liệu', mod: 'Nguyên liệu' },
  'content-moderation': { admin: 'Kiểm duyệt', mod: 'Kiểm duyệt' },
  'recipe-management': { admin: 'Kho công thức', mod: 'Kho công thức' },
  'challenge-management': { admin: 'Thử thách', mod: 'Thử thách' },
  'product-scanner': { admin: 'Thẩm định nhãn', mod: 'Thẩm định nhãn' },
  'feedback-management': { admin: 'Phản hồi và báo cáo', mod: 'Phản hồi và báo cáo' },
  'nutrition-analytics': { admin: 'Thống kê dinh dưỡng', mod: 'Thống kê dinh dưỡng' },
  'broadcast-notification': { admin: 'Thông báo', mod: 'Thông báo' },
};

export const Header = ({
  currentScreen = 'dashboard',
  onNavigate,
  onOpenSearch,
  onOpenMobileSidebar,
  onLogout,
  theme = 'light',
  onToggleTheme,
}) => {
  const { currentUser, userRole, isSuperAdmin } = useAuth();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [activities, setActivities] = useState([]);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const notifRef = useRef(null);
  const profileRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setShowNotifications(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setShowProfileMenu(false);
      }
    };
    const handleGlobalShortcut = (e) => {
      if (e.key === 'Escape') {
        setShowNotifications(false);
        setShowProfileMenu(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (onOpenSearch) onOpenSearch();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleGlobalShortcut);
    };
  }, [onOpenSearch]);

  const fetchActivities = useCallback(async () => {
    try {
      setLoadingNotifs(true);
      const data = await dashboardApi.getActivities();
      setActivities(Array.isArray(data) ? data.slice(0, 6) : []);
    } catch {
      setActivities([]);
    } finally {
      setLoadingNotifs(false);
    }
  }, []);

  const handleToggleNotifications = () => {
    const next = !showNotifications;
    setShowNotifications(next);
    if (next) {
      fetchActivities();
    }
  };

  const displayName =
    currentUser?.name || currentUser?.displayName || 'Tài khoản Quản trị';
  const displayEmail = currentUser?.email || '';
  const screenMeta = SCREEN_NAMES[currentScreen];
  const screenTitle = screenMeta
    ? isSuperAdmin
      ? screenMeta.admin
      : screenMeta.mod
    : 'Bảng điều khiển';

  return (
    <header
      className="va-header fixed top-0 left-0 right-0 bg-surface border-b border-outline-variant z-30 flex items-center justify-between gap-2 px-3 sm:px-5"
    >
      {/* Left: Mobile hamburger, Breadcrumb & Command Search */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden grid size-10 shrink-0 place-items-center rounded-md text-on-surface-variant hover:bg-surface-container cursor-pointer"
          aria-label="Mở menu"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <nav
          aria-label="Vị trí hiện tại"
          className="flex items-center gap-1.5 text-on-surface-variant text-xs sm:text-sm min-w-0"
        >
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('dashboard')}
            className="hidden md:block hover:text-on-surface cursor-pointer transition-colors font-medium shrink-0"
          >
            {isSuperAdmin ? 'Hệ thống' : 'Vận hành'}
          </button>
          <ChevronRight className="hidden md:block w-3.5 h-3.5 text-outline shrink-0" aria-hidden="true" />
          <span aria-current="page" className="text-on-surface font-semibold truncate">
            <span className="hidden sm:inline">{screenTitle}</span>
            <span className="sm:hidden">{isSuperAdmin ? 'Quản trị' : 'Vận hành'}</span>
          </span>
        </nav>

      </div>

      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <button type="button" onClick={onOpenSearch} aria-label="Tìm nhanh"
          className="inline-flex size-9 lg:w-44 items-center justify-center lg:justify-start gap-2 lg:px-2.5 rounded-md text-sm text-on-surface-variant lg:border lg:border-outline-variant hover:bg-surface-container-low cursor-pointer"
        >
          <Search className="size-4 shrink-0" aria-hidden="true" />
          <span className="hidden lg:inline">Tìm nhanh</span>
          <kbd className="hidden lg:inline ml-auto text-[11px] text-on-surface-variant">Ctrl K</kbd>
        </button>

        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Chuyển giao diện Sáng' : 'Chuyển giao diện Tối'}
            aria-label={theme === 'dark' ? 'Chuyển giao diện Sáng' : 'Chuyển giao diện Tối'}
            className="size-9 rounded-md hover:bg-surface-container-low text-on-surface inline-grid place-items-center cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-tertiary" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-primary" aria-hidden="true" />
            )}
          </button>
        )}

        {/* Live Activity Bell */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={handleToggleNotifications}
            className="h-9 w-9 rounded-xl border border-outline-variant bg-surface-container-lowest hover:bg-surface-container text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center transition-colors cursor-pointer"
            type="button"
            aria-label="Hoạt động gần đây"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
          </button>

          {showNotifications && (
            <div className="fixed inset-x-3 top-14 w-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 rounded-2xl bg-surface shadow-xl border border-outline-variant z-50 p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-outline-variant">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-on-surface">
                    Hoạt động mới nhất
                  </span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-secondary-container text-on-secondary-container font-bold">
                    Live DB
                  </span>
                </div>
                <button
                  type="button"
                  onClick={fetchActivities}
                  disabled={loadingNotifs}
                  aria-label="Làm mới hoạt động"
                  className="p-1 rounded-lg text-on-surface-variant hover:bg-surface-container cursor-pointer disabled:opacity-40"
                >
                  <RefreshCw
                    className={cn('w-3.5 h-3.5', loadingNotifs && 'animate-spin')}
                    aria-hidden="true"
                  />
                </button>
              </div>

              {loadingNotifs ? (
                <div className="py-6 text-center text-xs text-on-surface-variant">
                  Đang tải hoạt động...
                </div>
              ) : activities.length === 0 ? (
                <div className="py-6 text-center text-xs text-on-surface-variant">
                  Chưa có sự kiện mới trong hệ thống.
                </div>
              ) : (
                <div className="flex flex-col divide-y divide-outline-variant/60 max-h-72 overflow-y-auto">
                  {activities.map((n, idx) => (
                    <div
                      key={n.id || idx}
                      className="py-2 px-1.5 flex flex-col gap-0.5 hover:bg-surface-container-low rounded-lg transition-colors"
                    >
                      <span className="text-xs font-semibold text-on-surface">
                        {n.action} {n.target ? `• ${n.target}` : ''}
                      </span>
                      <span className="text-[11px] text-on-surface-variant font-mono">
                        {n.user} • {n.time}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowNotifications(false)}
                className="w-full text-center py-1.5 text-xs font-semibold text-primary hover:bg-surface-container-low rounded-xl cursor-pointer"
              >
                Đóng
              </button>
            </div>
          )}
        </div>

        {/* Profile Pill & Dropdown */}
        <div className="relative" ref={profileRef}>
          <button
            onClick={() => setShowProfileMenu((v) => !v)}
            className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-xl border border-transparent hover:border-outline-variant hover:bg-surface-container-low transition-colors cursor-pointer"
            type="button"
          >
            <AvatarBadge
              name={displayName}
              src={currentUser?.avatar}
              hasCustomAvatar={currentUser?.hasCustomAvatar}
              size="md"
            />
            <div className="hidden sm:flex flex-col text-left">
              <span className="text-xs font-semibold text-on-surface leading-tight max-w-[140px] truncate">
                {displayName}
              </span>
              <span className="text-[11px] text-on-surface-variant leading-tight">
                {getRoleDisplayLabel(userRole)}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-on-surface-variant" aria-hidden="true" />
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-surface shadow-xl border border-outline-variant z-50 p-2 flex flex-col gap-1">
              <div className="p-2.5 border-b border-outline-variant">
                <div className="flex items-center gap-2.5">
                  <AvatarBadge
                    name={displayName}
                    src={currentUser?.avatar}
                    hasCustomAvatar={currentUser?.hasCustomAvatar}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-xs text-on-surface truncate">
                      {displayName}
                    </p>
                    <p className="text-[11px] text-on-surface-variant truncate">
                      {displayEmail}
                    </p>
                  </div>
                </div>
                <span className="inline-block mt-2 px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold">
                  Vai trò: {getRoleDisplayLabel(userRole)}
                </span>
              </div>

              {isSuperAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      if (onNavigate) onNavigate('system-settings');
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-on-surface hover:bg-surface-container-low rounded-xl transition-colors text-left cursor-pointer"
                  >
                    <SlidersHorizontal className="w-4 h-4 text-primary" aria-hidden="true" />
                    <span>Cấu hình hệ thống</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      if (onNavigate) onNavigate('system-logs');
                    }}
                    className="flex items-center gap-2 px-2.5 py-2 text-xs font-medium text-on-surface hover:bg-surface-container-low rounded-xl transition-colors text-left cursor-pointer"
                  >
                    <ScrollText className="w-4 h-4 text-primary" aria-hidden="true" />
                    <span>Nhật ký kiểm toán</span>
                  </button>
                </>
              )}

              <div className={cn(isSuperAdmin && 'border-t border-outline-variant pt-1')}>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    if (onLogout) onLogout();
                  }}
                  className="flex items-center gap-2 w-full px-2.5 py-2 text-xs font-semibold text-error hover:bg-error-container/50 rounded-xl transition-colors text-left cursor-pointer"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                  <span>Đăng xuất phiên</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
