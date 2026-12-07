import React, { useEffect, useMemo } from 'react';
import {
  Award,
  BadgeCheck,
  BookOpen,
  ClipboardCheck,
  Cpu,
  FlaskConical,
  Gift,
  HelpCircle,
  LayoutGrid,
  Leaf,
  LineChart,
  Megaphone,
  MessageSquareWarning,
  PanelLeftClose,
  PanelLeftOpen,
  ScanLine,
  ScrollText,
  Shapes,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../utils/adminHelpers';

const NAV_ICONS = {
  dashboard: LayoutGrid,
  'ai-model-monitoring': Cpu,
  'user-management': Users,
  'mod-management': BadgeCheck,
  'role-management': ShieldCheck,
  'system-settings': SlidersHorizontal,
  'system-logs': ScrollText,
  'content-moderation': ClipboardCheck,
  'feedback-management': MessageSquareWarning,
  'recipe-management': BookOpen,
  'ingredient-management': FlaskConical,
  'category-management': Shapes,
  'nutrition-analytics': LineChart,
  'challenge-management': Award,
  'product-scanner': ScanLine,
  'broadcast-notification': Megaphone,
  'reward-management': Gift,
};

export const Sidebar = ({
  currentScreen,
  onNavigate,
  pendingCount = 0,
  isOpenMobile = false,
  onCloseMobile,
  onOpenDocModal,
  collapsed = false,
  onToggleCollapse,
}) => {
  const { isSuperAdmin, hasPermission } = useAuth();

  useEffect(() => {
    if (!isOpenMobile) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape' && onCloseMobile) onCloseMobile();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpenMobile, onCloseMobile]);

  const sections = useMemo(() => {
    if (isSuperAdmin) {
      return [
        {
          title: 'Hệ thống',
          items: [
            { id: 'dashboard', label: 'Tổng quan' },
            { id: 'ai-model-monitoring', label: 'Giám sát AI' },
            { id: 'system-logs', label: 'Nhật ký hệ thống' },
            { id: 'system-settings', label: 'Cấu hình' },
          ],
        },
        {
          title: 'Truy cập',
          items: [
            { id: 'user-management', label: 'Tài khoản' },
            { id: 'mod-management', label: 'Moderator' },
            { id: 'role-management', label: 'Vai trò và quyền' },
          ],
        },
        {
          title: 'Giám sát nội dung',
          items: [
            { id: 'content-moderation', label: 'Kiểm duyệt', badge: pendingCount },
            { id: 'feedback-management', label: 'Phản hồi và báo cáo' },
            { id: 'recipe-management', label: 'Kho công thức' },
            { id: 'ingredient-management', label: 'Nguyên liệu' },
            { id: 'category-management', label: 'Danh mục' },
            { id: 'nutrition-analytics', label: 'Thống kê dinh dưỡng' },
          ],
        },
        {
          title: 'Giám sát dịch vụ',
          items: [
            { id: 'challenge-management', label: 'Thử thách' },
            { id: 'product-scanner', label: 'Thẩm định nhãn' },
            { id: 'broadcast-notification', label: 'Thông báo' },
            { id: 'reward-management', label: 'Phần thưởng' },
          ],
        },
      ];
    }

    const canModerate = hasPermission('content_approve') || hasPermission('content_delete');
    const canNutri = hasPermission('nutri_read');
    const canOps = hasPermission('ops_manage');
    const canReadUsers = hasPermission('usr_read');

    const modSections = [
      {
        title: 'Công việc',
        items: [
          ...(canModerate
            ? [
                { id: 'content-moderation', label: 'Kiểm duyệt', badge: pendingCount },
                { id: 'feedback-management', label: 'Phản hồi và báo cáo' },
              ]
            : []),
          { id: 'dashboard', label: 'Tổng quan' },
        ],
      },
    ];

    if (canNutri) {
      modSections.push({
        title: 'Dinh dưỡng',
        items: [
          { id: 'recipe-management', label: 'Kho công thức' },
          { id: 'ingredient-management', label: 'Nguyên liệu' },
          { id: 'category-management', label: 'Danh mục' },
          { id: 'nutrition-analytics', label: 'Thống kê dinh dưỡng' },
        ],
      });
    }

    if (canOps) {
      modSections.push({
        title: 'Dịch vụ',
        items: [
          { id: 'challenge-management', label: 'Thử thách' },
          { id: 'product-scanner', label: 'Thẩm định nhãn' },
          { id: 'broadcast-notification', label: 'Thông báo' },
          { id: 'reward-management', label: 'Phần thưởng' },
        ],
      });
    }

    modSections.push({
      title: 'Tra cứu',
      items: [
        ...(canReadUsers ? [{ id: 'user-management', label: 'Tài khoản' }] : []),
        { id: 'ai-model-monitoring', label: 'Giám sát AI' },
      ],
    });

    return modSections;
  }, [isSuperAdmin, hasPermission, pendingCount]);

  const handleItemClick = (screen) => {
    onNavigate(screen);
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <>
      {isOpenMobile && (
        <div
          className="fixed inset-0 bg-[#111a15]/50 backdrop-blur-[2px] z-40 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          'va-sidebar fixed inset-y-0 left-0 border-r border-outline-variant z-50 flex flex-col justify-between motion-safe:transition-transform motion-safe:duration-150',
          isOpenMobile ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Brand Header */}
        <div className={cn('va-sidebar-brand px-3 flex items-center justify-between gap-1 border-b border-outline-variant shrink-0', collapsed && 'lg:px-1.5')}>
          <button
            type="button"
            onClick={() => handleItemClick('dashboard')}
            aria-label="VeggieAI, tổng quan"
            className="flex items-center gap-2.5 min-w-0 cursor-pointer text-left"
          >
            <div className="size-8 rounded-md bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Leaf className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className={cn('min-w-0', collapsed && 'lg:hidden')}>
              <span className="font-semibold text-sm text-on-surface tracking-tight block leading-none">
                VeggieAI
              </span>
              <span className="text-[11px] text-on-surface-variant">
                {isSuperAdmin ? 'Quản trị' : 'Vận hành'}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
                aria-label={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
                className="hidden lg:inline-flex p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface cursor-pointer"
              >
                {collapsed ? (
                  <PanelLeftOpen className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Đóng menu"
              className="lg:hidden p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Navigation Sections */}
        <div className="flex-1 overflow-y-auto px-2 py-3 space-y-4">
          {sections.map((section) => (
            <div key={section.title} className="space-y-1">
              <div
                className={cn(
                  'px-2.5 py-1 flex items-center justify-between gap-2',
                  collapsed && 'lg:hidden'
                )}
              >
                <span className="text-[11px] font-semibold text-on-surface-variant truncate">
                  {section.title}
                </span>
              </div>

              <nav className="flex flex-col gap-0.5" aria-label={section.title}>
                {section.items.map((item) => {
                  const isActive = currentScreen === item.id;
                  const IconComp = NAV_ICONS[item.id] || Leaf;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={collapsed ? item.label : undefined}
                      onClick={() => handleItemClick(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      aria-label={item.badge > 0 ? `${item.label}, ${item.badge} mục chờ` : item.label}
                      className={cn(
                        'va-nav-item relative flex items-center justify-between gap-1 px-2.5 min-h-8 rounded-md text-[13px] transition-colors text-left cursor-pointer',
                        collapsed && 'lg:justify-center lg:px-0',
                        isActive
                          ? 'font-semibold'
                          : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface font-medium'
                      )}
                    >
                      <div className={cn('flex items-center gap-2.5 min-w-0', collapsed && 'lg:gap-0')}>
                        <IconComp
                          className={cn(
                            'size-4 shrink-0',
                            isActive ? 'text-primary' : 'text-on-surface-variant'
                          )}
                          aria-hidden="true"
                        />
                        <span className={cn('truncate', collapsed && 'lg:hidden')}>
                          {item.label}
                        </span>
                      </div>

                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded bg-[var(--va-warn-bg)] text-[var(--va-warn)] text-[11px] font-semibold shrink-0 tabular-nums',
                            collapsed && 'lg:absolute lg:top-1 lg:right-1 lg:px-1 lg:text-[9px]'
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          ))}
        </div>

        {/* Bottom Role & Help Footer */}
        <div className="p-2 border-t border-outline-variant shrink-0">
          <button
            type="button"
            onClick={onOpenDocModal}
            aria-label="Tài liệu vận hành"
            title={collapsed ? 'Tài liệu vận hành' : undefined}
            className={cn(
              'w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-on-surface-variant text-xs font-medium hover:bg-surface-container hover:text-on-surface transition-colors text-left cursor-pointer',
              collapsed && 'lg:justify-center lg:px-0'
            )}
          >
            <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className={cn(collapsed && 'lg:hidden')}>Tài liệu vận hành</span>
          </button>
        </div>
      </aside>
    </>
  );
};
