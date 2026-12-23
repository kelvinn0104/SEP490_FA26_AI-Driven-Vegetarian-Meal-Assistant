import { initialStaffSearch, staffSearch } from '../../utils/staffInput';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Shapes,
  Trash2,
} from 'lucide-react';
import { categoriesApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import {
  ActionIcon,
  AdminPageHeader,
  ApiErrorBanner,
  ConfirmDialog,
  EmptyState,
  FilterToolbar,
  LoadingSkeleton,
  Modal,
  SuperAdminReadOnlyBanner,
  ToastBanner,
  renderIcon,
} from '../../components/admin/AdminPrimitives';
import { cn } from '../../utils/adminHelpers';

const CATEGORY_TYPE = 'recipe';
const CATEGORY_TYPE_LABEL = 'Công thức nấu ăn';

function inferIconKeyFromName(name = '') {
  const n = String(name).toLowerCase();
  if (n.includes('kho') || n.includes('nước')) return 'soup_kitchen';
  if (n.includes('Canh') || n.includes('Súp')) return 'ramen_dining';
  if (n.includes('Bánh')) return 'cake';
  if (n.includes('Salad') || n.includes('Gỏi')) return 'eco';
  if (n.includes('xào') || n.includes('chiên')) return 'skillet';
  if (n.includes('Sinh tố') || n.includes('Nước ép')) return 'local_cafe';
  if (n.includes('Protein') || n.includes('Gymer')) return 'fitness_center';
  return 'restaurant';
}

export const CategoryManagementScreen = ({ readOnly = false }) => {
  const { isSuperAdmin, hasPermission } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;
  const canWrite = !isReadOnly && hasPermission('nutri_write');

  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [search, setSearch] = useState(initialStaffSearch);

  // Create / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [formName, setFormName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  // Confirm Delete
  const [catToDelete, setCatToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const fetchCategories = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await categoriesApi.getCategories(CATEGORY_TYPE);
      const list = Array.isArray(data) ? data : [];
      setCategories(list.filter((c) => (c.type || CATEGORY_TYPE) === CATEGORY_TYPE));
    } catch (err) {
      setError(err.message || 'Không thể tải danh mục dinh dưỡng từ cơ sở dữ liệu.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const filteredCategories = useMemo(() => {
    const match = staffSearch(search);
    return categories.filter((c) =>
      match(c.id, c.name, c.description, c.slug)
    );
  }, [categories, search]);

  const openCreateModal = () => {
    if (!canWrite) return;
    setEditingCategory(null);
    setFormName('');
    setModalError('');
    setIsModalOpen(true);
  };

  const openEditModal = (cat) => {
    if (!canWrite) return;
    setEditingCategory(cat);
    setFormName(cat.name || '');
    setModalError('');
    setIsModalOpen(true);
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    if (!canWrite) return;

    if (submitting) return;
    const trimmed = formName.trim().replace(/\s+/g, ' ');
    if (categories.some(c => c.id !== editingCategory?.id &&
      c.name?.trim().localeCompare(trimmed, 'vi', { sensitivity: 'accent' }) === 0)) {
      setModalError('Tên danh mục này đã tồn tại.');
      return;
    }
    if (!trimmed) {
      setModalError('Tên danh mục không được để trống.');
      return;
    }

    try {
      setSubmitting(true);
      setModalError('');
      const payload = {
        name: trimmed,
        type: CATEGORY_TYPE,
      };

      if (editingCategory) {
        await categoriesApi.updateCategory(editingCategory.id, payload);
        setToast(`Đã cập nhật danh mục "${trimmed}".`);
      } else {
        await categoriesApi.createCategory(payload);
        setToast(`Đã tạo danh mục "${trimmed}".`);
      }

      setIsModalOpen(false);
      await fetchCategories();
    } catch (err) {
      setModalError(err.message || 'Không thể lưu danh mục.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!canWrite || !catToDelete) return;
    try {
      setDeleting(true);
      setDeleteError('');
      await categoriesApi.deleteCategory(catToDelete.id);
      setToast(`Đã xóa danh mục "${catToDelete.name}".`);
      setCatToDelete(null);
      await fetchCategories();
    } catch (err) {
      setDeleteError(
        err.message || 'Không thể xóa danh mục (có thể đang được công thức tham chiếu).'
      );
    } finally {
      setDeleting(false);
    }
  };

  const [sectionPages, setSectionPages] = useState({});
  const PAGE_SIZE = 10;

  const renderCategoryGrid = (list, sectionTitle, sectionBadge) => {
    if (list.length === 0) return null;
    const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    const currentPage = Math.min(sectionPages[sectionTitle] || 1, totalPages);
    const pagedList = list.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const setPage = (nextPage) =>
      setSectionPages((prev) => ({ ...prev, [sectionTitle]: Math.max(1, Math.min(totalPages, nextPage)) }));
    return (
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-on-surface-variant">
              {sectionTitle}
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant font-mono text-[11px] font-semibold text-primary">
              {sectionBadge}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3">
          {pagedList.map((cat) => (
            <article
              key={cat.id}
              className="rounded-xl bg-surface border border-outline-variant px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-primary/50 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-secondary-container/70 border border-outline-variant flex items-center justify-center text-primary shrink-0">
                  {renderIcon(cat.icon || inferIconKeyFromName(cat.name), {
                    className: 'w-5 h-5',
                  })}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-sm text-on-surface truncate">{cat.name}</h3>
                  </div>
                  {cat.description && (
                    <p className="text-xs text-on-surface-variant mt-0.5 truncate">
                      {cat.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 sm:gap-6 shrink-0 text-xs">
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <span className="text-on-surface-variant block text-[11px]">Năng lượng TB</span>
                    <span className="font-mono font-semibold text-on-surface">
                      {cat.avgCalories || '0 kcal'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-on-surface-variant block text-[11px]">Công thức</span>
                    <span className="font-mono font-bold text-primary tabular-nums">
                      {cat.recipeCount ?? 0} món
                    </span>
                  </div>
                </div>

                {canWrite && (
                  <div className="flex items-center gap-1">
                    <ActionIcon
                      icon={<Pencil className="w-4 h-4" aria-hidden="true" />}
                      label="Chỉnh sửa danh mục"
                      tone="primary"
                      onClick={() => openEditModal(cat)}
                    />
                    <ActionIcon
                      icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                      label="Xóa danh mục"
                      tone="danger"
                      onClick={() => {
                        setDeleteError('');
                        setCatToDelete(cat);
                      }}
                    />
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-2 text-xs text-on-surface-variant">
            <span>
              Trang <b className="text-on-surface">{currentPage}</b> / {totalPages} ({list.length} danh mục)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}
                className="h-8 px-3 rounded-lg border border-outline-variant bg-surface hover:bg-surface-container-low font-semibold text-on-surface disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Trước
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage(currentPage + 1)}
                className="h-8 px-3 rounded-lg border border-outline-variant bg-surface hover:bg-surface-container-low font-semibold text-on-surface disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />

      <AdminPageHeader
        title="Danh mục"
        actions={
          <>
            <button
              type="button"
              onClick={fetchCategories}
              disabled={loading}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} aria-hidden="true" />
              <span>Làm mới</span>
            </button>
            {canWrite && (
              <button
                type="button"
                onClick={openCreateModal}
                className="h-9 px-4 rounded-xl bg-primary text-on-primary hover:bg-primary-container text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Thêm danh mục mới</span>
              </button>
            )}
          </>
        }
      />

      <ToastBanner message={toast} onClose={() => setToast('')} />
      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchCategories} />

      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm danh mục"
        resultCount={filteredCategories.length}
        onReset={() => setSearch('')}
      />

      {loading ? (
        <LoadingSkeleton rows={4} variant="cards" />
      ) : filteredCategories.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-outline-variant p-6">
          <EmptyState
            icon={<Shapes className="w-6 h-6 text-primary" aria-hidden="true" />}
            title="Chưa có danh mục phù hợp"
            description="Thử đổi từ khóa tìm kiếm hoặc thêm danh mục mới."
          />
        </div>
      ) : (
        <div className="space-y-6">
          {renderCategoryGrid(
            filteredCategories,
            CATEGORY_TYPE_LABEL,
            `${filteredCategories.length} danh mục`
          )}
        </div>
      )}

      {/* Create / Edit Category Modal */}
      <Modal
        isOpen={isModalOpen && canWrite}
        onClose={() => !submitting && setIsModalOpen(false)}
        title={
          editingCategory
            ? `Chỉnh sửa danh mục #${editingCategory.id}`
            : 'Thêm danh mục mới'
        }
        subtitle="Biểu tượng được chọn theo tên danh mục."
        size="md"
        error={modalError}
        footer={
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setIsModalOpen(false)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="category-form"
              disabled={submitting}
              className="h-9 px-5 rounded-xl bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>
                {submitting
                  ? 'Đang lưu...'
                  : editingCategory
                  ? 'Lưu cập nhật'
                  : 'Tạo danh mục'}
              </span>
            </button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSaveCategory} className="space-y-4 text-xs">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container-low border border-outline-variant">
            <div className="w-11 h-11 rounded-xl bg-secondary-container text-primary border border-outline-variant flex items-center justify-center shrink-0">
              {renderIcon(inferIconKeyFromName(formName), {
                className: 'w-5 h-5',
              })}
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-on-surface truncate">
                {formName.trim() || 'Xem trước danh mục'}
              </p>
              <p className="text-[11px] text-on-surface-variant font-mono">
                {CATEGORY_TYPE_LABEL}
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="CategoryManagement-formName" className="font-semibold text-on-surface block mb-1">
              Tên danh mục <span className="text-error">*</span>
            </label>
            <input id="CategoryManagement-formName"
              required
              type="text"
              value={formName}
              onChange={(e) => {
                const val = e.target.value;
                setFormName(val);
              }}
              placeholder="Ví dụ: Món kho đậm đà, Salad thanh mát..."
              className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

        </form>
      </Modal>

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        isOpen={Boolean(catToDelete)}
        onClose={() => !deleting && setCatToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Xác nhận xóa danh mục"
        description={
          catToDelete
            ? `Bạn có chắc muốn xóa danh mục "${catToDelete.name}" khỏi cơ sở dữ liệu?`
            : ''
        }
        confirmLabel="Xóa danh mục"
        tone="danger"
        loading={deleting}
        error={deleteError}
      />
    </div>
  );
};
