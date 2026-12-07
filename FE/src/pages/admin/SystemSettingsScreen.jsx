import { useState, useEffect, useCallback, useMemo } from 'react';
import { Download, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { settingsApi } from '../../api';
import { exportToJson } from '../../utils/exportUtils';
import {
  AdminPageHeader,
  ApiErrorBanner,
  ConfirmDialog,
  DataTable,
  FilterToolbar,
  Modal,
  ToastBanner,
  ActionIcon,
} from '../../components/admin/AdminPrimitives';

const KEY_REGEX = /^[A-Za-z0-9_.-]+$/;

export const SystemSettingsScreen = () => {
  const [settings, setSettings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Create / Edit Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingKey, setEditingKey] = useState(null);
  const [formKey, setFormKey] = useState('');
  const [formValue, setFormValue] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete ConfirmDialog state
  const [deletingKey, setDeletingKey] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchSettings = useCallback(async (search = '') => {
    try {
      setLoading(true);
      setError('');
      const data = await settingsApi.getSettings(search);
      setSettings(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Không thể tải cấu hình hệ thống.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchSettings(searchQuery.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery, fetchSettings]);

  const openCreateModal = () => {
    setEditingKey(null);
    setFormKey('');
    setFormValue('');
    setFormDesc('');
    setFieldErrors({});
    setModalError('');
    setIsModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingKey(item.key);
    setFormKey(item.key);
    setFormValue(item.value);
    setFormDesc(item.description || '');
    setFieldErrors({});
    setModalError('');
    setIsModalOpen(true);
  };

  const validateForm = () => {
    const nextErrors = {};
    const k = formKey.trim();
    const v = formValue.trim();
    const d = formDesc.trim();

    if (!k) {
      nextErrors.key = 'Khóa cấu hình không được để trống.';
    } else if (k.length > 100) {
      nextErrors.key = 'Khóa cấu hình tối đa 100 ký tự.';
    } else if (!KEY_REGEX.test(k)) {
      nextErrors.key =
        'Khóa cấu hình chỉ gồm chữ, số và các ký tự . _ - (không khoảng trắng).';
    }

    if (!v) {
      nextErrors.value = 'Giá trị cấu hình không được để trống.';
    } else if (v.length > 500) {
      nextErrors.value = 'Giá trị cấu hình tối đa 500 ký tự.';
    }

    if (d.length > 255) {
      nextErrors.description = 'Mô tả tối đa 255 ký tự.';
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setModalError('');
    if (!validateForm()) return;

    try {
      setSaving(true);
      await settingsApi.saveSetting({
        key: formKey.trim(),
        value: formValue.trim(),
        description: formDesc.trim() || undefined,
      });
      setIsModalOpen(false);
      setToast(
        editingKey
          ? `Đã cập nhật cấu hình "${formKey.trim()}".`
          : `Đã thêm cấu hình "${formKey.trim()}".`
      );
      await fetchSettings(searchQuery.trim());
    } catch (err) {
      setModalError(err.message || 'Lưu cấu hình thất bại.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingKey) return;
    try {
      setDeleting(true);
      setDeleteError('');
      await settingsApi.deleteSetting(deletingKey);
      setSettings((prev) => prev.filter((s) => s.key !== deletingKey));
      setToast(`Đã xóa cấu hình "${deletingKey}".`);
      setDeletingKey(null);
    } catch (err) {
      setDeleteError(err.message || 'Không thể xóa cấu hình.');
    } finally {
      setDeleting(false);
    }
  };

  const columns = useMemo(
    () => [
      {
        key: 'key',
        label: 'Khóa cấu hình',
        render: (item) => (
          <button type="button" onClick={() => openEditModal(item)}
            className="font-mono text-sm font-semibold text-primary hover:underline">
            {item.key}
          </button>
        ),
      },
      {
        key: 'value',
        label: 'Giá trị',
        render: (item) => (
          <span
            className="font-mono text-xs text-on-surface block max-w-xs truncate"
            title={item.value}
          >
            {item.value}
          </span>
        ),
      },
      {
        key: 'description',
        label: 'Mô tả',
        render: (item) => (
          <span className="text-xs text-on-surface-variant block max-w-sm">
            {item.description || '—'}
          </span>
        ),
      },
      {
        key: 'updatedByName',
        label: 'Cập nhật bởi',
        render: (item) => (
          <span className="text-xs font-medium text-on-surface whitespace-nowrap">
            {item.updatedByName || 'Hệ thống'}
          </span>
        ),
      },
      {
        key: 'updatedAt',
        label: 'Thời gian',
        render: (item) => (
          <span className="font-mono text-xs text-on-surface-variant whitespace-nowrap tabular-nums">
            {item.updatedAt}
          </span>
        ),
      },
      {
        key: 'actions',
        label: 'Thao tác',
        align: 'right',
        render: (item) => (
          <div className="inline-flex items-center gap-1">
            <ActionIcon
              icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
              label={`Xóa ${item.key}`}
              tone="danger"
              onClick={() => {
                setDeleteError('');
                setDeletingKey(item.key);
              }}
            />
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Cấu hình hệ thống"
        actions={
          <>
            <button
              type="button"
              onClick={() => exportToJson('veggieai-system-settings', settings)}
              disabled={settings.length === 0}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xuất JSON</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="h-9 px-3.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Thêm cấu hình</span>
            </button>
          </>
        }
      />

      <ToastBanner message={toast} onClose={() => setToast('')} />
      <ApiErrorBanner
        error={error}
        onDismiss={() => setError('')}
        onRetry={() => fetchSettings(searchQuery.trim())}
      />

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm theo khóa (Key), giá trị hoặc mô tả..."
        resultCount={settings.length}
        onReset={() => setSearchQuery('')}
      />

      <DataTable
        columns={columns}
        rows={settings}
        keyField="key"
        loading={loading}
        emptyTitle="Chưa có khóa cấu hình phù hợp"
        emptyDescription='Nhấn "Thêm cấu hình" để khởi tạo tham số hệ thống mới.'
        emptyAction={
          <button
            type="button"
            onClick={openCreateModal}
            className="h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Thêm cấu hình</span>
          </button>
        }
      />

      {/* Create / Edit Setting Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={saving ? undefined : () => setIsModalOpen(false)}
        title={editingKey ? 'Cập nhật cấu hình hệ thống' : 'Thêm cấu hình hệ thống'}
        subtitle="Tên khóa gồm chữ, số, dấu chấm, gạch dưới hoặc gạch ngang."
        headerIcon="tune"
        size="sm"
        error={modalError}
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setIsModalOpen(false)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="system-setting-form"
              disabled={saving}
              className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>{saving ? 'Đang lưu...' : 'Lưu cấu hình'}</span>
            </button>
          </>
        }
      >
        <form id="system-setting-form" onSubmit={handleSave} noValidate className="space-y-3.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="setting-key"
                className="block text-xs font-semibold text-on-surface"
              >
                Khóa cấu hình (Key) <span className="text-error">*</span>
              </label>
              <span className="text-[10px] font-mono text-on-surface-variant tabular-nums">
                {formKey.trim().length}/100
              </span>
            </div>
            <input
              id="setting-key"
              type="text"
              maxLength={100}
              disabled={Boolean(editingKey)}
              value={formKey}
              onChange={(e) => {
                setFormKey(e.target.value);
                if (fieldErrors.key) setFieldErrors((p) => ({ ...p, key: '' }));
              }}
              placeholder="VD: maintenance_mode, max_upload_mb..."
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface focus:outline-none focus:border-primary disabled:opacity-60"
            />
            {fieldErrors.key && (
              <p className="text-[11px] text-error font-medium">{fieldErrors.key}</p>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="setting-value"
                className="block text-xs font-semibold text-on-surface"
              >
                Giá trị (Value) <span className="text-error">*</span>
              </label>
              <span className="text-[10px] font-mono text-on-surface-variant tabular-nums">
                {formValue.trim().length}/500
              </span>
            </div>
            <input
              id="setting-value"
              type="text"
              maxLength={500}
              value={formValue}
              onChange={(e) => {
                setFormValue(e.target.value);
                if (fieldErrors.value) setFieldErrors((p) => ({ ...p, value: '' }));
              }}
              placeholder="VD: false, 5, gemini-2.5-flash..."
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface focus:outline-none focus:border-primary"
            />
            {fieldErrors.value && (
              <p className="text-[11px] text-error font-medium">{fieldErrors.value}</p>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label
                htmlFor="setting-desc"
                className="block text-xs font-semibold text-on-surface"
              >
                Mô tả phạm vi ảnh hưởng
              </label>
              <span className="text-[10px] font-mono text-on-surface-variant tabular-nums">
                {formDesc.trim().length}/255
              </span>
            </div>
            <textarea
              id="setting-desc"
              rows={3}
              maxLength={255}
              value={formDesc}
              onChange={(e) => {
                setFormDesc(e.target.value);
                if (fieldErrors.description) {
                  setFieldErrors((p) => ({ ...p, description: '' }));
                }
              }}
              placeholder="Ghi chú ý nghĩa tham số cấu hình..."
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
            />
            {fieldErrors.description && (
              <p className="text-[11px] text-error font-medium">
                {fieldErrors.description}
              </p>
            )}
          </div>
        </form>
      </Modal>

      {/* Delete ConfirmDialog */}
      <ConfirmDialog
        isOpen={Boolean(deletingKey)}
        onClose={() => {
          if (!deleting) {
            setDeletingKey(null);
            setDeleteError('');
          }
        }}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        tone="danger"
        title="Xóa tham số cấu hình"
        description={`Bạn có chắc muốn xóa khóa cấu hình "${deletingKey}" khỏi hệ thống? Thao tác này sẽ được ghi nhận vào SystemLogs.`}
        confirmLabel="Xóa cấu hình"
        error={deleteError}
      />
    </div>
  );
};
