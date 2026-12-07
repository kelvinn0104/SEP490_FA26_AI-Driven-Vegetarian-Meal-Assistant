import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { ingredientsApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { exportToCsv } from '../../utils/exportUtils';
import {
  ActionIcon,
  AdminPageHeader,
  ApiErrorBanner,
  ConfirmDialog,
  DataTable,
  Drawer,
  FilterToolbar,
  Modal,
  SuperAdminReadOnlyBanner,
  ToastBanner,
} from '../../components/admin/AdminPrimitives';
import { cn } from '../../utils/adminHelpers';

const NUTRIENT_BOUNDS = [
  { key: 'kcalPer100g', label: 'Calo (kcal)', min: 0, max: 2000 },
  { key: 'proteinPer100g', label: 'Protein (g)', min: 0, max: 100 },
  { key: 'carbPer100g', label: 'Carb (g)', min: 0, max: 100 },
  { key: 'fatPer100g', label: 'Fat (g)', min: 0, max: 100 },
  { key: 'fiberPer100g', label: 'Chất xơ (g)', min: 0, max: 100, nullable: true },
  { key: 'ironPer100g', label: 'Sắt Fe (mg)', min: 0, max: 500 },
  { key: 'b12Per100g', label: 'Vitamin B12 (µg)', min: 0, max: 500 },
  { key: 'calciumPer100g', label: 'Canxi Ca (mg)', min: 0, max: 5000 },
  { key: 'zincPer100g', label: 'Kẽm Zn (mg)', min: 0, max: 500 },
];

function validateIngredientPayload(fields) {
  if (!String(fields.name || '').trim()) {
    return 'Tên nguyên liệu không được để trống.';
  }

  for (const rule of NUTRIENT_BOUNDS) {
    const raw = fields[rule.key];
    if (rule.nullable && (raw === '' || raw === null || raw === undefined)) {
      continue;
    }
    const num = Number(raw);
    if (raw === '' || raw === null || raw === undefined || Number.isNaN(num)) {
      return `${rule.label} phải là một số hợp lệ.`;
    }
    if (num < rule.min || num > rule.max) {
      return `${rule.label} phải nằm trong khoảng ${rule.min} – ${rule.max}.`;
    }
  }
  return '';
}

function formatFiber(value) {
  if (value === null || value === undefined) return 'Chưa đo';
  return `${Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} g`;
}

export const IngredientManagementScreen = ({ readOnly = false }) => {
  const { isSuperAdmin, hasPermission } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;
  const canWrite = !isReadOnly && hasPermission('nutri_write');

  const [ingredients, setIngredients] = useState([]);
  const [allergies, setAllergies] = useState([]);
  const [standards, setStandards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAllergy, setSelectedAllergy] = useState('all');
  const [sortBy, setSortBy] = useState('default');

  const [isAddEditOpen, setIsAddEditOpen] = useState(false);
  const [isStandardsOpen, setIsStandardsOpen] = useState(false);
  const [ingredientDetail, setIngredientDetail] = useState(null);
  const [editingItem, setEditingItem] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');

  const [itemToDelete, setItemToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const [formName, setFormName] = useState('');
  const [formDataSource, setFormDataSource] = useState('USDA FoodData Central');
  const [formKcal, setFormKcal] = useState('150');
  const [formProtein, setFormProtein] = useState('10');
  const [formCarb, setFormCarb] = useState('15');
  const [formFat, setFormFat] = useState('5');
  const [formFiber, setFormFiber] = useState('');
  const [formIron, setFormIron] = useState('2.5');
  const [formB12, setFormB12] = useState('0');
  const [formCalcium, setFormCalcium] = useState('100');
  const [formZinc, setFormZinc] = useState('1.5');
  const [formAllergyIds, setFormAllergyIds] = useState([]);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [ingList, allList, stdList] = await Promise.all([
        ingredientsApi.getIngredients({
          allergyId: selectedAllergy,
          sortBy: sortBy !== 'default' ? sortBy : undefined,
        }),
        ingredientsApi.getAllergies(),
        ingredientsApi.getNutrientStandards(),
      ]);

      setIngredients(Array.isArray(ingList) ? ingList : []);
      setAllergies(Array.isArray(allList) ? allList : []);
      setStandards(Array.isArray(stdList) ? stdList : []);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu nguyên liệu & vi chất.');
    } finally {
      setLoading(false);
    }
  }, [selectedAllergy, sortBy]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredIngredients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return ingredients;
    return ingredients.filter(
      (i) =>
        String(i.name || '').toLowerCase().includes(q) ||
        String(i.dataSource || '').toLowerCase().includes(q)
    );
  }, [ingredients, searchQuery]);

  const handleOpenAdd = () => {
    if (!canWrite) return;
    setEditingItem(null);
    setModalError('');
    setFormName('');
    setFormDataSource('USDA FoodData Central');
    setFormKcal('150');
    setFormProtein('12');
    setFormCarb('15');
    setFormFat('4');
    setFormFiber('');
    setFormIron('2.5');
    setFormB12('0');
    setFormCalcium('80');
    setFormZinc('1.5');
    setFormAllergyIds([]);
    setIsAddEditOpen(true);
  };

  const handleOpenEdit = (item) => {
    if (!canWrite) return;
    setEditingItem(item);
    setModalError('');
    setFormName(item.name || '');
    setFormDataSource(item.dataSource || 'USDA FoodData Central');
    setFormKcal(String(item.kcalPer100g ?? 0));
    setFormProtein(String(item.proteinPer100g ?? 0));
    setFormCarb(String(item.carbPer100g ?? 0));
    setFormFat(String(item.fatPer100g ?? 0));
    setFormFiber(
      item.fiberPer100g !== null && item.fiberPer100g !== undefined
        ? String(item.fiberPer100g)
        : ''
    );
    setFormIron(String(item.ironPer100g ?? 0));
    setFormB12(String(item.b12Per100g ?? 0));
    setFormCalcium(String(item.calciumPer100g ?? 0));
    setFormZinc(String(item.zincPer100g ?? 0));
    setFormAllergyIds(Array.isArray(item.allergyIds) ? item.allergyIds : []);
    setIsAddEditOpen(true);
  };

  const handleSaveIngredient = async (e) => {
    e.preventDefault();
    if (!canWrite) return;

    const validationMsg = validateIngredientPayload({
      name: formName,
      kcalPer100g: formKcal,
      proteinPer100g: formProtein,
      carbPer100g: formCarb,
      fatPer100g: formFat,
      fiberPer100g: formFiber,
      ironPer100g: formIron,
      b12Per100g: formB12,
      calciumPer100g: formCalcium,
      zincPer100g: formZinc,
    });
    if (validationMsg) {
      setModalError(validationMsg);
      return;
    }

    try {
      setIsSubmitting(true);
      setModalError('');
      const payload = {
        name: formName.trim(),
        dataSource: formDataSource.trim() || 'USDA FoodData Central',
        kcalPer100g: Number(formKcal),
        proteinPer100g: Number(formProtein),
        carbPer100g: Number(formCarb),
        fatPer100g: Number(formFat),
        fiberPer100g: formFiber === '' ? null : Number(formFiber),
        ironPer100g: Number(formIron),
        b12Per100g: Number(formB12),
        calciumPer100g: Number(formCalcium),
        zincPer100g: Number(formZinc),
        allergyIds: formAllergyIds,
      };

      if (editingItem) {
        await ingredientsApi.updateIngredient(editingItem.id, payload);
        setToast(`Đã cập nhật nguyên liệu "${payload.name}".`);
      } else {
        await ingredientsApi.createIngredient(payload);
        setToast(`Đã thêm nguyên liệu "${payload.name}".`);
      }

      setIsAddEditOpen(false);
      await fetchData();
    } catch (err) {
      setModalError(err.message || 'Lỗi khi lưu nguyên liệu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!canWrite || !itemToDelete) return;
    try {
      setDeleting(true);
      setDeleteError('');
      await ingredientsApi.deleteIngredient(itemToDelete.id);
      setToast(`Đã xóa nguyên liệu "${itemToDelete.name}".`);
      setItemToDelete(null);
      await fetchData();
    } catch (err) {
      setDeleteError(
        err.message ||
          'Không thể xóa nguyên liệu (có thể đang được liên kết trong công thức).'
      );
    } finally {
      setDeleting(false);
    }
  };

  const toggleAllergySelection = (allergyId) => {
    setFormAllergyIds((prev) =>
      prev.includes(allergyId)
        ? prev.filter((id) => id !== allergyId)
        : [...prev, allergyId]
    );
  };

  const handleExportCsv = () => {
    exportToCsv(
      'veggieai-ingredients',
      [
        { key: 'id', label: 'ID' },
        { key: 'name', label: 'Tên nguyên liệu' },
        { key: 'dataSource', label: 'Nguồn dữ liệu' },
        { key: 'kcalPer100g', label: 'Kcal/100g' },
        { key: 'proteinPer100g', label: 'Protein(g)' },
        { key: 'carbPer100g', label: 'Carb(g)' },
        { key: 'fatPer100g', label: 'Fat(g)' },
        {
          key: 'fiberPer100g',
          label: 'Chất xơ(g)',
          format: (val) => (val === null || val === undefined ? 'Chưa đo' : val),
        },
        { key: 'ironPer100g', label: 'Fe(mg)' },
        { key: 'b12Per100g', label: 'B12(mcg)' },
        { key: 'calciumPer100g', label: 'Ca(mg)' },
        { key: 'zincPer100g', label: 'Zn(mg)' },
      ],
      filteredIngredients
    );
  };

  const columns = [
    {
      key: 'name',
      label: 'Nguyên liệu & Nguồn',
      render: (item) => (
        <div className="min-w-[180px]">
          <button type="button" onClick={() => setIngredientDetail(item)} className="block text-left text-sm font-semibold hover:text-primary hover:underline">
            {item.name}
          </button>
          {item.dataSource && <span className="block text-xs text-on-surface-variant">{item.dataSource}</span>}
        </div>
      ),
    },
    {
      key: 'kcalPer100g',
      label: 'Calo (100g)',
      align: 'right',
      render: (item) => (
        <span className="font-mono font-semibold text-xs text-on-surface tabular-nums whitespace-nowrap">
          {item.kcalPer100g} kcal
        </span>
      ),
    },
    {
      key: 'proteinPer100g',
      label: 'Đạm',
      align: 'right',
      render: (item) => (
        <span className="font-mono font-bold text-xs text-primary tabular-nums whitespace-nowrap">
          {item.proteinPer100g} g
        </span>
      ),
    },
    {
      key: 'macros',
      label: 'Carb / Fat / Xơ',
      align: 'right',
      render: (item) => (
        <div className="font-mono text-xs tabular-nums whitespace-nowrap">
          <span className="text-on-surface">
            {item.carbPer100g}g / {item.fatPer100g}g
          </span>
          <span
            className={cn(
              'block text-[11px]',
              item.fiberPer100g === null || item.fiberPer100g === undefined
                ? 'text-on-surface-variant italic'
                : 'text-primary font-medium'
            )}
          >
            Xơ: {formatFiber(item.fiberPer100g)}
          </span>
        </div>
      ),
    },
    {
      key: 'micronutrients',
      label: 'Vi chất (B12, Fe, Ca, Zn)',
      render: (item) => (
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums min-w-[200px]">
          <span className="px-2 py-0.5 rounded-md bg-surface-container-low border border-outline-variant">
            B12: {item.b12Per100g}&micro;g
          </span>
          <span className="px-2 py-0.5 rounded-md bg-surface-container-low border border-outline-variant">
            Fe: {item.ironPer100g}mg
          </span>
          <span className="px-2 py-0.5 rounded-md bg-surface-container-low border border-outline-variant">
            Ca: {item.calciumPer100g}mg
          </span>
          <span className="px-2 py-0.5 rounded-md bg-surface-container-low border border-outline-variant">
            Zn: {item.zincPer100g}mg
          </span>
        </div>
      ),
    },
    {
      key: 'allergies',
      label: 'Dị nguyên',
      render: (item) =>
        item.allergies?.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {item.allergies.map((a, idx) => (
              <span
                key={idx}
                className="px-2 py-0.5 rounded-full bg-error-container text-on-error-container text-[10px] font-semibold border border-error/20"
              >
                {a}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-xs text-on-surface-variant">Không</span>
        ),
    },
    ...(canWrite
      ? [
          {
            key: 'actions',
            label: 'Thao tác',
            align: 'right',
            render: (item) => (
              <div className="flex items-center justify-end gap-1">
                <ActionIcon
                  icon={<Pencil className="w-4 h-4" aria-hidden="true" />}
                  label="Hiệu chỉnh nguyên liệu"
                  tone="primary"
                  onClick={() => handleOpenEdit(item)}
                />
                <ActionIcon
                  icon={<Trash2 className="w-4 h-4" aria-hidden="true" />}
                  label="Xóa nguyên liệu"
                  tone="danger"
                  onClick={() => {
                    setDeleteError('');
                    setItemToDelete(item);
                  }}
                />
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />

      <AdminPageHeader
        title="Nguyên liệu"
        actions={
          <>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredIngredients.length === 0}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xuất CSV</span>
            </button>
            <button
              type="button"
              onClick={() => setIsStandardsOpen(true)}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span>Chuẩn RDI</span>
            </button>
            <button
              type="button"
              onClick={fetchData}
              disabled={loading}
              aria-label="Làm mới danh sách nguyên liệu"
              title="Làm mới danh sách nguyên liệu"
              className="h-9 px-3 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} aria-hidden="true" />
            </button>
            {canWrite && (
              <button
                type="button"
                onClick={handleOpenAdd}
                className="h-9 px-4 rounded-xl bg-primary text-on-primary hover:bg-primary-container text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Thêm nguyên liệu</span>
              </button>
            )}
          </>
        }
      />

      <ToastBanner message={toast} onClose={() => setToast('')} />
      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchData} />

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm nguyên liệu hoặc nguồn dữ liệu"
        filters={[
          {
            key: 'allergy',
            label: 'Dị nguyên',
            value: selectedAllergy,
            defaultValue: 'all',
            onChange: setSelectedAllergy,
            options: [
              { value: 'all', label: 'Mọi nhóm dị ứng' },
              ...allergies.map((a) => ({
                value: String(a.id),
                label: `${a.name} (${a.ingredientCount || 0})`,
              })),
            ],
          },
          {
            key: 'sort',
            label: 'Sắp xếp',
            value: sortBy,
            defaultValue: 'default',
            onChange: setSortBy,
            options: [
              { value: 'default', label: 'Mới cập nhật' },
              { value: 'protein_desc', label: 'Giàu Đạm nhất' },
              { value: 'fiber_desc', label: 'Giàu Chất xơ nhất' },
              { value: 'iron_desc', label: 'Giàu Sắt nhất' },
              { value: 'b12_desc', label: 'Giàu Vitamin B12 nhất' },
              { value: 'calcium_desc', label: 'Giàu Canxi nhất' },
              { value: 'zinc_desc', label: 'Giàu Kẽm nhất' },
              { value: 'kcal_asc', label: 'Calo thấp nhất' },
              { value: 'kcal_desc', label: 'Calo cao nhất' },
            ],
          },
        ]}
        resultCount={filteredIngredients.length}
        onReset={() => {
          setSearchQuery('');
          setSelectedAllergy('all');
          setSortBy('default');
        }}
      />

      <DataTable
        columns={columns}
        rows={filteredIngredients}
        loading={loading}
        emptyTitle="Chưa có nguyên liệu phù hợp"
        emptyDescription="Thử chọn nhóm dị nguyên khác hoặc xóa bộ lọc."
      />

      {/* Add / Edit Ingredient Modal */}
      <Modal
        isOpen={isAddEditOpen && canWrite}
        onClose={() => !isSubmitting && setIsAddEditOpen(false)}
        title={editingItem ? 'Hiệu chỉnh Nguyên liệu' : 'Thêm Nguyên liệu Mới'}
        subtitle="Giá trị dinh dưỡng trên 100 g."
        size="lg"
        error={modalError}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsAddEditOpen(false)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="ingredient-form"
              disabled={isSubmitting}
              className="h-9 px-5 rounded-xl bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>{isSubmitting ? 'Đang lưu...' : 'Lưu nguyên liệu'}</span>
            </button>
          </>
        }
      >
        <form id="ingredient-form" onSubmit={handleSaveIngredient} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-on-surface block mb-1">
                Tên nguyên liệu <span className="text-error">*</span>
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="VD: Đậu hũ non ép canxi"
                className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="font-semibold text-on-surface block mb-1">Nguồn dữ liệu</label>
              <input
                type="text"
                value={formDataSource}
                onChange={(e) => setFormDataSource(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant space-y-2.5">
            <span className="font-semibold text-xs text-primary uppercase tracking-wider block">
              Đa lượng trên 100g
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="text-on-surface-variant block mb-1">Calo (0–2000)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="2000"
                  value={formKcal}
                  onChange={(e) => setFormKcal(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
              </div>
              <div>
                <label className="text-on-surface-variant block mb-1">Đạm g (0–100)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={formProtein}
                  onChange={(e) => setFormProtein(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
              </div>
              <div>
                <label className="text-on-surface-variant block mb-1">Carb g (0–100)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={formCarb}
                  onChange={(e) => setFormCarb(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
              </div>
              <div>
                <label className="text-on-surface-variant block mb-1">Fat g (0–100)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={formFat}
                  onChange={(e) => setFormFat(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
              </div>
              <div>
                <label className="text-primary font-semibold block mb-1">
                  Chất xơ g (0–100)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  placeholder="Trống = Chưa đo"
                  value={formFiber}
                  onChange={(e) => setFormFiber(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
              </div>
            </div>
            <p className="text-[11px] text-on-surface-variant">
              Lưu ý: Để trống ô Chất xơ nếu chưa đo (lưu <code>null</code>), nhập <code>0</code> nếu đã đo và bằng 0g.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant space-y-2.5">
            <span className="font-semibold text-xs text-tertiary uppercase tracking-wider block">
              Vi chất trên 100g
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-on-surface-variant block mb-1">Sắt Fe mg (0–500)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="500"
                  value={formIron}
                  onChange={(e) => setFormIron(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
              </div>
              <div>
                <label className="text-on-surface-variant block mb-1">B12 &micro;g (0–500)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="500"
                  value={formB12}
                  onChange={(e) => setFormB12(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
              </div>
              <div>
                <label className="text-on-surface-variant block mb-1">Canxi Ca mg (0–5000)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="5000"
                  value={formCalcium}
                  onChange={(e) => setFormCalcium(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
              </div>
              <div>
                <label className="text-on-surface-variant block mb-1">Kẽm Zn mg (0–500)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="500"
                  value={formZinc}
                  onChange={(e) => setFormZinc(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant font-mono text-xs text-on-surface"
                />
              </div>
            </div>
          </div>

          {allergies.length > 0 && (
            <div className="p-3.5 rounded-xl bg-surface-container-low/70 border border-outline-variant space-y-2">
              <span className="font-semibold text-xs text-error uppercase tracking-wider block">
                Nhóm dị ứng liên quan
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {allergies.map((a) => {
                  const isChecked = formAllergyIds.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleAllergySelection(a.id)}
                      className={cn(
                        'px-3 py-2 rounded-xl border text-xs font-semibold text-left cursor-pointer transition-colors',
                        isChecked
                          ? 'bg-error-container text-on-error-container border-error/40'
                          : 'bg-surface-container-lowest text-on-surface border-outline-variant hover:bg-surface-container-low'
                      )}
                    >
                      {isChecked ? '✓ ' : ''}
                      {a.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      </Modal>

      <Drawer
        isOpen={Boolean(ingredientDetail)}
        title={ingredientDetail?.name}
        subtitle="Giá trị trên 100 g"
        onClose={() => setIngredientDetail(null)}
        footer={canWrite && ingredientDetail && (
          <button type="button" className="va-button" onClick={() => handleOpenEdit(ingredientDetail)}>
            Chỉnh sửa nguyên liệu
          </button>
        )}
      >
        {ingredientDetail && (
          <div className="space-y-4">
            {ingredientDetail.allergies?.length > 0 && (
              <p className="rounded-lg bg-error-container p-3 text-sm text-on-error-container">
                <strong>Dị nguyên</strong> · {ingredientDetail.allergies.join(', ')}
              </p>
            )}
            <dl className="va-surface grid grid-cols-2 gap-px overflow-hidden bg-outline-variant sm:grid-cols-3">
              {NUTRIENT_BOUNDS.map(({ key, label }) => (
                <div key={key} className="min-w-0 bg-surface p-3">
                  <dt className="text-xs text-on-surface-variant">{label}</dt>
                  <dd className="mt-1 text-base font-semibold tabular-nums">
                    {ingredientDetail[key] == null ? 'Chưa đo' : Number(ingredientDetail[key]).toLocaleString('vi-VN')}
                  </dd>
                </div>
              ))}
            </dl>
            {ingredientDetail.dataSource && <p className="text-sm text-on-surface-variant">Nguồn · {ingredientDetail.dataSource}</p>}
          </div>
        )}
      </Drawer>

      {/* RDI Standards Drawer */}
      <Drawer
        isOpen={isStandardsOpen}
        onClose={() => setIsStandardsOpen(false)}
        title="Chuẩn Nhu cầu Khuyến nghị Vi chất (RDI)"
        subtitle="Dùng để đối chiếu khi thẩm định nguyên liệu."
        widthClass="max-w-2xl"
        footer={
          <button
            type="button"
            onClick={() => setIsStandardsOpen(false)}
            className="h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
          >
            Đóng
          </button>
        }
      >
        {standards.length === 0 ? (
          <p className="text-center text-on-surface-variant text-xs py-8">
            Chưa có chuẩn RDI trong cơ sở dữ liệu.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-outline-variant overflow-x-auto" tabIndex={0} role="region" aria-label="Bảng nhu cầu vi chất">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-low text-on-surface-variant uppercase font-semibold border-b border-outline-variant">
                  <tr>
                    <th className="py-2.5 px-3">Đối tượng</th>
                    <th className="py-2.5 px-3 text-right">Sắt (Fe)</th>
                    <th className="py-2.5 px-3 text-right">B12</th>
                    <th className="py-2.5 px-3 text-right">Canxi</th>
                    <th className="py-2.5 px-3 text-right">Kẽm</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {standards.map((s) => (
                    <tr key={s.id} className="hover:bg-surface-container-low/40">
                      <td className="py-2.5 px-3">
                        <span className="font-semibold text-on-surface block">
                          {s.gender === 'male' ? 'Nam' : 'Nữ'} ({s.ageFrom}–{s.ageTo} tuổi)
                        </span>
                        {s.note && (
                          <span className="text-[11px] text-on-surface-variant block mt-0.5">
                            {s.note}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {s.ironMg} mg
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {s.b12Mcg} &micro;g
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {s.calciumMg} mg
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {s.zincMg} mg
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Drawer>

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        isOpen={Boolean(itemToDelete)}
        onClose={() => !deleting && setItemToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Xác nhận xóa nguyên liệu"
        description={
          itemToDelete
            ? `Xóa nguyên liệu "${itemToDelete.name}" khỏi thư viện dinh dưỡng? Các công thức đang liên kết có thể bị ảnh hưởng nếu chưa gỡ liên kết.`
            : ''
        }
        confirmLabel="Xóa nguyên liệu"
        tone="danger"
        loading={deleting}
        error={deleteError}
      />
    </div>
  );
};
