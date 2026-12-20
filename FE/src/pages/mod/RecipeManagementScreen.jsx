import { useRef, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import {
  categoriesApi,
  ingredientsApi,
  recipeImageUrl,
  recipesApi,
} from '../../api';
import { useAuth } from '../../context/AuthContext';
import {
  ActionIcon,
  AdminPageHeader,
  ApiErrorBanner,
  ConfirmDialog,
  DataTable,
  Drawer,
  FilterToolbar,
  SectionSwitch,
  Modal,
  StatusPill,
  SuperAdminReadOnlyBanner,
  ToastBanner,
} from '../../components/admin/AdminPrimitives';
import { ImageUploadField } from '../../components/ui/OperationalHelpers';
import { cn } from '../../utils/adminHelpers';

function formatMacro(val, unit = 'g') {
  if (val === null || val === undefined) return 'Chưa đo';
  return `${Number(val).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ${unit}`;
}

export const RecipeManagementScreen = ({ readOnly = false }) => {
  const { isSuperAdmin, hasPermission } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;
  const canWrite = !isReadOnly && hasPermission('nutri_write');
  const canPublish =
    !isReadOnly && (hasPermission('nutri_write') || hasPermission('content_approve'));

  const [recipes, setRecipes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [allIngredients, setAllIngredients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  // Detail Drawer state (always fetches getRecipeById)
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailRecipe, setDetailRecipe] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Create / Edit Modal state (Edit always fetches getRecipeById & blocks save until loaded)
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState(null);
  const [editLoading, setEditLoading] = useState(false);
  const [editLoadError, setEditLoadError] = useState('');
  const [modalError, setModalError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Confirm delete dialog
  const [recipeToDelete, setRecipeToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Form fields
  const [formTitle, setFormTitle] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formStatus, setFormStatus] = useState('draft');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formInstructions, setFormInstructions] = useState('');
  const [formIngredients, setFormIngredients] = useState([]);
  const [pickIngredientId, setPickIngredientId] = useState('');
  const [pickQuantityG, setPickQuantityG] = useState(100);

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [recipeList, categoryList, ingList] = await Promise.all([
        recipesApi.getRecipes(),
        categoriesApi.getCategories(),
        ingredientsApi.getIngredients(),
      ]);
      const cats = Array.isArray(categoryList) ? categoryList : [];
      const ings = Array.isArray(ingList) ? ingList : [];
      setRecipes(Array.isArray(recipeList) ? recipeList : []);
      setCategories(cats);
      setAllIngredients(ings);
      if (cats.length > 0) {
        setFormCategoryId((prev) => prev || String(cats[0].id));
      }
      if (ings.length > 0) {
        setPickIngredientId((prev) => prev || String(ings[0].id));
      }
    } catch (err) {
      setError(err.message || 'Chưa tải được danh sách công thức.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const detailRequest = useRef(0);
  const editRequest = useRef(0);
  const loadRecipeDetail = useCallback(async (id) => {
    const request = ++detailRequest.current;
    setDetailLoading(true);
    setDetailError('');
    try {
      const full = await recipesApi.getRecipeById(id);
      if (request !== detailRequest.current) return;
      if (!full) {
        setDetailError('Không tìm thấy thông tin chi tiết công thức.');
        return;
      }
      const size = Math.max(1, Number(full.servings) || 1);
      setDetailRecipe({
        ...full,
        ingredients: full.ingredients?.map(item => ({
          ...item,
          quantityG: item.quantityG == null ? null : Number((item.quantityG / size).toFixed(2)),
          kcal: item.kcal == null ? null : Number((item.kcal / size).toFixed(1)),
          proteinG: item.proteinG == null ? null : Number((item.proteinG / size).toFixed(1)),
          fiberG: item.fiberG == null ? null : Number((item.fiberG / size).toFixed(1)),
        })),
      });
    } catch (err) {
      if (request !== detailRequest.current) return;
      setDetailError(err.message || 'Không thể tải chi tiết nguyên liệu công thức.');
    } finally {
      if (request === detailRequest.current) setDetailLoading(false);
    }
  }, []);

  const openDetailDrawer = (recipe) => {
    setDetailRecipe(recipe);
    setDetailOpen(true);
    loadRecipeDetail(recipe.id);
  };

  const loadEditIngredients = useCallback(async (recipeId) => {
    const request = ++editRequest.current;
    setEditLoading(true);
    setEditLoadError('');
    try {
      const full = await recipesApi.getRecipeById(recipeId);
      if (request !== editRequest.current) return;
      if (!full) {
        setEditLoadError('Không tìm thấy dữ liệu công thức để chỉnh sửa.');
        return;
      }
      setEditingRecipe(full);
      setFormTitle(full.title || '');
      setFormCategoryId(String(full.categoryId || categories[0]?.id || ''));
      setFormStatus(full.status || 'draft');
      setFormImageUrl(full.imageUrl || '');
      setFormInstructions(full.instructions || '');
      setFormIngredients(
        (Array.isArray(full.ingredients) ? full.ingredients : []).map((ri) => ({
          ingredientId: ri.ingredientId,
          ingredientName: ri.name || ri.ingredientName || `Nguyên liệu #${ri.ingredientId}`,
          quantityG: Number((Number(ri.quantityG) / Math.max(1, full.servings || 1)).toFixed(2)),
        }))
      );
    } catch (err) {
      if (request !== editRequest.current) return;
      setEditLoadError(
        err.message || 'Không thể tải danh sách nguyên liệu hiện có. Đã khóa lưu để tránh mất dữ liệu.'
      );
    } finally {
      if (request === editRequest.current) setEditLoading(false);
    }
  }, [categories]);

  const openCreateModal = () => {
    if (!canWrite) return;
    editRequest.current++;
    setEditingRecipe(null);
    setEditLoading(false);
    setEditLoadError('');
    setModalError('');
    setFormTitle('');
    setFormCategoryId(categories[0]?.id ? String(categories[0].id) : '');
    setFormStatus('draft');
    setFormImageUrl('');
    setFormInstructions('');
    setFormIngredients([]);
    setIsFormModalOpen(true);
  };

  const openEditModal = (recipe) => {
    if (!canWrite) return;
    setDetailOpen(false);
    setEditingRecipe(recipe);
    setModalError('');
    setFormTitle(recipe.title || '');
    setFormCategoryId(String(recipe.categoryId || categories[0]?.id || ''));
    setFormStatus(recipe.status || 'draft');
    setFormImageUrl(recipe.imageUrl || '');
    setFormInstructions(recipe.instructions || '');
    setFormIngredients([]);
    setIsFormModalOpen(true);
    loadEditIngredients(recipe.id);
  };

  const handleAddIngredientRow = () => {
    const ingId = parseInt(pickIngredientId, 10);
    const qty = Number(pickQuantityG);
    if (!ingId || Number.isNaN(qty) || qty <= 0) {
      setModalError('Vui lòng chọn nguyên liệu và nhập khối lượng > 0 gram.');
      return;
    }
    const found = allIngredients.find((i) => i.id === ingId);
    if (!found) return;

    setModalError('');
    setFormIngredients((prev) => {
      const exists = prev.find((x) => x.ingredientId === ingId);
      if (exists) {
        return prev.map((x) =>
          x.ingredientId === ingId ? { ...x, quantityG: qty } : x
        );
      }
      return [
        ...prev,
        { ingredientId: ingId, ingredientName: found.name, quantityG: qty },
      ];
    });
  };

  const handleUpdateIngredientQty = (ingId, nextQty) => {
    const qty = Number(nextQty);
    setFormIngredients((prev) =>
      prev.map((x) =>
        x.ingredientId === ingId
          ? { ...x, quantityG: Number.isNaN(qty) ? 0 : qty }
          : x
      )
    );
  };

  const handleRemoveIngredientRow = (ingId) => {
    setFormIngredients((prev) => prev.filter((x) => x.ingredientId !== ingId));
  };

  // Live macro & micronutrient preview per serving
  const liveNutritionPreview = useMemo(() => {
    if (formIngredients.length === 0) {
      return { kcal: 0, protein: 0, carb: 0, fat: 0, fiber: null, iron: 0, b12: 0, calcium: 0, zinc: 0 };
    }
    const ingMap = new Map(allIngredients.map((i) => [i.id, i]));
    let kcal = 0;
    let protein = 0;
    let carb = 0;
    let fat = 0;
    let fiber = 0;
    let allHaveFiber = true;
    let iron = 0;
    let b12 = 0;
    let calcium = 0;
    let zinc = 0;

    for (const row of formIngredients) {
      const ing = ingMap.get(row.ingredientId);
      if (!ing) continue;
      const factor = (Number(row.quantityG) || 0) / 100;
      kcal += (Number(ing.kcalPer100g) || 0) * factor;
      protein += (Number(ing.proteinPer100g) || 0) * factor;
      carb += (Number(ing.carbPer100g) || 0) * factor;
      fat += (Number(ing.fatPer100g) || 0) * factor;
      if (ing.fiberPer100g !== null && ing.fiberPer100g !== undefined) {
        fiber += Number(ing.fiberPer100g) * factor;
      } else {
        allHaveFiber = false;
      }
      iron += (Number(ing.ironPer100g) || 0) * factor;
      b12 += (Number(ing.b12Per100g) || 0) * factor;
      calcium += (Number(ing.calciumPer100g) || 0) * factor;
      zinc += (Number(ing.zincPer100g) || 0) * factor;
    }

    return {
      kcal: Math.round(kcal),
      protein: Math.round(protein * 10) / 10,
      carb: Math.round(carb * 10) / 10,
      fat: Math.round(fat * 10) / 10,
      fiber: allHaveFiber ? Math.round(fiber * 10) / 10 : null,
      iron: Math.round(iron * 100) / 100,
      b12: Math.round(b12 * 100) / 100,
      calcium: Math.round(calcium * 10) / 10,
      zinc: Math.round(zinc * 100) / 100,
    };
  }, [formIngredients, allIngredients]);

  const handleSaveRecipe = async (e) => {
    e.preventDefault();
    if (!canWrite) return;

    // CRITICAL guard: never save an edit while detail ingredients failed or are still loading
    if (editingRecipe && (editLoading || editLoadError)) {
      setModalError('Vui lòng đợi tải xong nguyên liệu hiện có trước khi lưu cập nhật.');
      return;
    }

    if (!formTitle.trim()) {
      setModalError('Tên công thức không được để trống.');
      return;
    }
    if (!formInstructions.trim()) {
      setModalError('Hướng dẫn chế biến không được để trống.');
      return;
    }

    const categoryIdInt = parseInt(formCategoryId, 10);
    if (!categoryIdInt) {
      setModalError('Vui lòng chọn hoặc tạo ít nhất 1 danh mục trước khi lưu công thức.');
      return;
    }

    if (formIngredients.some((i) => !Number.isFinite(Number(i.quantityG)) || Number(i.quantityG) < 0.01)) {
      setModalError('Khối lượng mỗi nguyên liệu phải lớn hơn 0 gram.');
      return;
    }

    if (formStatus === 'published' && formIngredients.length === 0) {
      setModalError(
        'Công thức chưa liên kết nguyên liệu nào nên chưa thể xuất bản (thiếu dữ liệu Calo & Dị ứng). Hãy thêm nguyên liệu hoặc chọn "Lưu nháp".'
      );
      return;
    }

    try {
      setIsSubmitting(true);
      setModalError('');
      const payload = {
        title: formTitle.trim(),
        categoryId: categoryIdInt,
        servings: 1,
        status: formStatus,
        imageUrl: formImageUrl.trim() || null,
        instructions: formInstructions.trim(),
        ingredients: formIngredients.map((i) => ({
          ingredientId: i.ingredientId,
          quantityG: Number(i.quantityG),
        })),
      };

      if (editingRecipe) {
        await recipesApi.updateRecipe(editingRecipe.id, payload);
        setToast(`Đã cập nhật công thức "${payload.title}".`);
      } else {
        await recipesApi.createRecipe(payload);
        setToast(`Đã tạo công thức "${payload.title}".`);
      }

      setIsFormModalOpen(false);
      await fetchAll();
    } catch (err) {
      setModalError(err.message || 'Không thể lưu công thức.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (recipe) => {
    if (!canPublish) return;
    const nextStatus = recipe.status === 'published' ? 'hidden' : 'published';
    try {
      setError('');
      await recipesApi.updateStatus(recipe.id, nextStatus);
      setToast(
        nextStatus === 'published'
          ? `Đã xuất bản công thức "${recipe.title}".`
          : `Đã ẩn công thức "${recipe.title}".`
      );
      await fetchAll();
      if (detailOpen && detailRecipe?.id === recipe.id) {
        loadRecipeDetail(recipe.id);
      }
    } catch (err) {
      setError(err.message || 'Không thể đổi trạng thái công thức.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!canWrite || !recipeToDelete) return;
    try {
      setDeleting(true);
      setDeleteError('');
      await recipesApi.deleteRecipe(recipeToDelete.id);
      setToast(`Đã xóa / ẩn công thức "${recipeToDelete.title}".`);
      if (detailRecipe?.id === recipeToDelete.id) {
        setDetailOpen(false);
        setDetailRecipe(null);
      }
      setRecipeToDelete(null);
      await fetchAll();
    } catch (err) {
      setDeleteError(err.message || 'Lỗi khi xóa công thức.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredRecipes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recipes.filter((r) => {
      const matchesSearch =
        !q ||
        String(r.title || '').toLowerCase().includes(q) ||
        String(r.author || '').toLowerCase().includes(q) ||
        String(r.category || '').toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || r.status === statusFilter;
      const matchesCategory =
        categoryFilter === 'all' ||
        String(r.categoryId) === String(categoryFilter) ||
        r.category === categoryFilter;
      return matchesSearch && matchesStatus && matchesCategory;
    });
  }, [recipes, searchQuery, statusFilter, categoryFilter]);

  const stats = useMemo(() => {
    const published = recipes.filter((r) => r.status === 'published').length;
    const pending = recipes.filter((r) => r.status === 'pending_verification').length;
    return { published, pending };
  }, [recipes]);

  const columns = [
    {
      key: 'title',
      label: 'Công thức',
      render: (recipe) => {
        const imgSrc = recipe.imageUrl ? recipeImageUrl(recipe.imageUrl) : '';
        return (
          <div className="flex items-center gap-2.5 min-w-[170px] max-w-[230px]">
            {imgSrc ? (
              <img
                src={imgSrc}
                alt=""
                className="w-11 h-11 rounded-xl object-cover border border-outline-variant bg-surface-container-low shrink-0"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-surface-container-low border border-outline-variant text-primary flex items-center justify-center shrink-0">
                <UtensilsCrossed className="w-4 h-4" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <button type="button" onClick={(event) => { event.stopPropagation(); openDetailDrawer(recipe); }}
                className="text-left text-sm font-semibold text-on-surface hover:text-primary hover:underline">
                {recipe.title}
              </button>
              <p className="text-[11px] text-on-surface-variant font-mono">
                {recipe.id} • 1 người • {recipe.publishedAt}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      key: 'author',
      label: 'Tác giả',
      render: (r) => (
        <span
          title={r.author || 'VeggieAI Chef'}
          className="inline-block max-w-[120px] truncate align-middle text-xs font-medium text-on-surface"
        >
          {r.author || 'VeggieAI Chef'}
        </span>
      ),
    },
    {
      key: 'category',
      label: 'Danh mục',
      render: (r) => (
        <span
          title={r.category}
          className="inline-block max-w-[145px] truncate align-middle px-2.5 py-1 rounded-full bg-surface-container-low border border-outline-variant text-xs font-medium text-on-surface"
        >
          {r.category}
        </span>
      ),
    },
    {
      key: 'nutrition',
      label: 'Dinh dưỡng / phần',
      render: (r) => Number(r.kcalPerServing) > 0 ? (
        <div className="font-mono text-xs tabular-nums whitespace-nowrap">
          <span className="font-bold text-primary">{formatMacro(r.kcalPerServing, 'kcal')}</span>
          <span className="block text-[11px] text-on-surface-variant">
            Đạm {formatMacro(r.proteinG)} · Carb {formatMacro(r.carbG)} · Béo {formatMacro(r.fatG)}
          </span>
        </div>
      ) : <span className="text-xs font-medium text-tertiary">Thiếu dữ liệu</span>,
    },
    {
      key: 'status',
      label: 'Trạng thái',
      render: (r) => <StatusPill status={r.status} />,
    },
    {
      key: 'actions',
      label: 'Thao tác',
      align: 'right',
      render: (recipe) => (
        <div
          className="flex items-center justify-end gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <ActionIcon
            icon={<Eye className="w-4 h-4" aria-hidden="true" />}
            label="Xem chi tiết"
            onClick={() => openDetailDrawer(recipe)}
          />
          {canWrite && (
            <ActionIcon
              icon={<Pencil className="w-4 h-4" aria-hidden="true" />}
              label="Chỉnh sửa công thức"
              tone="primary"
              onClick={() => openEditModal(recipe)}
            />
          )}
          {canPublish && (
            <ActionIcon
              icon={
                recipe.status === 'published' ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                )
              }
              label={recipe.status === 'published' ? 'Ẩn công thức' : 'Xuất bản công thức'}
              onClick={() => handleToggleStatus(recipe)}
            />
          )}
          {canWrite && (
            <ActionIcon
              icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
              label="Xóa công thức"
              tone="danger"
              onClick={() => {
                setDeleteError('');
                setRecipeToDelete(recipe);
              }}
            />
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />

      <AdminPageHeader
        title="Kho công thức"
        actions={
          <>
            <button
              type="button"
              onClick={fetchAll}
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
                <span>Thêm công thức mới</span>
              </button>
            )}
          </>
        }
      />

      <ToastBanner message={toast} onClose={() => setToast('')} />
      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchAll} />

      <SectionSwitch
        label="Trạng thái công thức"
        selected={statusFilter}
        onSelect={setStatusFilter}
        items={[
          { id: 'all', label: 'Tất cả', count: !loading && !error ? recipes.length : null },
          { id: 'published', label: 'Đã xuất bản', count: !loading && !error ? stats.published : null },
          { id: 'pending_verification', label: 'Chờ duyệt', count: !loading && !error ? stats.pending : null },
          { id: 'draft', label: 'Nháp' },
          { id: 'hidden', label: 'Đã ẩn' },
        ]}
      />

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm công thức hoặc tác giả"
        filters={[
          {
            key: 'category',
            label: 'Danh mục',
            value: categoryFilter,
            defaultValue: 'all',
            onChange: setCategoryFilter,
            options: [
              { value: 'all', label: 'Tất cả danh mục' },
              ...categories.map((c) => ({ value: String(c.id), label: c.name })),
            ],
          },
        ]}
        resultCount={filteredRecipes.length}
        onReset={() => {
          setSearchQuery('');
          setStatusFilter('all');
          setCategoryFilter('all');
        }}
      />

      <DataTable
        columns={columns}
        rows={filteredRecipes}
        loading={loading}
        onRowClick={openDetailDrawer}
        emptyTitle="Chưa có công thức phù hợp"
        emptyDescription={statusFilter === 'pending_verification' && !searchQuery && categoryFilter === 'all'
          ? 'Công thức gửi duyệt sẽ hiện ở đây.'
          : 'Thử đổi bộ lọc hoặc từ khóa.'}
      />

      {/* Detail Drawer */}
      <Drawer
        isOpen={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailRecipe?.title || 'Chi tiết công thức'}
        subtitle={
          detailRecipe
            ? `${detailRecipe.id} • Tác giả: ${detailRecipe.author || 'VeggieAI Chef'} • 1 người`
            : ''
        }
        headerBadge={detailRecipe && <StatusPill status={detailRecipe.status} />}
        error={detailError}
        widthClass="max-w-2xl"
        footer={
          detailRecipe && (
            <>
              {detailError && (
                <button
                  type="button"
                  onClick={() => loadRecipeDetail(detailRecipe.id)}
                  className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface-container-low text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tải lại chi tiết</span>
                </button>
              )}
              {canWrite && (
                <button
                  type="button"
                  onClick={() => openEditModal(detailRecipe)}
                  className="h-9 px-4 rounded-xl border border-outline-variant bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Chỉnh sửa công thức</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailOpen(false)}
                className="h-9 px-4 rounded-xl bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </>
          )
        }
      >
        {detailRecipe && (
          <div className="space-y-5">
            {detailRecipe.imageUrl && (
              <img
                src={recipeImageUrl(detailRecipe.imageUrl)}
                alt={detailRecipe.title}
                className="w-full h-52 object-cover rounded-2xl border border-outline-variant bg-surface-container-low"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            )}

            {/* Macros Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-2xl bg-surface-container-low border border-outline-variant text-center">
              <div>
                <span className="text-[11px] text-on-surface-variant block">Năng lượng / phần</span>
                <span className="text-base font-bold text-primary font-mono tabular-nums">
                  {Number(detailRecipe.kcalPerServing) > 0 ? formatMacro(detailRecipe.kcalPerServing, 'kcal') : 'Chưa có'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-on-surface-variant block">Đạm</span>
                <span className="text-base font-bold text-on-surface font-mono tabular-nums">
                  {Number(detailRecipe.kcalPerServing) > 0 ? formatMacro(detailRecipe.proteinG) : '—'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-on-surface-variant block">Carb</span>
                <span className="text-base font-bold text-on-surface font-mono tabular-nums">
                  {Number(detailRecipe.kcalPerServing) > 0 ? formatMacro(detailRecipe.carbG) : '—'}
                </span>
              </div>
              <div>
                <span className="text-[11px] text-on-surface-variant block">Chất béo</span>
                <span className="text-base font-bold text-on-surface font-mono tabular-nums">
                  {Number(detailRecipe.kcalPerServing) > 0 ? formatMacro(detailRecipe.fatG) : '—'}
                </span>
              </div>
            </div>

            {/* Full Micronutrients */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-2">
                Vi chất cho 1 người
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { label: 'Chất xơ', val: formatMacro(detailRecipe.fiberG, 'g') },
                  { label: 'Sắt (Fe)', val: formatMacro(detailRecipe.ironMg ?? 0, 'mg') },
                  { label: 'Vitamin B12', val: formatMacro(detailRecipe.b12Mcg ?? 0, 'µg') },
                  { label: 'Canxi (Ca)', val: formatMacro(detailRecipe.calciumMg ?? 0, 'mg') },
                  { label: 'Kẽm (Zn)', val: formatMacro(detailRecipe.zincMg ?? 0, 'mg') },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant text-center"
                  >
                    <span className="text-[10px] text-on-surface-variant uppercase block">
                      {m.label}
                    </span>
                    <span className="font-mono font-semibold text-xs text-on-surface tabular-nums">
                      {m.val}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Ingredients Breakdown (from getRecipeById) */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-2">
                Nguyên liệu cho 1 người{' '}
                {Array.isArray(detailRecipe.ingredients)
                  ? `(${detailRecipe.ingredients.length})`
                  : ''}
              </h4>
              {detailLoading ? (
                <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant flex items-center gap-2 text-xs text-on-surface-variant">
                  <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden="true" />
                  <span>Đang tải chi tiết nguyên liệu từ máy chủ...</span>
                </div>
              ) : Array.isArray(detailRecipe.ingredients) && detailRecipe.ingredients.length > 0 ? (
                <div className="divide-y divide-outline-variant/60 rounded-xl border border-outline-variant bg-surface-container-low/50 px-3.5">
                  {detailRecipe.ingredients.map((ri) => (
                    <div
                      key={ri.ingredientId}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-semibold text-on-surface">
                          {ri.name || ri.ingredientName || `Nguyên liệu #${ri.ingredientId}`}
                        </span>
                        {ri.dataSource && (
                          <span className="block text-[10px] text-on-surface-variant font-mono">
                            {ri.dataSource}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-on-surface-variant tabular-nums">
                        <b className="text-primary">{ri.quantityG ?? "—"} g</b> • {ri.kcal ?? "—"} kcal •{' '}
                        {ri.proteinG ?? "—"} g đạm
                        {ri.fiberG !== null && ri.fiberG !== undefined
                          ? ` • ${ri.fiberG}g xơ`
                          : ''}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-xs text-on-surface-variant">
                  Công thức chưa liên kết nguyên liệu nào.
                </div>
              )}
            </div>

            {/* Instructions */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant mb-2">
                Hướng dẫn chế biến
              </h4>
              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant text-xs sm:text-sm text-on-surface leading-relaxed whitespace-pre-line">
                {detailRecipe.instructions || 'Chưa có hướng dẫn chi tiết.'}
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={isFormModalOpen && canWrite}
        onClose={() => !isSubmitting && setIsFormModalOpen(false)}
        title={editingRecipe ? 'Cập nhật công thức món chay' : 'Tạo công thức món chay mới'}
        subtitle={
          editingRecipe
            ? `Đang chỉnh sửa ${editingRecipe.id} — Nguyên liệu được nạp đầy đủ trước khi lưu`
            : 'Liên kết nguyên liệu chuẩn để hệ thống tự động tính dinh dưỡng'
        }
        size="lg"
        error={modalError || editLoadError}
        footer={
          <>
            {editingRecipe && editLoadError && (
              <button
                type="button"
                onClick={() => loadEditIngredients(editingRecipe.id)}
                className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface-container-low text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Thử tải lại nguyên liệu</span>
              </button>
            )}
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsFormModalOpen(false)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="recipe-form"
              disabled={
                isSubmitting ||
                (Boolean(editingRecipe) && (editLoading || Boolean(editLoadError)))
              }
              className="h-9 px-5 rounded-xl bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>
                {isSubmitting
                  ? 'Đang lưu...'
                  : editLoading
                  ? 'Đang tải nguyên liệu...'
                  : editingRecipe
                  ? 'Lưu cập nhật'
                  : 'Tạo công thức'}
              </span>
            </button>
          </>
        }
      >
        <form id="recipe-form" onSubmit={handleSaveRecipe} className="space-y-4 text-xs">
          {editingRecipe && editLoading && (
            <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant flex items-center gap-2.5 text-xs text-primary font-semibold">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              <span>
                Đang tải đầy đủ nguyên liệu của công thức từ máy chủ để bảo toàn dữ liệu...
              </span>
            </div>
          )}

          <div>
            <label className="font-semibold text-on-surface block mb-1">
              Tên công thức <span className="text-error">*</span>
            </label>
            <input
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="VD: Đậu hũ non sốt nấm hương"
              className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="font-semibold text-on-surface block mb-1">
                Danh mục <span className="text-error">*</span>
              </label>
              <select
                value={formCategoryId}
                onChange={(e) => setFormCategoryId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs font-semibold text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className="font-semibold text-on-surface block mb-1">Định lượng</span>
              <p className="py-2">Cho 1 người</p>
            </div>
            <div>
              <label className="font-semibold text-on-surface block mb-1">Trạng thái</label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs font-semibold text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="published">Xuất bản ngay</option>
                <option value="pending_verification">Chờ kiểm duyệt</option>
                <option value="draft">Lưu nháp</option>
                <option value="hidden">Tạm ẩn</option>
              </select>
            </div>
          </div>

          <ImageUploadField
            label="Ảnh đại diện món ăn (URL hoặc tải ảnh lên Server)"
            value={formImageUrl}
            onChange={setFormImageUrl}
          />

          {/* Ingredient Linking + Live Macro Preview */}
          <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="font-semibold text-primary">
                Nguyên liệu cho 1 người ({formIngredients.length})
              </label>
              <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                Dự tính/KP: <b className="text-primary">{liveNutritionPreview.kcal} kcal</b> • P:{' '}
                {liveNutritionPreview.protein}g • C: {liveNutritionPreview.carb}g • F:{' '}
                {liveNutritionPreview.fat}g
              </span>
            </div>

            {formStatus === 'published' && formIngredients.length === 0 && !editLoading && (
              <div className="p-2.5 rounded-lg bg-[var(--va-warn-bg)] border border-outline-variant text-[11px] text-on-surface flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-tertiary shrink-0" aria-hidden="true" />
                <span>
                  Cần ít nhất 1 nguyên liệu để tính dinh dưỡng trước khi chọn trạng thái Xuất bản.
                </span>
              </div>
            )}

            {allIngredients.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={pickIngredientId}
                  onChange={(e) => setPickIngredientId(e.target.value)}
                  disabled={Boolean(editingRecipe) && editLoading}
                  className="flex-1 min-w-[180px] h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs text-on-surface"
                >
                  {allIngredients.map((ing) => (
                    <option key={ing.id} value={ing.id}>
                      {ing.name} ({ing.kcalPer100g} kcal/100g)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={pickQuantityG}
                  onChange={(e) => setPickQuantityG(e.target.value)}
                  placeholder="Gram"
                  disabled={Boolean(editingRecipe) && editLoading}
                  className="w-24 h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
                <button
                  type="button"
                  onClick={handleAddIngredientRow}
                  disabled={Boolean(editingRecipe) && editLoading}
                  className="h-9 px-3 rounded-lg bg-primary text-on-primary font-semibold text-xs cursor-pointer disabled:opacity-50"
                >
                  + Thêm (g)
                </button>
              </div>
            )}

            {formIngredients.length > 0 && (
              <div className="space-y-1.5">
                {formIngredients.map((item) => (
                  <div
                    key={item.ingredientId}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant"
                  >
                    <span className="font-semibold text-on-surface truncate">
                      {item.ingredientName}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={item.quantityG}
                        onChange={(e) =>
                          handleUpdateIngredientQty(item.ingredientId, e.target.value)
                        }
                        aria-label={`Khối lượng ${item.ingredientName}`}
                        className="w-20 h-7 px-2 rounded-md bg-surface-container-low border border-outline-variant font-mono text-xs text-right text-primary font-bold"
                      />
                      <span className="text-[11px] font-mono text-on-surface-variant">g</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveIngredientRow(item.ingredientId)}
                        className="text-error hover:underline font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="font-semibold text-on-surface block mb-1">
              Hướng dẫn chế biến chi tiết <span className="text-error">*</span>
            </label>
            <textarea
              required
              rows={4}
              value={formInstructions}
              onChange={(e) => setFormInstructions(e.target.value)}
              placeholder="Các bước sơ chế, chế biến và bảo quản..."
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs sm:text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </Modal>

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        isOpen={Boolean(recipeToDelete)}
        onClose={() => !deleting && setRecipeToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Xác nhận xóa công thức"
        description={
          recipeToDelete
            ? `Xóa công thức "${recipeToDelete.title}" khỏi hệ thống? Nếu công thức đã gắn với nhật ký bữa ăn của người dùng, hệ thống sẽ tự động chuyển sang trạng thái "Đã ẩn".`
            : ''
        }
        confirmLabel="Xóa công thức"
        tone="danger"
        loading={deleting}
        error={deleteError}
      />
    </div>
  );
};

export default RecipeManagementScreen;
