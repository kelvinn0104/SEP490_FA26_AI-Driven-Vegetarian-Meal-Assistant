import { staffSearch } from '../../utils/staffInput';
import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { Download, Loader2, Plus, Trash2 } from 'lucide-react';
import { rules, settingValue } from './settingRules.js';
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
  const [allSettings, setSettings] = useState([]);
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

  const match = staffSearch(searchQuery);
  const settings = allSettings.filter(item =>
    match(item.key, item.value, item.description, rules.get(item.key)?.label));
  const limits = rules.get(formKey.trim());
  const hint = rules.get(formKey.trim())?.label;
  const sequence = useRef(0);
  const fetchSettings = useCallback(async () => {
    const id = ++sequence.current;
    try {
      setLoading(true);
      setError('');
      const data = await settingsApi.getSettings();
      if (id !== sequence.current) return;
      setSettings(Array.isArray(data) ? data : []);
    } catch (err) {
      if (id !== sequence.current) return;
      setSettings([]);
      setError(err.message || 'Không thể tải cấu hình hệ thống.');
    } finally {
      if (id === sequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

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

    if (!editingKey && allSettings.some(item => item.key === k))
      nextErrors.key = 'Khóa đã tồn tại. Hãy mở cấu hình hiện có để chỉnh sửa.';
    if (!nextErrors.value) {
      const { error } = settingValue(k, v, allSettings);
      if (error) nextErrors.value = error;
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
        value: settingValue(formKey.trim(), formValue.trim(), allSettings).value,
        description: formDesc.trim() || undefined,
      });
      setIsModalOpen(false);
      setToast(
        editingKey
          ? `Đã cập nhật cấu hình "${formKey.trim()}".`
          : `Đã thêm cấu hình "${formKey.trim()}".`
      );
      await fetchSettings();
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
            {rules.get(item.key)?.label || item.description || '—'}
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
              disabled={loading || !!error || settings.length === 0}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xuất JSON</span>
            </button>
            <button
              type="button"
              disabled={loading || !!error}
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
        onRetry={() => fetchSettings()}
      />

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm cấu hình"
        resultCount={loading || error ? undefined : settings.length}
        onReset={() => setSearchQuery('')}
      />

      {!error && !loading && settings.length > 0 && (
        <ul className="va-surface divide-y divide-outline-variant md:hidden">
          {settings.map(item => (
            <li key={item.key} className="p-4">
              <div className="flex items-start justify-between gap-2">
                <button type="button" className="min-w-0 text-left text-primary [overflow-wrap:anywhere]"
                  onClick={() => openEditModal(item)} aria-label={'Chỉnh sửa ' + item.key}>
                  <span className="block text-xs font-mono">{item.key}</span>
                  <strong className="block mt-1 text-base">{item.value}</strong>
                </button>
                <ActionIcon icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                  label={'Xóa ' + item.key} tone="danger"
                  onClick={() => { setDeleteError(''); setDeletingKey(item.key); }} />
              </div>
              {(rules.has(item.key) || item.description) && <p className="mt-2 text-sm text-on-surface-variant [overflow-wrap:anywhere]">{rules.get(item.key)?.label || item.description}</p>}
              <button type="button" className="mt-2 text-sm font-semibold text-primary py-2" onClick={() => openEditModal(item)}>Chỉnh sửa</button>
            </li>
          ))}
        </ul>
      )}
      {!error && <DataTable
        className={!loading && settings.length ? 'hidden md:block' : ''}
        columns={columns}
        rows={settings}
        keyField="key"
        loading={loading}
        emptyTitle={searchQuery.trim() ? "Không tìm thấy cấu hình phù hợp" : "Chưa có cấu hình"}
        emptyDescription={searchQuery.trim() ? "Thử từ khóa ngắn hơn hoặc xóa bộ lọc." : "Chọn Thêm cấu hình để bắt đầu."}
        emptyAction={searchQuery.trim() ? (
          <button type="button" className="va-button" onClick={() => setSearchQuery('')}>Xóa bộ lọc</button>
        ) : null}
      />}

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
                Khóa cấu hình <span className="text-error">*</span>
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
                Giá trị <span className="text-error">*</span>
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
              inputMode={limits?.min == null ? 'text' : limits.max <= 1 ? 'decimal' : 'numeric'}
              spellCheck={false}
              onChange={(e) => {
                setFormValue(e.target.value);
                if (fieldErrors.value) setFieldErrors((p) => ({ ...p, value: '' }));
              }}
              placeholder={limits?.min == null ? 'Nhập giá trị cấu hình' : limits.min + ' – ' + limits.max}
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface focus:outline-none focus:border-primary"
            />
            {hint && <p className="text-xs text-on-surface-variant">{hint}</p>}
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
