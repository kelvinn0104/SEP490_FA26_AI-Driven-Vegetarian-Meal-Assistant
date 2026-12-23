import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bell,
  CheckCheck,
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
import { dashboardApi, getRoleDisplayLabel, notificationService, recipesApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { AvatarBadge } from '../admin/AdminPrimitives';
import { cn } from '../../utils/adminHelpers';

function extractQuotedTitle(text) {
  const m = text.match(/"([^"]+)"/);
  return m ? m[1].replace(/…$/, '').trim() : null;
}

function localizeNotificationContent(text) {
  return String(text || '')
    .replace(/rủi ro\s+high\b/gi, 'rủi ro cao')
    .replace(/rủi ro\s+medium\b/gi, 'rủi ro trung bình')
    .replace(/rủi ro\s+low\b/gi, 'rủi ro thấp')
    .replace(/ưu tiên\s+high\b/gi, 'ưu tiên cao')
    .replace(/ưu tiên\s+medium\b/gi, 'ưu tiên trung bình')
    .replace(/ưu tiên\s+low\b/gi, 'ưu tiên thấp');
}

function classifyModNotification(notif) {
  const text = localizeNotificationContent(notif?.content);
  const lower = text.toLowerCase();
  if (lower.startsWith('bài viết')) {
    const idMatch = text.match(/#(\d+)/);
    const itemId = idMatch ? `mod-${idMatch[1]}` : extractQuotedTitle(text);
    return {
      label: 'Kiểm duyệt',
      screen: 'content-moderation',
      navData: itemId ? { itemId } : null,
      urgent: lower.includes('rủi ro cao'),
    };
  }
  if (lower.startsWith('công thức')) {
    const idMatch = text.match(/#r?(\d+)/i);
    const itemId = idMatch ? `r${idMatch[1]}` : extractQuotedTitle(text);
    return {
      label: 'Công thức',
      screen: 'recipe-management',
      navData: itemId ? { itemId } : null,
      urgent: false,
    };
  }
  if (lower.startsWith('báo cáo') || lower.startsWith('nội dung (')) {
    return {
      label: 'Báo cáo',
      screen: 'feedback-management',
      navData: null,
      urgent: lower.includes('tự động ẩn') || lower.includes('ưu tiên cao'),
    };
  }
  if (lower.startsWith('sản phẩm')) {
    return {
      label: 'Thẩm định nhãn',
      screen: 'product-scanner',
      navData: { filter: 'queue' },
      urgent: lower.includes('nghi ngờ'),
    };
  }
  if (lower.startsWith('phản hồi ai')) {
    return { label: 'Phản hồi AI', screen: 'feedback-management', navData: null, urgent: false };
  }
  if (lower.startsWith('check-in') || lower.includes('thử thách')) {
    return {
      label: 'Thử thách',
      screen: 'challenge-management',
      navData: { filter: 'checkins' },
      urgent: false,
    };
  }
  return { label: 'Hệ thống', screen: null, navData: null, urgent: false };
}

function formatNotifTime(value) {
  if (!value) return '';
  const raw = String(value).trim();
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(raw)
    ? raw.replace(' ', 'T') + '+07:00'
    : raw;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return raw;
  const diffMin = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays} ngày trước`;
  return date.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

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
  pendingCount = 0,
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
  const [modNotifications, setModNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [markingAll, setMarkingAll] = useState(false);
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

  const fetchUnreadCount = useCallback(async () => {
    if (isSuperAdmin) return;
    try {
      const count = await notificationService.getUnreadCount();
      setUnreadCount(Number(count) || 0);
    } catch {
      // ignore transient errors
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (isSuperAdmin) return;
    fetchUnreadCount();
    const timer = window.setInterval(fetchUnreadCount, 60000);
    return () => window.clearInterval(timer);
  }, [isSuperAdmin, fetchUnreadCount]);

  const fetchBellData = useCallback(async () => {
    try {
      setLoadingNotifs(true);
      if (isSuperAdmin) {
        const data = await dashboardApi.getActivities();
        setActivities(Array.isArray(data) ? data.slice(0, 6) : []);
      } else {
        const [res, count, pendingRecs] = await Promise.all([
          notificationService.getNotifications(false, 1, 15),
          notificationService.getUnreadCount(),
          recipesApi.getRecipes({ status: 'pending_verification' }).catch(() => []),
        ]);
        const dbItems = Array.isArray(res) ? res : (Array.isArray(res?.items) ? res.items : []);
        const recipesOnly = Array.isArray(pendingRecs) ? pendingRecs : [];
        const existingRecipeText = dbItems
          .map((item) => String(item?.content || '').toLowerCase())
          .join('\n');
        const syntheticRecipes = recipesOnly
          .filter((rec) => {
            const idToken = `#${String(rec.id || '').toLowerCase()}`;
            const titleToken = `"${String(rec.title || '').toLowerCase()}"`;
            return !existingRecipeText.includes(idToken) && !existingRecipeText.includes(titleToken);
          })
          .map((rec) => ({
            id: `pending-recipe-${rec.id}`,
            _synthetic: true,
            type: 'system',
            content: `Công thức #${rec.id} mới chờ duyệt: "${rec.title}".`,
            isRead: false,
            createdAt: rec.publishedAt || rec.createdAt || null,
          }));
        setModNotifications([...syntheticRecipes, ...dbItems]);
        setUnreadCount(Number(count) || 0);
      }
    } catch {
      if (isSuperAdmin) setActivities([]);
      else setModNotifications([]);
    } finally {
      setLoadingNotifs(false);
    }
  }, [isSuperAdmin]);

  const handleToggleNotifications = () => {
    const next = !showNotifications;
    setShowNotifications(next);
    if (next) {
      fetchBellData();
    }
  };

  const handleClickModNotification = async (notif) => {
    const meta = classifyModNotification(notif);
    if (!notif.isRead && notif.id && !notif._synthetic) {
      setModNotifications((prev) =>
        prev.map((item) => (item.id === notif.id ? { ...item, isRead: true } : item))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      try {
        await notificationService.markAsRead(notif.id);
      } catch {
        // revert not needed; next refresh syncs state
      }
    }
    setShowNotifications(false);
    if (meta.screen && onNavigate) {
      onNavigate(meta.screen, meta.navData);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount <= 0) return;
    try {
      setMarkingAll(true);
      await notificationService.markAllAsRead();
      setModNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    } finally {
      setMarkingAll(false);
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

        {/* Notification / Live Activity Bell */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={handleToggleNotifications}
            className="relative h-9 w-9 rounded-xl border border-outline-variant bg-surface-container-lowest hover:bg-surface-container text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center transition-colors cursor-pointer"
            type="button"
            aria-label={isSuperAdmin ? 'Hoạt động gần đây' : 'Thông báo kiểm duyệt'}
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            {!isSuperAdmin && unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-error text-on-error text-[10px] font-bold flex items-center justify-center leading-none">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="fixed inset-x-3 top-14 w-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 rounded-2xl bg-surface shadow-xl border border-outline-variant z-50 p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-outline-variant gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-sm text-on-surface truncate">
                    {isSuperAdmin ? 'Hoạt động mới nhất' : 'Thông báo công việc'}
                  </span>
                  {isSuperAdmin ? (
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-secondary-container text-on-secondary-container font-bold shrink-0">
                      Live DB
                    </span>
                  ) : (
                    unreadCount > 0 && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-error/15 text-error font-bold shrink-0">
                        {unreadCount} chưa đọc
                      </span>
                    )
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!isSuperAdmin && unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      disabled={markingAll}
                      title="Đánh dấu tất cả đã đọc"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-primary hover:bg-surface-container cursor-pointer disabled:opacity-40"
                    >
                      <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Đọc tất cả</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={fetchBellData}
                    disabled={loadingNotifs}
                    aria-label="Làm mới thông báo"
                    className="p-1 rounded-lg text-on-surface-variant hover:bg-surface-container cursor-pointer disabled:opacity-40"
                  >
                    <RefreshCw
                      className={cn('w-3.5 h-3.5', loadingNotifs && 'animate-spin')}
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>

              {loadingNotifs ? (
                <div className="py-6 text-center text-xs text-on-surface-variant">
                  {isSuperAdmin ? 'Đang tải hoạt động...' : 'Đang tải thông báo...'}
                </div>
              ) : isSuperAdmin ? (
                activities.length === 0 ? (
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
                )
              ) : modNotifications.length === 0 ? (
                <div className="py-6 text-center text-xs text-on-surface-variant">
                  Chưa có thông báo công việc mới.
                </div>
              ) : (
                <div className="flex flex-col divide-y divide-outline-variant/60 max-h-80 overflow-y-auto">
                  {modNotifications.map((n) => {
                    const meta = classifyModNotification(n);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => handleClickModNotification(n)}
                        className={cn(
                          'w-full text-left py-2.5 px-2 flex flex-col gap-1 hover:bg-surface-container-low rounded-lg transition-colors cursor-pointer',
                          !n.isRead && 'bg-primary/5'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              'text-[10px] font-bold px-1.5 py-0.5 rounded',
                              meta.urgent
                                ? 'bg-error/15 text-error'
                                : 'bg-secondary-container text-on-secondary-container'
                            )}
                          >
                            {meta.label}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-on-surface-variant font-mono">
                              {formatNotifTime(n.createdAt)}
                            </span>
                            {!n.isRead && (
                              <span
                                className="w-2 h-2 rounded-full bg-primary shrink-0"
                                aria-label="Chưa đọc"
                              />
                            )}
                          </div>
                        </div>
                        <span
                          className={cn(
                            'text-xs leading-snug text-on-surface',
                            !n.isRead ? 'font-semibold' : 'font-normal text-on-surface-variant'
                          )}
                        >
                          {localizeNotificationContent(n.content)}
                        </span>
                      </button>
                    );
                  })}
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
