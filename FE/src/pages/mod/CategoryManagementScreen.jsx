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
  SectionSwitch,
  Modal,
  SuperAdminReadOnlyBanner,
  ToastBanner,
  renderIcon,
} from '../../components/admin/AdminPrimitives';
import { cn } from '../../utils/adminHelpers';

const CATEGORY_ICON_PRESETS = [
  { key: 'soup_kitchen', label: 'Món kho / Nước' },
  { key: 'ramen_dining', label: 'Canh / Súp' },
  { key: 'cake', label: 'Bánh chay' },
  { key: 'eco', label: 'Salad / Gỏi' },
  { key: 'skillet', label: 'Món xào / Chiên' },
  { key: 'local_cafe', label: 'Sinh tố / Nước ép' },
  { key: 'fitness_center', label: 'Giàu đạm / Gymer' },
  { key: 'restaurant', label: 'Thực đơn chung' },
];

const TYPE_LABELS = {
  recipe: 'Công thức nấu ăn',
  food_type: 'Nhóm thực phẩm',
};

function inferIconKeyFromName(name = '') {
  const n = String(name);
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

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'recipe' | 'food_type'

  // Create / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState('recipe');
  const [formIconKey, setFormIconKey] = useState('restaurant');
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
      const data = await categoriesApi.getCategories();
      setCategories(Array.isArray(data) ? data : []);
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
    const q = search.trim().toLowerCase();
    return categories.filter((c) => {
      const matchesType = typeFilter === 'all' || c.type === typeFilter;
      const matchesSearch =
        !q ||
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.description || '').toLowerCase().includes(q) ||
        String(c.slug || '').toLowerCase().includes(q);
      return matchesType && matchesSearch;
    });
  }, [categories, search, typeFilter]);

  const recipeCategories = useMemo(
    () => filteredCategories.filter((c) => (c.type || 'recipe') === 'recipe'),
    [filteredCategories]
  );

  const foodTypeCategories = useMemo(
    () => filteredCategories.filter((c) => c.type === 'food_type'),
    [filteredCategories]
  );

  const stats = useMemo(() => {
    const recipeCount = categories.filter((c) => (c.type || 'recipe') === 'recipe').length;
    const foodTypeCount = categories.filter((c) => c.type === 'food_type').length;
    const totalLinkedRecipes = categories.reduce(
      (sum, c) => sum + (Number(c.recipeCount) || 0),
      0
    );
    return {
      total: categories.length,
      recipeCount,
      foodTypeCount,
      totalLinkedRecipes,
    };
  }, [categories]);

  const openCreateModal = () => {
    if (!canWrite) return;
    setEditingCategory(null);
    setFormName('');
    setFormType(typeFilter === 'food_type' ? 'food_type' : 'recipe');
    setFormIconKey('restaurant');
    setModalError('');
    setIsModalOpen(true);
  };

  const openEditModal = (cat) => {
    if (!canWrite) return;
    setEditingCategory(cat);
    setFormName(cat.name || '');
    setFormType(cat.type || 'recipe');
    setFormIconKey(cat.icon || inferIconKeyFromName(cat.name));
    setModalError('');
    setIsModalOpen(true);
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    if (!canWrite) return;

    const trimmed = formName.trim();
    if (!trimmed) {
      setModalError('Tên danh mục không được để trống.');
      return;
    }

    try {
      setSubmitting(true);
      setModalError('');
      const payload = {
        name: trimmed,
        type: formType === 'food_type' ? 'food_type' : 'recipe',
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

  const renderCategoryGrid = (list, sectionTitle, sectionBadge) => {
    if (list.length === 0) return null;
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

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.map((cat) => (
            <article
              key={cat.id}
              className="rounded-2xl bg-surface border border-outline-variant p-5 flex flex-col justify-between gap-4 hover:border-primary/50 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="w-11 h-11 rounded-xl bg-secondary-container/70 border border-outline-variant flex items-center justify-center text-primary shrink-0">
                    {renderIcon(cat.icon || inferIconKeyFromName(cat.name), {
                      className: 'w-5 h-5',
                    })}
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

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-base text-on-surface">{cat.name}</h3>
                    <span className="px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant text-[10px] font-mono font-semibold uppercase text-on-surface-variant">
                      {cat.type || 'recipe'}
                    </span>
                  </div>
                  {cat.description && (
                    <p className="text-xs text-on-surface-variant mt-1.5 leading-relaxed line-clamp-2">
                      {cat.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-outline-variant/70 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant">Năng lượng TB:</span>
                  <span className="font-mono font-semibold text-on-surface">
                    {cat.avgCalories || '0 kcal'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-on-surface-variant">Công thức liên kết:</span>
                  <span className="font-mono font-bold text-primary tabular-nums">
                    {cat.recipeCount ?? 0} món
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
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

      <SectionSwitch
        label="Loại danh mục"
        selected={typeFilter}
        onSelect={setTypeFilter}
        items={[
          { id: 'all', label: 'Tất cả', count: !loading && !error ? stats.total : null },
          { id: 'recipe', label: 'Công thức', count: !loading && !error ? stats.recipeCount : null },
          { id: 'food_type', label: 'Thực phẩm', count: !loading && !error ? stats.foodTypeCount : null },
        ]}
      />

      <FilterToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Tìm danh mục"
        resultCount={filteredCategories.length}
        onReset={() => {
          setSearch('');
          setTypeFilter('all');
        }}
      />

      {loading ? (
        <LoadingSkeleton rows={4} variant="cards" />
      ) : filteredCategories.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-outline-variant p-6">
          <EmptyState
            icon={<Shapes className="w-6 h-6 text-primary" aria-hidden="true" />}
            title="Chưa có danh mục phù hợp"
            description="Thử đổi từ khóa hoặc chọn loại danh mục khác."
          />
        </div>
      ) : (
        <div className="space-y-6">
          {renderCategoryGrid(
            recipeCategories,
            TYPE_LABELS.recipe,
            `${recipeCategories.length} danh mục`
          )}
          {renderCategoryGrid(
            foodTypeCategories,
            TYPE_LABELS.food_type,
            `${foodTypeCategories.length} nhóm`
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
              {renderIcon(formIconKey || inferIconKeyFromName(formName), {
                className: 'w-5 h-5',
              })}
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-on-surface truncate">
                {formName.trim() || 'Xem trước danh mục'}
              </p>
              <p className="text-[11px] text-on-surface-variant font-mono">
                Phân loại: {formType}
              </p>
            </div>
          </div>

          <div>
            <label className="font-semibold text-on-surface block mb-1">
              Tên danh mục <span className="text-error">*</span>
            </label>
            <input
              required
              type="text"
              value={formName}
              onChange={(e) => {
                const val = e.target.value;
                setFormName(val);
                setFormIconKey(inferIconKeyFromName(val));
              }}
              placeholder="Ví dụ: Món kho đậm đà, Salad thanh mát..."
              className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="font-semibold text-on-surface block mb-1">Phân loại hệ thống</label>
            <select
              value={formType}
              onChange={(e) => setFormType(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs font-semibold text-on-surface focus:outline-none focus:border-primary cursor-pointer"
            >
              <option value="recipe">Công thức nấu ăn (recipe)</option>
              <option value="food_type">Nhóm thực phẩm (food_type)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-on-surface block">
              Biểu tượng gợi ý (Lucide)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {CATEGORY_ICON_PRESETS.map((preset) => {
                const selected = formIconKey === preset.key;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => setFormIconKey(preset.key)}
                    className={cn(
                      'p-2 rounded-xl border text-left flex items-center gap-2 cursor-pointer transition-colors',
                      selected
                        ? 'bg-secondary-container text-on-secondary-container border-primary'
                        : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low'
                    )}
                  >
                    <span className="shrink-0">
                      {renderIcon(preset.key, { className: 'w-4 h-4' })}
                    </span>
                    <span className="text-[11px] font-medium truncate">{preset.label}</span>
                  </button>
                );
              })}
            </div>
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
