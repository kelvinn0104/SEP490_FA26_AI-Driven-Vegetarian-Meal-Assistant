import React, { useState, useEffect } from 'react';
import {
  BadgeCheck,
  ClipboardCheck,
  Clock,
  LayoutGrid,
  ScrollText,
  Search,
  Shapes,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { usersApi, categoriesApi, moderationApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { AvatarBadge, StatusPill, renderIcon } from '../admin/AdminPrimitives';
import { normalizeModerationItem } from '../../utils/adminHelpers';

export const SearchModal = ({ isOpen, onClose, onNavigate }) => {
  const { isSuperAdmin, hasPermission } = useAuth();
  const canReadUsers = isSuperAdmin || hasPermission('usr_read');
  const canModerate =
    !isSuperAdmin && ( hasPermission('content_approve') || hasPermission('content_delete'));
  const canReadNutri = !isSuperAdmin && hasPermission('nutri_read');

  const [query, setQuery] = useState('');
  const [users, setUsers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [moderation, setModeration] = useState([]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const loadRealData = async () => {
      const [usersRes, catsRes, modRes] = await Promise.allSettled([
        canReadUsers ? usersApi.getUsers() : Promise.resolve([]),
        canReadNutri ? categoriesApi.getCategories() : Promise.resolve([]),
        canModerate ? moderationApi.getPending() : Promise.resolve([]),
      ]);

      if (usersRes.status === 'fulfilled' && Array.isArray(usersRes.value)) {
        setUsers(usersRes.value);
      }
      if (catsRes.status === 'fulfilled' && Array.isArray(catsRes.value)) {
        setCategories(catsRes.value);
      }
      if (modRes.status === 'fulfilled' && Array.isArray(modRes.value)) {
        setModeration(modRes.value.map(normalizeModerationItem));
      }
    };

    loadRealData();
  }, [isOpen, canReadUsers, canReadNutri, canModerate]);

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();

  const filteredUsers = q
    ? users.filter(
        (u) =>
          (u.name || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q)
      )
    : [];

  const filteredCategories = q
    ? categories.filter(
        (c) =>
          (c.name || '').toLowerCase().includes(q) ||
          (c.description || '').toLowerCase().includes(q)
      )
    : [];

  const filteredModeration = q
    ? moderation.filter(
        (m) =>
          (m.title || '').toLowerCase().includes(q) ||
          (m.content || '').toLowerCase().includes(q)
      )
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-20 px-4 bg-[#111a15]/55 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onClose) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tìm kiếm nhanh quản trị"
        className="w-full max-w-2xl bg-surface rounded-2xl shadow-2xl border border-outline-variant overflow-hidden animate-fade-up"
      >
        <div className="flex items-center px-4 py-3.5 border-b border-outline-variant bg-surface-container-low/50 gap-3">
          <Search className="w-5 h-5 text-outline shrink-0" aria-hidden="true" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm kiếm danh mục, tài khoản, bài chờ kiểm duyệt..."
            className="w-full bg-transparent text-sm sm:text-base text-on-surface placeholder:text-outline focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:bg-surface-container text-[11px] font-mono font-semibold cursor-pointer"
          >
            ESC
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          {!q && (
            <div>
              <p className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider px-2.5 mb-2">
                Điều hướng nhanh
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('dashboard');
                    onClose();
                  }}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl border border-transparent hover:border-outline-variant hover:bg-surface-container-low text-left transition-colors cursor-pointer"
                >
                  <LayoutGrid className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold text-on-surface">
                    Bảng điều khiển tổng quan
                  </span>
                </button>

                {isSuperAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('mod-management');
                        onClose();
                      }}
                      className="flex items-center gap-2.5 p-2.5 rounded-xl border border-transparent hover:border-outline-variant hover:bg-surface-container-low text-left transition-colors cursor-pointer"
                    >
                      <BadgeCheck className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-on-surface">
                        Điều phối viên (Mod)
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('system-settings');
                        onClose();
                      }}
                      className="flex items-center gap-2.5 p-2.5 rounded-xl border border-transparent hover:border-outline-variant hover:bg-surface-container-low text-left transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-on-surface">
                        Cấu hình Hệ thống
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('system-logs');
                        onClose();
                      }}
                      className="flex items-center gap-2.5 p-2.5 rounded-xl border border-transparent hover:border-outline-variant hover:bg-surface-container-low text-left transition-colors cursor-pointer"
                    >
                      <ScrollText className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-on-surface">
                        Nhật ký Kiểm toán
                      </span>
                    </button>
                  </>
                )}

                {canReadUsers && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('user-management');
                      onClose();
                    }}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl border border-transparent hover:border-outline-variant hover:bg-surface-container-low text-left transition-colors cursor-pointer"
                  >
                    <Users className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold text-on-surface">
                      Quản lý tài khoản ({users.length})
                    </span>
                  </button>
                )}

                {canModerate && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('content-moderation');
                      onClose();
                    }}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl border border-transparent hover:border-outline-variant hover:bg-surface-container-low text-left transition-colors cursor-pointer"
                  >
                    <ClipboardCheck className="w-4 h-4 text-tertiary shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold text-on-surface">
                      Kiểm duyệt nội dung ({moderation.length})
                    </span>
                  </button>
                )}

                {canReadNutri && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate('category-management');
                      onClose();
                    }}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl border border-transparent hover:border-outline-variant hover:bg-surface-container-low text-left transition-colors cursor-pointer"
                  >
                    <Shapes className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold text-on-surface">
                      Danh mục dinh dưỡng ({categories.length})
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}

          {filteredCategories.length > 0 && (
            <div>
              <p className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider px-2.5 mb-1.5">
                Danh mục món chay ({filteredCategories.length})
              </p>
              <div className="space-y-1">
                {filteredCategories.slice(0, 5).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      onNavigate('category-management');
                      onClose();
                    }}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-surface-container-low cursor-pointer transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-center text-primary shrink-0">
                        {renderIcon(cat.icon || 'restaurant', { className: 'w-4 h-4' })}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface truncate">{cat.name}</p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {cat.description}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-mono text-primary font-semibold shrink-0 tabular-nums">
                      {cat.recipeCount ?? 0} món
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {canReadUsers && filteredUsers.length > 0 && (
            <div>
              <p className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider px-2.5 mb-1.5">
                Tài khoản ({filteredUsers.length})
              </p>
              <div className="space-y-1">
                {filteredUsers.slice(0, 5).map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => {
                      onNavigate(
                        user.role === 'Mod' && isSuperAdmin
                          ? 'mod-management'
                          : 'user-management'
                      );
                      onClose();
                    }}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-surface-container-low cursor-pointer transition-colors text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AvatarBadge
                        name={user.name || user.displayName || user.email}
                        src={user.avatar}
                        hasCustomAvatar={user.hasCustomAvatar}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface truncate">{user.name}</p>
                        <p className="text-[11px] text-on-surface-variant truncate">{user.email}</p>
                      </div>
                    </div>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-surface-container font-mono font-bold text-on-surface shrink-0">
                      {user.role}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {canModerate && filteredModeration.length > 0 && (
            <div>
              <p className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider px-2.5 mb-1.5">
                Mục chờ kiểm duyệt ({filteredModeration.length})
              </p>
              <div className="space-y-1">
                {filteredModeration.slice(0, 5).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate('content-moderation');
                      onClose();
                    }}
                    className="w-full flex items-center justify-between p-2.5 rounded-xl hover:bg-surface-container-low cursor-pointer transition-colors text-left gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Clock className="w-4 h-4 text-tertiary shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface truncate">{item.title}</p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {item.content}
                        </p>
                      </div>
                    </div>
                    <StatusPill status="pending" size="xs" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {q &&
            filteredUsers.length === 0 &&
            filteredCategories.length === 0 &&
            filteredModeration.length === 0 && (
              <div className="py-8 text-center text-on-surface-variant text-xs">
                Không tìm thấy kết quả phù hợp cho &quot;{query}&quot;
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
