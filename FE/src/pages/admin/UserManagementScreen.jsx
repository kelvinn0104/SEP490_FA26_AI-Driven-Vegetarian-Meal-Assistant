import { initialStaffSearch, staffSearch } from '../../utils/staffInput';
import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Download,
  Lock,
  MoreHorizontal,
  Trash2,
  Unlock,
  UserPlus,
  RefreshCw,
} from 'lucide-react';
import { usersApi, getRoleDisplayLabel, normalizeRole } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { exportToCsv } from '../../utils/exportUtils';
import {
  AdminPageHeader,
  FilterToolbar,
  DataTable,
  PaginationBar,
  Drawer,
  Modal,
  ConfirmDialog,
  StatusPill,
  AvatarBadge,
  ApiErrorBanner,
  ToastBanner,
  ActionIcon,
} from '../../components/admin/AdminPrimitives';
import { formatVnNumber } from '../../utils/adminHelpers';

const ACCOUNT_PAGE_SIZE = 20;

const getStatusLabel = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'active') return 'Hoạt động';
  if (s === 'locked' || s === 'suspended') return 'Đã khóa';
  if (s === 'pending') return 'Chờ xác thực OTP';
  return status || '—';
};

export const UserManagementScreen = ({ mode = 'users' }) => {
  const { isSuperAdmin, hasPermission, currentUser } = useAuth();
  const isModManagement = mode === 'mods';
  const canWriteUsers = isSuperAdmin || hasPermission('usr_write');
  const canCreateAccount = isSuperAdmin || (!isModManagement && canWriteUsers);

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [searchQuery, setSearchQuery] = useState(initialStaffSearch);
  const [roleFilter, setRoleFilter] = useState(isModManagement ? 'Mod' : 'all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  // Detail Drawer
  const [selectedUser, setSelectedUser] = useState(null);
  const [editingName, setEditingName] = useState(null);
  const [nameError, setNameError] = useState('');
  const [savingName, setSavingName] = useState(false);

  // Lock Confirm / Reason Dialog
  const [userToLock, setUserToLock] = useState(null);
  const [lockError, setLockError] = useState('');
  const [locking, setLocking] = useState(false);

  // Unlock Confirm Dialog
  const [userToUnlock, setUserToUnlock] = useState(null);
  const [unlockError, setUnlockError] = useState('');

  // Role Change Confirm Dialog
  const [roleChangeTarget, setRoleChangeTarget] = useState(null); // { user, nextRole }
  const [roleChangeError, setRoleChangeError] = useState('');
  const [changingRole, setChangingRole] = useState(false);

  // Delete Confirm Dialog
  const [userToDelete, setUserToDelete] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Create User Modal
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState(isModManagement ? 'Mod' : 'User');
  const [createError, setCreateError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setRoleFilter(isModManagement ? 'Mod' : 'all');
    setNewUserRole(isModManagement ? 'Mod' : 'User');
    setStatusFilter('all');
  }, [isModManagement]);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await usersApi.getUsers(isModManagement ? { role: 'Mod' } : {});
      const next = Array.isArray(data) ? data : [];
      setUsers(next);
      setSelectedUser((current) => current ? next.find((user) => user.id === current.id) || null : null);
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách tài khoản.');
    } finally {
      setLoading(false);
    }
  }, [isModManagement]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const filteredUsers = useMemo(() => {
    const match = staffSearch(searchQuery);
    return users.filter((u) => {
      const userRole = normalizeRole(u.role) || u.role;
      if (isModManagement && userRole !== 'Mod') return false;
      const matchesSearch =
        match(u.id, u.name, u.email);
      const matchesRole = roleFilter === 'all' || userRole === roleFilter;
      const uStatus = String(u.status || '').toLowerCase();
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'locked'
          ? uStatus === 'locked' || uStatus === 'suspended'
          : uStatus === statusFilter);
      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, isModManagement, searchQuery, roleFilter, statusFilter]);

  const showSuccess = (message) => {
    setToast({ message, tone: 'success' });
  };

  const handleConfirmLock = async (reason) => {
    if (!userToLock) return;
    try {
      setLocking(true);
      setLockError('');
      await usersApi.lockUser(userToLock.id, reason || '');
      const targetEmail = userToLock.email;
      setUserToLock(null);
      await fetchUsers();
      showSuccess(`Đã khóa tài khoản ${targetEmail}.`);
    } catch (err) {
      setLockError(err.message || 'Không thể khóa tài khoản.');
    } finally {
      setLocking(false);
    }
  };

  const handleConfirmUnlock = async () => {
    if (!userToUnlock) return;
    try {
      setLocking(true);
      setUnlockError('');
      await usersApi.unlockUser(userToUnlock.id);
      const targetEmail = userToUnlock.email;
      setUserToUnlock(null);
      await fetchUsers();
      showSuccess(`Đã mở khóa tài khoản ${targetEmail}.`);
    } catch (err) {
      setUnlockError(err.message || 'Không thể mở khóa tài khoản.');
    } finally {
      setLocking(false);
    }
  };

  const handleConfirmRoleChange = async () => {
    if (!roleChangeTarget || !isSuperAdmin) return;
    const { user, nextRole } = roleChangeTarget;
    try {
      setChangingRole(true);
      setRoleChangeError('');
      await usersApi.updateUserRole(user.id, nextRole);
      setRoleChangeTarget(null);
      await fetchUsers();
      showSuccess(`Đã cập nhật vai trò của ${user.email} sang ${nextRole}.`);
    } catch (err) {
      setRoleChangeError(err.message || 'Không thể cập nhật vai trò tài khoản.');
    } finally {
      setChangingRole(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!userToDelete || !canWriteUsers || (!isSuperAdmin && normalizeRole(userToDelete.role) !== 'User')) return;
    try {
      setDeleting(true);
      setDeleteError('');
      await usersApi.deleteUser(userToDelete.id);
      const deletedEmail = userToDelete.email;
      setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
      if (selectedUser?.id === userToDelete.id) setSelectedUser(null);
      setUserToDelete(null);
      showSuccess(`Đã xóa tài khoản ${deletedEmail}.`);
    } catch (err) {
      setDeleteError(err.message || 'Không thể xóa tài khoản.');
    } finally {
      setDeleting(false);
    }
  };

  const handleOpenCreateModal = () => {
    setNewUserName('');
    setNewUserEmail('');
    setNewUserPassword('');
    setNewUserRole(isModManagement ? 'Mod' : 'User');
    setCreateError('');
    setIsAddUserOpen(true);
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if (!canCreateAccount || submitting) return;
    const trimmedName = newUserName.trim();
    const trimmedEmail = newUserEmail.trim();
    if (!trimmedName) {
      setCreateError('Họ và tên không được để trống.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setCreateError('Địa chỉ email không đúng định dạng.');
      return;
    }
    if (newUserPassword.length < 6) {
      setCreateError('Mật khẩu khởi tạo phải có tối thiểu 6 ký tự.');
      return;
    }

    try {
      setSubmitting(true);
      setCreateError('');
      await usersApi.createUser({
        name: trimmedName,
        email: trimmedEmail,
        password: newUserPassword,
        role: isModManagement ? 'Mod' : isSuperAdmin ? newUserRole : 'User',
      });
      setIsAddUserOpen(false);
      await fetchUsers();
      showSuccess(`Đã tạo tài khoản ${trimmedEmail}.`);
    } catch (err) {
      setCreateError(err.message || 'Không thể tạo tài khoản mới.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      isModManagement ? 'veggieai-mods' : 'veggieai-users',
      [
        { key: 'id', label: 'Mã TK' },
        { key: 'name', label: 'Họ tên' },
        { key: 'email', label: 'Email' },
        { key: 'role', label: 'Vai trò' },
        { key: 'status', label: 'Trạng thái', format: (v) => getStatusLabel(v) },
        { key: 'joinedDate', label: 'Ngày tham gia' },
      ],
      filteredUsers
    );
  };

  useEffect(() => setPage(1), [searchQuery, roleFilter, statusFilter]);
  const accountTabs = [
    { value: 'all', label: 'Tất cả', count: users.length },
    { value: 'active', label: 'Hoạt động', count: users.filter((u) => u.status === 'active').length },
    ...(!isModManagement
      ? [{ value: 'pending', label: 'Chờ OTP', count: users.filter((u) => u.status === 'pending').length }]
      : []),
    { value: 'locked', label: 'Đã khóa', count: users.filter((u) => ['locked', 'suspended'].includes(u.status)).length },
  ];
  const visiblePage = Math.min(page, Math.max(1, Math.ceil(filteredUsers.length / ACCOUNT_PAGE_SIZE)));
  const firstRow = (visiblePage - 1) * ACCOUNT_PAGE_SIZE;

  const isSelfUser = (u) =>
    Boolean(currentUser?.email && u?.email?.toLowerCase() === currentUser.email.toLowerCase());

  const filterConfigs = [
    ...(!isModManagement && isSuperAdmin
      ? [
          {
            key: 'role',
            label: 'Vai trò',
            value: roleFilter,
            onChange: setRoleFilter,
            options: [
              { value: 'all', label: 'Mọi vai trò' },
              { value: 'SuperAdmin', label: 'SuperAdmin' },
              { value: 'Mod', label: 'Mod (Điều phối viên)' },
              { value: 'User', label: 'User (Người dùng)' },
            ],
          },
        ]
      : []),
  ];

  const columns = [
    {
      key: 'account',
      label: 'Tài khoản',
      render: (user) => {
        const self = isSelfUser(user);
        return (
          <button type="button" onClick={() => setSelectedUser(user)}
            className="flex w-full items-center gap-2.5 min-w-0 max-w-full sm:max-w-[264px] rounded-md text-left cursor-pointer">
            <AvatarBadge
              name={user.name}
              src={user.avatar}
              hasCustomAvatar={user.hasCustomAvatar}
              size="sm"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold text-on-surface truncate">
                  {user.name || 'Người dùng'}
                </span>
                {self && (
                  <span className="px-1.5 py-0.5 rounded bg-secondary-container text-[10px] font-bold text-on-secondary-container">
                    Bạn
                  </span>
                )}
              </div>
              <p className="text-xs text-on-surface-variant truncate" title={user.email}>{user.email}</p>
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5 sm:hidden">
                <StatusPill status={user.status} label={getStatusLabel(user.status)} size="xs" />
                <span className="px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant text-[11px] font-medium text-on-surface-variant">
                  {normalizeRole(user.role) || user.role}
                </span>
              </span>
            </div>
          </button>
        );
      },
    },
    {
      key: 'role',
      cellClassName: 'hidden sm:table-cell',
      headerClassName: 'hidden sm:table-cell',
      label: 'Vai trò',
      render: (user) => {
        const normRole = normalizeRole(user.role) || user.role;
        return <span className="text-xs whitespace-nowrap">{getRoleDisplayLabel(normRole)}</span>;
      },
    },
    {
      key: 'joinedDate',
      cellClassName: 'hidden sm:table-cell',
      headerClassName: 'hidden sm:table-cell',
      label: 'Ngày tạo',
      render: (user) => (
        <span className="text-xs text-on-surface-variant font-mono tabular-nums whitespace-nowrap">
          {user.joinedDate || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      cellClassName: 'hidden sm:table-cell',
      headerClassName: 'hidden sm:table-cell',
      label: 'Trạng thái',
      render: (user) => (
        <StatusPill status={user.status} label={getStatusLabel(user.status)} />
      ),
    },
    {
      key: 'actions',
      cellClassName: 'hidden sm:table-cell',
      headerClassName: 'hidden sm:table-cell',
      label: 'Thao tác',
      align: 'right',
      render: (user) => <ActionIcon icon={MoreHorizontal} label={`Thao tác tài khoản ${user.name || user.id}`}
        onClick={() => setSelectedUser(user)} />,
    },
  ];
  const selectedRole = normalizeRole(selectedUser?.role) || selectedUser?.role;
  const selectedIsLocked = ['locked', 'suspended'].includes(selectedUser?.status);
  const mayManageSelected = Boolean(selectedUser && !isSelfUser(selectedUser) && selectedRole !== 'SuperAdmin'
    && (isSuperAdmin || (canWriteUsers && selectedRole === 'User')));

  const handleUpdateName = async (event) => {
    event.preventDefault();
    if (!mayManageSelected || !selectedUser || editingName === null) return;
    const name = editingName.trim();
    if (name.length < 2) {
      setNameError('Nhập ít nhất 2 ký tự.');
      return;
    }
    setSavingName(true);
    setNameError('');
    try {
      const updated = await usersApi.updateUser(selectedUser.id, { name });
      setSelectedUser((current) => current?.id === selectedUser.id ? updated : current);
      setUsers((list) => list.map((user) => user.id === selectedUser.id ? updated : user));
      setEditingName(null);
      showSuccess('Đã cập nhật tên tài khoản.');
    } catch (err) {
      setNameError(err.message || 'Không thể cập nhật tên tài khoản.');
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isModManagement ? 'Moderator' : 'Tài khoản'}
        actions={
          <>
            <button
              type="button"
              onClick={fetchUsers}
              aria-label="Làm mới"
              disabled={loading}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              aria-label="Xuất CSV"
              disabled={filteredUsers.length === 0}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Xuất CSV</span>
            </button>
            {canCreateAccount && (
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>{isModManagement ? 'Thêm tài khoản Mod' : 'Thêm tài khoản'}</span>
              </button>
            )}
          </>
        }
      />

      {toast && (
        <ToastBanner
          message={toast.message}
          tone={toast.tone}
          onClose={() => setToast(null)}
        />
      )}

      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchUsers} />

      <div className="va-tabs va-account-tabs" role="group" aria-label="Trạng thái tài khoản">
        {accountTabs.map(({ value, label, count }) => (
          <button key={value} type="button" aria-pressed={statusFilter === value}
            onClick={() => setStatusFilter(value)}>
            {label}{!loading && <span>{formatVnNumber(count)}</span>}
          </button>
        ))}
      </div>

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm tên, email hoặc mã"
        filters={filterConfigs}
        resultCount={filteredUsers.length}
        onReset={() => {
          setSearchQuery('');
          setRoleFilter(isModManagement ? 'Mod' : 'all');
          setStatusFilter('all');
        }}
      />

      <DataTable
        className="max-sm:[&_table]:table-fixed"
        columns={columns}
        rows={filteredUsers.slice(firstRow, firstRow + ACCOUNT_PAGE_SIZE)}
        loading={loading}
        emptyTitle="Không tìm thấy tài khoản phù hợp"
        emptyDescription="Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc."
      />
      {!loading && filteredUsers.length > ACCOUNT_PAGE_SIZE && (
        <PaginationBar page={visiblePage} pageSize={ACCOUNT_PAGE_SIZE} totalCount={filteredUsers.length}
          onPageChange={setPage} />
      )}

      {/* User Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={selectedUser?.name || 'Hồ sơ tài khoản'}
        subtitle={selectedUser?.email}
        headerBadge={
          selectedUser && (
            <StatusPill status={selectedUser.status} label={getStatusLabel(selectedUser.status)} />
          )
        }
        footer={
          <button
            type="button"
            onClick={() => setSelectedUser(null)}
            className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer"
          >
            Đóng
          </button>
        }
      >
        {selectedUser && (
          <div className="space-y-5">
            <div className="va-surface divide-y divide-outline-variant text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <label htmlFor="staff-account-role" className="text-on-surface-variant">Vai trò</label>
                {isSuperAdmin && !isSelfUser(selectedUser) ? (
                  <select id="staff-account-role" value={selectedRole}
                    onChange={(event) => {
                      setRoleChangeError('');
                      setRoleChangeTarget({ user: selectedUser, nextRole: event.target.value });
                    }}
                    className="h-9 rounded-md border border-outline-variant bg-surface px-2">
                    <option value="User">Thành viên</option>
                    <option value="Mod">Moderator</option>
                    <option value="SuperAdmin">SuperAdmin</option>
                  </select>
                ) : <span>{getRoleDisplayLabel(selectedRole)}</span>}
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-on-surface-variant">Mã định danh</span>
                <span className="font-mono font-bold text-on-surface">{selectedUser.id}</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-on-surface-variant">Hồ sơ sức khỏe</span>
                <span className="font-semibold text-on-surface">
                  {selectedUser.hasHealthProfile ? 'Đã thiết lập' : 'Chưa thiết lập'}
                </span>
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-on-surface-variant">Ngày tham gia</span>
                <span className="font-mono text-on-surface">{selectedUser.joinedDate || '—'}</span>
              </div>
              <div className="flex items-start justify-between gap-4 px-4 py-3">
                <span className="text-on-surface-variant shrink-0">Dị ứng ghi nhận</span>
                <span className="font-mono text-right text-error">
                  {selectedUser.allergies?.length ? selectedUser.allergies.join(', ') : 'Không có'}
                </span>
              </div>
            </div>

            {selectedUser.bio && (
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-xs text-on-surface-variant leading-relaxed">
                {selectedUser.bio}
              </div>
            )}
            {mayManageSelected && (
              <section className="va-surface p-4 space-y-3">
                <h3 className="text-sm font-semibold">Quản lý truy cập</h3>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="va-button" onClick={() => {
                    if (selectedIsLocked) {
                      setUnlockError('');
                      setUserToUnlock(selectedUser);
                    } else {
                      setLockError('');
                      setUserToLock(selectedUser);
                    }
                  }}>
                    {selectedIsLocked ? <Unlock size={16} /> : <Lock size={16} />}
                    {selectedIsLocked ? 'Mở khóa' : 'Khóa tài khoản'}
                  </button>
                  <button type="button" className="va-button" onClick={() => {
                    setEditingName(selectedUser.name || '');
                    setNameError('');
                  }}>Sửa tên</button>
                  <button type="button" className="va-button text-error"
                    onClick={() => { setDeleteError(''); setUserToDelete(selectedUser); }}>
                    <Trash2 size={16} /> Xóa tài khoản
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </Drawer>

      <Modal isOpen={editingName !== null} title="Sửa tên tài khoản" size="sm"
        error={nameError} onClose={savingName ? undefined : () => setEditingName(null)}
        footer={<button className="va-button" type="submit" form="edit-account-name" disabled={savingName}>Lưu tên</button>}
      >
        <form id="edit-account-name" onSubmit={handleUpdateName}>
          <label htmlFor="account-name" className="text-sm font-medium">Tên hiển thị</label>
          <input id="account-name" value={editingName ?? ''} onChange={(event) => setEditingName(event.target.value)}
            className="mt-2 h-10 w-full rounded-lg border border-outline-variant bg-surface px-3 text-sm"
            required minLength={2} />
        </form>
      </Modal>

      {/* Lock Account Dialog */}
      <ConfirmDialog
        isOpen={Boolean(userToLock)}
        onClose={() => {
          setUserToLock(null);
          setLockError('');
        }}
        onConfirm={handleConfirmLock}
        title={userToLock ? `Khóa tài khoản ${userToLock.email}` : 'Khóa tài khoản'}
        description="Tài khoản bị khóa sẽ bị thu hồi phiên đăng nhập ngay lập tức và không thể truy cập Web/Mobile cho tới khi được mở khóa."
        confirmLabel="Xác nhận khóa"
        tone="danger"
        loading={locking}
        requireReason
        reasonLabel="Lý do khóa tài khoản"
        reasonPlaceholder="Nhập lý do vi phạm hoặc yêu cầu tạm khóa..."
        reasonRequired
        initialReason="Vi phạm tiêu chuẩn cộng đồng VeggieAI"
        error={lockError}
      />

      {/* Unlock Account Dialog */}
      <ConfirmDialog
        isOpen={Boolean(userToUnlock)}
        onClose={() => {
          setUserToUnlock(null);
          setUnlockError('');
        }}
        onConfirm={handleConfirmUnlock}
        title={userToUnlock ? `Mở khóa ${userToUnlock.email}` : 'Mở khóa tài khoản'}
        description="Khôi phục trạng thái hoạt động (active) cho tài khoản này."
        confirmLabel="Mở khóa ngay"
        tone="primary"
        loading={locking}
        error={unlockError}
      />

      {/* Role Change Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(roleChangeTarget)}
        onClose={() => {
          setRoleChangeTarget(null);
          setRoleChangeError('');
        }}
        onConfirm={handleConfirmRoleChange}
        title="Xác nhận thay đổi vai trò"
        description={
          roleChangeTarget
            ? `Chuyển vai trò của ${roleChangeTarget.user.email} từ "${roleChangeTarget.user.role}" sang "${roleChangeTarget.nextRole}"? Phiên đăng nhập hiện tại của tài khoản sẽ bị thu hồi.`
            : ''
        }
        confirmLabel="Cập nhật vai trò"
        tone="warn"
        loading={changingRole}
        error={roleChangeError}
      />

      {/* Delete User Confirm Dialog */}
      <ConfirmDialog
        isOpen={Boolean(userToDelete)}
        onClose={() => {
          setUserToDelete(null);
          setDeleteError('');
        }}
        onConfirm={handleConfirmDelete}
        title="Xóa vĩnh viễn tài khoản"
        description={
          userToDelete
            ? `Xóa tài khoản ${userToDelete.email} (${userToDelete.name}) khỏi cơ sở dữ liệu? Hành động này không thể hoàn tác.`
            : ''
        }
        confirmLabel="Xóa tài khoản"
        tone="danger"
        loading={deleting}
        error={deleteError}
      />

      {/* Create User / Mod Modal */}
      <Modal
        isOpen={isAddUserOpen && canCreateAccount}
        onClose={() => setIsAddUserOpen(false)}
        title={isModManagement ? 'Tạo Moderator' : 'Tạo tài khoản'}
        subtitle="Tài khoản có thể đăng nhập ngay sau khi tạo."
        headerIcon={<UserPlus className="w-5 h-5" />}
        size="sm"
        error={createError}
        footer={
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsAddUserOpen(false)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="create-user-form"
              disabled={submitting}
              className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Đang tạo...' : 'Tạo tài khoản'}
            </button>
          </>
        }
      >
        <form id="create-user-form" onSubmit={handleCreateUser} className="space-y-3.5 text-xs">
          <div>
            <label htmlFor="UserManagement-newUserName" className="block font-semibold text-on-surface mb-1">
              Họ và tên <span className="text-error">*</span>
            </label>
            <input id="UserManagement-newUserName"
              type="text"
              required
              value={newUserName}
              onChange={(e) => setNewUserName(e.target.value)}
              placeholder="VD: Nguyễn Minh An"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="UserManagement-newUserEmail" className="block font-semibold text-on-surface mb-1">
              Email <span className="text-error">*</span>
            </label>
            <input id="UserManagement-newUserEmail"
              type="email"
              required
              autoCapitalize="none" autoComplete="off" value={newUserEmail}
              onChange={(e) => setNewUserEmail(e.target.value)}
              placeholder="user@veggie.vn"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface font-mono focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="UserManagement-newUserPassword" className="block font-semibold text-on-surface mb-1">
              Mật khẩu khởi tạo (tối thiểu 6 ký tự) <span className="text-error">*</span>
            </label>
            <input id="UserManagement-newUserPassword"
              type="password"
              required
              minLength={6}
              autoComplete="new-password" value={newUserPassword}
              onChange={(e) => setNewUserPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          {!isModManagement && isSuperAdmin && (
            <div>
              <label htmlFor="UserManagement-newUserRole" className="block font-semibold text-on-surface mb-1">Vai trò hệ thống</label>
              <select id="UserManagement-newUserRole"
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm font-semibold text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="User">User (Người dùng ứng dụng)</option>
                <option value="Mod">Mod (Điều phối viên vận hành)</option>
                <option value="SuperAdmin">SuperAdmin (Quản trị hệ thống)</option>
              </select>
            </div>
          )}

        </form>
      </Modal>
    </div>
  );
};
