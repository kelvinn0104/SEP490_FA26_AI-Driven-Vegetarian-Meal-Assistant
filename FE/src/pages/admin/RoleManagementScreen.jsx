import { staffSearch } from '../../utils/staffInput';
import { useState, useEffect, useCallback } from 'react';
import { Check, Lock, RefreshCw, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { rolesApi, normalizeRole } from '../../api';
import {
  AdminPageHeader,
  ApiErrorBanner,
  EmptyState,
  LoadingSkeleton,
  Modal,
  StatusPill,
  ToastBanner,
  renderIcon,
} from '../../components/admin/AdminPrimitives';
import { cn, formatVnNumber } from '../../utils/adminHelpers';

const LOCKED_FOR_MOD = new Set(['usr_role', 'sys_log', 'sys_ai']);

export const RoleManagementScreen = () => {
  const [roles, setRoles] = useState([]);
  const [permissionsList, setPermissionsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);

  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [permissionSearch, setPermissionSearch] = useState('');
  const [formPerms, setFormPerms] = useState(new Set());

  const fetchRolesData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [fetchedRoles, fetchedPerms] = await Promise.all([
        rolesApi.getRoles(),
        rolesApi.getPermissions(),
      ]);
      setRoles(Array.isArray(fetchedRoles) ? fetchedRoles : []);
      setPermissionsList(Array.isArray(fetchedPerms) ? fetchedPerms : []);
    } catch (err) {
      setError(err.message || 'Chưa tải được vai trò và quyền truy cập.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRolesData();
  }, [fetchRolesData]);

  const handleOpenModal = (role) => {
    setPermissionSearch('');
    setEditingRole(role);
    setFormName(role.name || '');
    setFormDesc(role.description || '');
    setFormPerms(new Set(Array.isArray(role.permissions) ? role.permissions : []));
    setModalError('');
    setIsModalOpen(true);
  };

  const editingNormalizedRole = editingRole ? normalizeRole(editingRole.id) : null;
  const isEditingMod = editingNormalizedRole === 'Mod';
  const isEditingSuperAdmin = editingNormalizedRole === 'SuperAdmin';

  const handleTogglePermission = (permId) => {
    if (!editingRole || !isEditingMod) return;
    if (LOCKED_FOR_MOD.has(permId)) return;
    setFormPerms((prev) => {
      const next = new Set(prev);
      if (next.has(permId)) next.delete(permId);
      else next.add(permId);
      return next;
    });
  };

  const previous = new Set(editingRole?.permissions || []);
  const changes = [...formPerms].filter(id => !previous.has(id)).length + [...previous].filter(id => !formPerms.has(id)).length;
  const hasEdits = formName.trim() !== (editingRole?.name || '') ||
    formDesc.trim() !== (editingRole?.description || '') || changes > 0;
  const handleSave = async (e) => {
    e?.preventDefault();
    if (!editingRole || !isEditingMod || saving || !hasEdits) return;
    if (!formName.trim()) {
      setModalError('Tên hiển thị vai trò không được để trống.');
      return;
    }

    try {
      setSaving(true);
      setModalError('');
      const sanitizedPerms = Array.from(formPerms).filter((p) => !LOCKED_FOR_MOD.has(p));
      const saved = await rolesApi.saveRole(
        {
          name: formName.trim(),
          description: formDesc.trim(),
          permissions: sanitizedPerms,
        },
        editingRole.id
      );
      if (saved) {
        setRoles((prev) => prev.map((r) => (r.id === editingRole.id ? saved : r)));
      } else {
        await fetchRolesData();
      }
      setIsModalOpen(false);
      setToast({
        message: `Đã cập nhật phân quyền cho vai trò ${formName.trim()}.`,
        tone: 'success',
      });
    } catch (err) {
      setModalError(err.message || 'Lưu phân quyền thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const getThemeClasses = (theme, normRole) => {
    if (theme === 'error' || normRole === 'SuperAdmin') {
      return 'bg-error-container text-error border-error/20';
    }
    if (theme === 'primary' || normRole === 'Mod') {
      return 'bg-secondary-container text-primary border-outline-variant';
    }
    return 'bg-surface-container-low text-on-surface-variant border-outline-variant';
  };

  const match = staffSearch(permissionSearch);
  const visiblePermissions = permissionsList.filter(p => match(p.id, p.group, p.label));
  const permissionGroups = Array.from(
    new Set(visiblePermissions.map((p) => p.group || 'Chung'))
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Vai trò và quyền"
        subtitle="Chỉ có thể chỉnh quyền của Moderator."
        actions={
          <button
            type="button"
            onClick={fetchRolesData}
            disabled={loading}
            className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Làm mới</span>
          </button>
        }
      />

      {toast && (
        <ToastBanner
          message={toast.message}
          tone={toast.tone}
          onClose={() => setToast(null)}
        />
      )}

      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchRolesData} />

      {loading ? (
        <LoadingSkeleton rows={3} variant="table" />
      ) : roles.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-outline-variant p-6">
          <EmptyState
            icon={<ShieldCheck className="w-6 h-6 text-primary" />}
            title="Chưa có vai trò nào được khởi tạo"
            description="Tải lại danh sách để kiểm tra."
          />
        </div>
      ) : (
        <div className="space-y-3">
          {roles.map((role) => {
            const normRole = normalizeRole(role.id);
            const isRoleSuperAdmin = normRole === 'SuperAdmin';
            const isRoleMod = normRole === 'Mod';

            return (
              <div
                key={role.id}
                className="va-surface flex flex-col justify-between gap-3 p-4 lg:flex-row lg:items-center"
              >
                <div className="flex items-start gap-4 flex-1 min-w-0">
                  <div
                    className={cn(
                      'w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0',
                      getThemeClasses(role.theme, normRole)
                    )}
                  >
                    {renderIcon(role.icon || 'shield_person', { className: 'w-6 h-6' })}
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-on-surface">{role.name}</h3>
                      <span className="px-2 py-0.5 rounded-lg bg-surface-container-low border border-outline-variant font-mono text-[11px] font-semibold text-primary">
                        {role.id} ({normRole})
                      </span>
                      {role.isSystem && (
                        <StatusPill status="active" label="Vai trò hệ thống" size="xs" dot={false} />
                      )}
                    </div>
                    <p className="text-sm text-on-surface-variant leading-relaxed">
                      {role.description}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between lg:justify-end gap-6 lg:pl-6 lg:border-l lg:border-outline-variant">
                  <div className="flex items-center gap-8">
                    <div className="space-y-1">
                      <span className="block text-[10px] text-on-surface-variant font-semibold uppercase tracking-wider">
                        Số tài khoản
                      </span>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-on-surface font-mono tabular-nums">
                        <Users className="w-4 h-4 text-primary" aria-hidden="true" />
                        <span>{formatVnNumber(role.userCount || 0)}</span>
                      </div>
                    </div>

                    <div className="space-y-1 min-w-[115px]">
                      <span className="block text-[10px] text-on-surface-variant font-semibold uppercase tracking-wider">
                        Quyền cấp phép
                      </span>
                      <div className="flex items-center gap-1.5 text-sm font-bold text-on-surface">
                        <UserCheck className="w-4 h-4 text-primary" aria-hidden="true" />
                        <span>
                          {isRoleSuperAdmin
                            ? 'Toàn quyền'
                            : `${(role.permissions || []).length} quyền`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenModal(role)}
                    className={cn(
                      'h-9 px-4 rounded-xl text-xs font-semibold transition-colors cursor-pointer shrink-0',
                      isRoleMod
                        ? 'bg-primary text-on-primary hover:bg-primary-container'
                        : 'border border-outline-variant bg-surface-container-low hover:bg-surface-container text-on-surface'
                    )}
                  >
                    {isRoleMod ? 'Chỉnh quyền' : 'Xem chi tiết'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={isModalOpen && Boolean(editingRole)}
        onClose={() => !saving && setIsModalOpen(false)}
        title={editingRole?.name || 'Quyền vai trò'}
        subtitle={
          editingRole
            ? `${isEditingMod ? 'Thay đổi áp dụng cho mọi tài khoản Moderator.' : 'Xem quyền hiện tại của vai trò.'}`
            : undefined
        }
        headerIcon={<ShieldCheck className="w-5 h-5" />}
        size="lg"
        error={modalError}
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setIsModalOpen(false)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Đóng
            </button>
            {isEditingMod && (
              <button type="submit" form="role-edit-form" disabled={saving || !hasEdits}
                className="h-9 px-4 rounded-lg bg-primary text-on-primary text-sm font-medium disabled:opacity-50">
                {saving ? 'Đang lưu…' : 'Lưu quyền'}
              </button>
            )}
          </>
        }
      >
        {editingRole && (
          <form id="role-edit-form" onSubmit={handleSave} className="space-y-5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="role-name" className="block font-semibold text-on-surface mb-1">
                  Tên hiển thị <span className="text-error">*</span>
                </label>
                <input
                  type="text"
                  required
                  readOnly={!isEditingMod}
                  id="role-name"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface mb-1">
                  Mã vai trò
                </label>
                <input
                  type="text"
                  disabled
                  value={`${editingRole.id} (${editingNormalizedRole})`}
                  className="w-full h-9 px-3 rounded-xl bg-surface-container-low border border-outline-variant text-xs font-mono font-semibold text-on-surface-variant"
                />
              </div>
            </div>

            <div>
              <label htmlFor="role-description" className="block font-semibold text-on-surface mb-1">Mô tả vai trò</label>
              <textarea
                rows={2}
                id="role-description"
                readOnly={!isEditingMod}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-on-surface">Quyền truy cập</h3>
                {!isEditingMod ? (
                  <span className="text-[11px] font-medium text-on-surface-variant">
                    {isEditingSuperAdmin
                      ? 'SuperAdmin có toàn quyền.'
                      : 'Thành viên chỉ dùng ứng dụng.'}
                  </span>
                ) : (
                  <span className="text-[11px] font-medium text-primary">
                    Quản lý vai trò, xem nhật ký và cấu hình AI chỉ dành cho SuperAdmin.
                  </span>
                )}
              </div>

              <input type="search" className="w-full px-3" aria-label="Tìm quyền"
                placeholder="Tìm tên, nhóm hoặc mã quyền" value={permissionSearch}
                onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}
                onChange={e => setPermissionSearch(e.target.value)} />
              <p role="status" className="text-xs text-on-surface-variant">
                {visiblePermissions.length} quyền hiển thị{isEditingMod && ' · ' + formPerms.size + ' đã chọn · ' + changes + ' thay đổi'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {permissionGroups.map((group) => (
                  <div
                    key={group}
                    className="p-3.5 rounded-2xl bg-surface-container-low/70 border border-outline-variant space-y-2"
                  >
                    <h4 className="text-[11px] font-bold text-primary uppercase tracking-wider">
                      {group}
                    </h4>
                    <div className="space-y-1.5">
                      {visiblePermissions
                        .filter((p) => (p.group || 'Chung') === group)
                        .map((perm) => {
                          const isLockedForMod = isEditingMod && LOCKED_FOR_MOD.has(perm.id);
                          const isChecked = isEditingSuperAdmin || (!isLockedForMod && formPerms.has(perm.id));
                          const isLocked = !isEditingMod || LOCKED_FOR_MOD.has(perm.id);
                          return (
                            <button
                              key={perm.id}
                              type="button"
                              disabled={isLocked || saving}
                              aria-pressed={isChecked}
                              onClick={() => handleTogglePermission(perm.id)}
                              className={cn(
                                'w-full flex items-center justify-between gap-2 p-2 rounded-xl text-left text-xs transition-colors',
                                isLocked
                                  ? 'opacity-65 cursor-not-allowed'
                                  : 'hover:bg-surface-container cursor-pointer'
                              )}
                            >
                              <div className="min-w-0">
                                <span className="font-medium text-on-surface block">
                                  {perm.label}
                                </span>
                                <span className="text-[10px] font-mono text-on-surface-variant">
                                  {perm.id}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isEditingMod && LOCKED_FOR_MOD.has(perm.id) && (
                                  <Lock className="w-3.5 h-3.5 text-on-surface-variant" aria-hidden="true" />
                                )}
                                <span
                                  className={cn(
                                    'w-5 h-5 rounded-md flex items-center justify-center border transition-colors',
                                    isChecked
                                      ? 'bg-primary border-primary text-on-primary'
                                      : 'border-outline bg-surface-container-lowest'
                                  )}
                                >
                                  {isChecked && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
