import { ReviewImage } from '../../components/admin/AdminPrimitives';
import { staffSearch } from '../../utils/staffInput';
import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  Edit3,
  Eye,
  Package,
  PlusCircle,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { productScansApi, recipeImageUrl } from '../../api';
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
  StatusPill,
  SuperAdminReadOnlyBanner,
  ToastBanner,
} from '../../components/admin/AdminPrimitives';
import { ImageUploadField } from '../../components/ui/OperationalHelpers';
import { cn, formatVnNumber } from '../../utils/adminHelpers';

const VEGAN_STATUS_LABELS = {
  vegan: 'Thuần chay',
  vegetarian: 'Chay Sữa/Trứng',
  non_vegan: 'Có chất động vật',
  pending_review: 'Chờ thẩm định',
};

const CATEGORY_OPTIONS = [
  { value: 'beverage', label: 'Đồ uống & Sữa hạt' },
  { value: 'snack', label: 'Bánh kẹo & Ăn vặt' },
  { value: 'sauce', label: 'Nước chấm & Gia vị' },
  { value: 'instant', label: 'Đồ ăn liền' },
  { value: 'condiment', label: 'Gia vị & Nước sốt' },
  { value: 'noodle', label: 'Mì & Đồ khô' },
  { value: 'canned', label: 'Đồ hộp' },
  { value: 'dairy_alt', label: 'Phô mai & Bơ thực vật' },
  { value: 'supplement', label: 'Viên uống Dinh dưỡng' },
];

const CATEGORY_LABELS = Object.fromEntries(
  CATEGORY_OPTIONS.map((opt) => [opt.value, opt.label])
);

const parseCommaList = (raw) =>
  String(raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export const VeganProductScannerScreen = ({ readOnly = false }) => {
  const { isSuperAdmin } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;

  const [products, setProducts] = useState([]);
  const [stats, setStats] = useState({
    totalProducts: 0,
    verifiedVeganCount: 0,
    verifiedVegetarianCount: 0,
    flaggedNonVeganCount: 0,
    pendingReviewCount: 0,
    totalScansRecorded: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [activeTab, setActiveTab] = useState(() => new URLSearchParams(location.search).get('filter') === 'queue' ? 'queue' : 'catalog');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Add / Edit Modal
  const [isAddEditOpen, setIsAddEditOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formModalError, setFormModalError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formName, setFormName] = useState('');
  const [formBarcode, setFormBarcode] = useState('');
  const [formBrand, setFormBrand] = useState('');
  const [formCategory, setFormCategory] = useState('beverage');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formLabelImageUrl, setFormLabelImageUrl] = useState('');
  const [formIngredientRaw, setFormIngredientRaw] = useState('');
  const [formFlaggedInput, setFormFlaggedInput] = useState('');
  const [formVeganStatus, setFormVeganStatus] = useState('vegan');
  const [formNutritionistNotes, setFormNutritionistNotes] = useState('');

  // Review / Visual Label Inspection Modal
  const [selectedReviewItem, setSelectedReviewItem] = useState(null);
  const [reviewVerdict, setReviewVerdict] = useState('vegan');
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewFlaggedInput, setReviewFlaggedInput] = useState('');
  const [reviewModalError, setReviewModalError] = useState('');

  // Delete ConfirmDialog
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const listRequest = useRef(0);
  const fetchData = useCallback(async () => {
    const request = ++listRequest.current;
    try {
      setLoading(true);
      setError('');
      const effectiveStatus =
        activeTab === 'queue'
          ? 'pending_review'
          : statusFilter !== 'all'
          ? statusFilter
          : undefined;

      const [listRes, statsRes] = await Promise.all([
        productScansApi.getProducts({
          status: effectiveStatus,
          category: categoryFilter !== 'all' ? categoryFilter : undefined,
        }),
        productScansApi.getStats(),
      ]);

      if (request !== listRequest.current) return;
      setProducts(Array.isArray(listRes) ? listRes : []);
      if (statsRes) setStats(statsRes);
    } catch (err) {
      if (request !== listRequest.current) return;
      setError(err.message || 'Không thể tải dữ liệu thẩm định nhãn sản phẩm.');
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [activeTab, statusFilter, categoryFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const visibleProducts = useMemo(() => {
    const match = staffSearch(searchQuery);
    return products.filter(
      (p) =>
        match(p.id, p.productName, p.brand, p.barcode, p.ingredientListRaw)
    );
  }, [products, searchQuery]);

  const handleOpenAdd = () => {
    if (isReadOnly) return;
    setEditingItem(null);
    setFormName('');
    setFormBarcode('');
    setFormBrand('');
    setFormCategory('beverage');
    setFormImageUrl('');
    setFormLabelImageUrl('');
    setFormIngredientRaw('');
    setFormFlaggedInput('');
    setFormVeganStatus('pending_review');
    setFormNutritionistNotes('');
    setFormModalError('');
    setIsAddEditOpen(true);
  };

  const handleOpenEdit = (item) => {
    if (isReadOnly) return;
    setEditingItem(item);
    setFormName(item.productName || '');
    setFormBarcode(item.barcode || '');
    setFormBrand(item.brand || '');
    setFormCategory(item.category || 'beverage');
    setFormImageUrl(item.imageUrl || '');
    setFormLabelImageUrl(item.labelImageUrl || '');
    setFormIngredientRaw(item.ingredientListRaw || '');
    setFormFlaggedInput(
      Array.isArray(item.flaggedNonVeganIngredients)
        ? item.flaggedNonVeganIngredients.join(', ')
        : ''
    );
    setFormVeganStatus(item.veganStatus || 'pending_review');
    setFormNutritionistNotes(item.nutritionistNotes || '');
    setFormModalError('');
    setIsAddEditOpen(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    if (isReadOnly) return;

    if (!formName.trim()) {
      setFormModalError('Tên sản phẩm không được để trống.');
      return;
    }
    if (isSubmitting) return;
    if (formBarcode.trim() && products.some(p => p.id !== editingItem?.id && p.barcode === formBarcode.trim())) {
      setFormModalError('Mã vạch đã có trong danh sách. Kiểm tra lại sản phẩm.');
      return;
    }
    if (!formIngredientRaw.trim()) {
      setFormModalError('Bảng thành phần trên bao bì không được để trống.');
      return;
    }

    try {
      setIsSubmitting(true);
      setFormModalError('');
      const parsedFlags = parseCommaList(formFlaggedInput);
      const payload = {
        productName: formName.trim(),
        barcode: formBarcode.trim() || null,
        brand: formBrand.trim(),
        category: formCategory,
        imageUrl: formImageUrl.trim() || null,
        labelImageUrl: formLabelImageUrl.trim() || null,
        ingredientListRaw: formIngredientRaw.trim(),
        // On edit, always send array (even []) so BE preserves manual edits instead of overwriting via AutoDetectAnimalAdditives
        flaggedNonVeganIngredients: editingItem
          ? parsedFlags
          : parsedFlags.length > 0
          ? parsedFlags
          : null,
        veganStatus: formVeganStatus,
        nutritionistNotes: formNutritionistNotes.trim() || null,
      };

      if (editingItem) {
        await productScansApi.updateProduct(editingItem.id, payload);
      } else {
        await productScansApi.createProduct(payload);
      }

      setIsAddEditOpen(false);
      await fetchData();
      setToast({
        message: editingItem
          ? `Đã cập nhật sản phẩm "${formName.trim()}".`
          : `Đã thêm sản phẩm "${formName.trim()}" vào kho thẩm định.`,
        tone: 'success',
      });
    } catch (err) {
      setFormModalError(err.message || 'Lỗi khi lưu sản phẩm đóng gói.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (isReadOnly || !deleteTarget) return;
    try {
      setDeleting(true);
      setDeleteError('');
      await productScansApi.deleteProduct(deleteTarget.id);
      const name = deleteTarget.productName;
      setDeleteTarget(null);
      await fetchData();
      setToast({ message: `Đã xóa sản phẩm "${name}".`, tone: 'success' });
    } catch (err) {
      setDeleteError(err.message || 'Không thể xóa sản phẩm.');
    } finally {
      setDeleting(false);
    }
  };

  const handleOpenReview = (item) => {
    setSelectedReviewItem(item);
    setReviewVerdict(item.veganStatus === 'pending_review' ? '' : item.veganStatus || '');
    setReviewNotes(item.nutritionistNotes || '');
    setReviewFlaggedInput(
      Array.isArray(item.flaggedNonVeganIngredients)
        ? item.flaggedNonVeganIngredients.join(', ')
        : ''
    );
    setReviewModalError('');
  };

  const handleConfirmReview = async (e) => {
    e.preventDefault();
    if (isReadOnly || !selectedReviewItem || isSubmitting) return;
    if (!reviewVerdict) {
      setReviewModalError('Chọn kết quả sau khi đối chiếu thành phần trên nhãn.');
      return;
    }

    try {
      setIsSubmitting(true);
      setReviewModalError('');
      const flaggedList = parseCommaList(reviewFlaggedInput);

      await productScansApi.reviewProduct(selectedReviewItem.id, {
        verdict: reviewVerdict,
        nutritionistNotes: reviewNotes.trim() || null,
        flaggedIngredients: flaggedList,
      });

      const name = selectedReviewItem.productName;
      setSelectedReviewItem(null);
      await fetchData();
      setToast({ message: `Đã lưu kết quả thẩm định "${name}".`, tone: 'success' });
    } catch (err) {
      setReviewModalError(err.message || 'Lỗi khi thẩm định nhãn sản phẩm.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusPillTone = (status) => {
    if (status === 'vegan') return 'vegan';
    if (status === 'non_vegan') return 'non_vegan';
    if (status === 'vegetarian') return 'uncertain';
    return 'pending_review';
  };

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />

      <AdminPageHeader
        title="Thẩm định nhãn"
        actions={
          <>
            <button
              type="button"
              onClick={fetchData}
              disabled={loading}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Làm mới</span>
            </button>
            {!isReadOnly && (
              <button
                type="button"
                onClick={handleOpenAdd}
                className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
                <span>Thêm sản phẩm</span>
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

      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchData} />

      <SectionSwitch
        label="Kho sản phẩm và hàng đợi"
        selected={activeTab}
        onSelect={setActiveTab}
        items={[
          { id: 'catalog', label: 'Kho sản phẩm' },
          { id: 'queue', label: 'Chờ thẩm định', count: !loading && !error ? stats.pendingReviewCount : null },
        ]}
      />

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm tên sản phẩm hoặc mã vạch"
        filters={[
          ...(activeTab === 'catalog'
            ? [
                {
                  key: 'status',
                  label: 'Kết quả',
                  value: statusFilter,
                  onChange: setStatusFilter,
                  options: [
                    { value: 'all', label: 'Mọi chứng nhận' },
                    { value: 'vegan', label: 'Thuần chay' },
                    { value: 'vegetarian', label: 'Chay Sữa/Trứng' },
                    { value: 'non_vegan', label: 'Có chất động vật' },
                    { value: 'pending_review', label: 'Chờ thẩm định' },
                  ],
                },
              ]
            : []),
          {
            key: 'category',
            label: 'Ngành hàng',
            value: categoryFilter,
            onChange: setCategoryFilter,
            options: [
              { value: 'all', label: 'Mọi ngành hàng' },
              ...CATEGORY_OPTIONS,
            ],
          },
        ]}
        resultCount={visibleProducts.length}
        onReset={() => {
          setSearchQuery('');
          setStatusFilter('all');
          setCategoryFilter('all');
        }}
      />

      {loading ? (
        <LoadingSkeleton rows={4} variant="cards" />
      ) : visibleProducts.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-outline-variant p-6">
          <EmptyState
            icon={<Package className="w-6 h-6 text-primary" />}
            title="Chưa có sản phẩm phù hợp"
            description="Thử điều chỉnh bộ lọc ngành hàng, trạng thái hoặc thêm sản phẩm mới."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleProducts.map((item) => {
            const frontImg = item.imageUrl ? recipeImageUrl(item.imageUrl) : '';
            return (
              <div
                key={item.id}
                className="bg-surface rounded-2xl border border-outline-variant flex flex-col overflow-hidden hover:border-primary/40 transition-colors"
              >
                <div className="h-44 relative bg-surface-container-low">
                  {frontImg ? (
                    <ReviewImage
                      src={frontImg}
                      alt={item.productName}
                      className="w-full h-full object-contain p-2"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-on-surface-variant/50">
                      <Package className="w-10 h-10" aria-hidden="true" />
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-lg bg-[#111a15]/75 text-white text-[11px] font-mono font-semibold">
                      {item.barcode || 'Chưa có mã vạch'}
                    </span>
                    <StatusPill
                      status={getStatusPillTone(item.veganStatus)}
                      label={VEGAN_STATUS_LABELS[item.veganStatus] || item.veganStatus}
                      size="xs"
                    />
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-primary uppercase truncate">
                        {item.brand || 'Chưa rõ hãng'}
                      </span>
                      <span className="text-[10px] font-medium text-on-surface-variant shrink-0">
                        {item.categoryLabel || CATEGORY_LABELS[item.category] || item.category}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-on-surface line-clamp-1">
                      {item.productName}
                    </h3>
                    <p className="text-on-surface-variant line-clamp-2 bg-surface-container-low/70 p-2.5 rounded-xl border border-outline-variant/60">
                      <b className="text-on-surface">Thành phần:</b> {item.ingredientListRaw}
                    </p>
                    {item.flaggedNonVeganIngredients?.length > 0 && (
                      <p className="text-error font-semibold line-clamp-2">
                        Phụ gia cảnh báo: {item.flaggedNonVeganIngredients.join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-outline-variant flex items-center justify-between">
                    <span className="text-on-surface-variant font-mono">
                      {formatVnNumber(item.scanCount || 0)} lượt quét
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenReview(item)}
                        className="h-8 px-3 rounded-xl border border-outline-variant bg-surface-container-low hover:bg-surface-container font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isReadOnly ? 'Xem nhãn' : 'Thẩm định'}</span>
                      </button>
                      {!isReadOnly && (
                        <>
                          <ActionIcon
                            icon={<Edit3 className="w-4 h-4" />}
                            label="Chỉnh sửa sản phẩm"
                            tone="primary"
                            onClick={() => handleOpenEdit(item)}
                          />
                          <ActionIcon
                            icon={<Trash2 className="w-4 h-4" />}
                            label="Xóa sản phẩm"
                            tone="danger"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(item);
                            }}
                          />
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        isOpen={isAddEditOpen && !isReadOnly}
        onClose={() => setIsAddEditOpen(false)}
        title={
          editingItem
            ? 'Cập nhật Sản phẩm Đóng gói'
            : 'Thêm sản phẩm'
        }
        subtitle="Đối chiếu bảng thành phần trước khi kết luận."
        headerIcon={<ScanLine className="w-5 h-5" />}
        size="lg"
        error={formModalError}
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
              form="product-scan-form"
              disabled={isSubmitting}
              className="h-9 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Đang lưu...' : 'Lưu sản phẩm'}
            </button>
          </>
        }
      >
        <form id="product-scan-form" onSubmit={handleSaveProduct} className="space-y-4 text-xs">
          <div>
            <label htmlFor="VeganProductScanner-formName" className="font-semibold text-on-surface block mb-1">
              Tên sản phẩm <span className="text-error">*</span>
            </label>
            <input id="VeganProductScanner-formName"
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="VD: Sữa hạt óc chó hạnh nhân không đường"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="VeganProductScanner-formBarcode" className="font-semibold text-on-surface block mb-1">Mã vạch</label>
              <input id="VeganProductScanner-formBarcode"
                type="text"
                value={formBarcode}
                onChange={(e) => setFormBarcode(e.target.value)}
                placeholder="893..."
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm font-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label htmlFor="VeganProductScanner-formBrand" className="font-semibold text-on-surface block mb-1">Thương hiệu</label>
              <input id="VeganProductScanner-formBrand"
                type="text"
                value={formBrand}
                onChange={(e) => setFormBrand(e.target.value)}
                placeholder="VD: TH True Nut"
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label htmlFor="VeganProductScanner-formCategory" className="font-semibold text-on-surface block mb-1">Ngành hàng</label>
              <select id="VeganProductScanner-formCategory"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ImageUploadField
              label="Ảnh mặt trước bao bì"
              value={formImageUrl}
              onChange={setFormImageUrl}
            />
            <ImageUploadField
              label="Ảnh bảng thành phần"
              value={formLabelImageUrl}
              onChange={setFormLabelImageUrl}
            />
          </div>

          <div>
            <label htmlFor="VeganProductScanner-formIngredientRaw" className="font-semibold text-on-surface block mb-1">
              Bảng thành phần trên bao bì <span className="text-error">*</span>
            </label>
            <textarea id="VeganProductScanner-formIngredientRaw"
              rows={3}
              required
              value={formIngredientRaw}
              onChange={(e) => setFormIngredientRaw(e.target.value)}
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="VeganProductScanner-formFlaggedInput" className="font-semibold text-on-surface block mb-1">
              Phụ gia động vật / thành phần cảnh báo (cách nhau bằng dấu phẩy)
            </label>
            <input id="VeganProductScanner-formFlaggedInput"
              type="text"
              value={formFlaggedInput}
              onChange={(e) => setFormFlaggedInput(e.target.value)}
              placeholder="VD: Gelatin, Carmine E120, Whey (để trống nếu không có)"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="VeganProductScanner-formVeganStatus" className="font-semibold text-on-surface block mb-1">Kết quả thẩm định</label>
            <select id="VeganProductScanner-formVeganStatus"
              value={formVeganStatus}
              onChange={(e) => setFormVeganStatus(e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm font-semibold text-on-surface focus:outline-none focus:border-primary cursor-pointer"
            >
              <option value="vegan">Thuần chay</option>
              <option value="vegetarian">Chay Sữa / Trứng</option>
              <option value="non_vegan">Không Thuần Chay</option>
              <option value="pending_review">Chờ thẩm định</option>
            </select>
          </div>

          <div>
            <label htmlFor="VeganProductScanner-formNutritionistNotes" className="font-semibold text-on-surface block mb-1">Ghi chú chuyên môn</label>
            <textarea id="VeganProductScanner-formNutritionistNotes"
              rows={2}
              value={formNutritionistNotes}
              onChange={(e) => setFormNutritionistNotes(e.target.value)}
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </Modal>

      {/* Review / Visual Label Inspection Modal */}
      <Modal
        isOpen={Boolean(selectedReviewItem)}
        onClose={() => setSelectedReviewItem(null)}
        title={selectedReviewItem?.productName || 'Thẩm định nhãn sản phẩm'}
        subtitle={
          selectedReviewItem
            ? `${selectedReviewItem.brand || 'Chưa rõ hãng'} · Mã vạch: ${
                selectedReviewItem.barcode || 'Chưa có'
              }`
            : undefined
        }
        headerIcon={<ShieldCheck className="w-5 h-5" />}
        size="lg"
        error={reviewModalError}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedReviewItem(null)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Đóng
            </button>
            {!isReadOnly && (
              <button
                type="submit"
                form="review-product-form"
                disabled={isSubmitting}
                className="h-9 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Đang gửi...' : 'Lưu kết quả'}
              </button>
            )}
          </>
        }
      >
        {selectedReviewItem && (
          <form id="review-product-form" onSubmit={handleConfirmReview} className="space-y-4 text-xs">
            {/* Side-by-side Front Package & Ingredient Label Inspection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                  Ảnh bao bì mặt trước
                </span>
                {selectedReviewItem.imageUrl ? (
                  <ReviewImage
                    src={recipeImageUrl(selectedReviewItem.imageUrl)}
                    alt={`${selectedReviewItem.productName} - Bao bì`}
                    className="w-full h-44 object-cover rounded-xl border border-outline-variant bg-surface-container-low"
                  />
                ) : (
                  <div className="w-full h-44 rounded-xl border border-dashed border-outline-variant bg-surface-container-low flex flex-col items-center justify-center text-on-surface-variant gap-1">
                    <Package className="w-6 h-6 opacity-50" aria-hidden="true" />
                    <span>Chưa có ảnh bao bì</span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                  Ảnh bảng nhãn thành phần (OCR)
                </span>
                {selectedReviewItem.labelImageUrl ? (
                  <ReviewImage
                    src={recipeImageUrl(selectedReviewItem.labelImageUrl)}
                    alt={`${selectedReviewItem.productName} - Nhãn thành phần`}
                    className="w-full h-44 object-cover rounded-xl border border-outline-variant bg-surface-container-low"
                  />
                ) : (
                  <div className="w-full h-44 rounded-xl border border-dashed border-outline-variant bg-surface-container-low flex flex-col items-center justify-center text-on-surface-variant gap-1">
                    <ScanLine className="w-6 h-6 opacity-50" aria-hidden="true" />
                    <span>Chưa có ảnh chụp nhãn</span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">
                Danh sách thành phần ghi nhận
              </span>
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant font-mono text-on-surface leading-relaxed">
                {selectedReviewItem.ingredientListRaw || 'Chưa có văn bản thành phần.'}
              </div>
            </div>

            {!isReadOnly ? (
              <>
                <div className="space-y-1.5">
                  <span className="block font-semibold text-on-surface">Kết luận chứng nhận</span>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'vegan', label: 'Thuần chay' },
                      { id: 'vegetarian', label: 'Chay Sữa/Trứng' },
                      { id: 'non_vegan', label: 'Có Động Vật' },
                    ].map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        aria-pressed={reviewVerdict === v.id}
                        onClick={() => { setReviewVerdict(v.id); setReviewModalError(""); }}
                        className={cn(
                          'p-2.5 rounded-xl border font-semibold cursor-pointer transition-colors',
                          reviewVerdict === v.id
                            ? v.id === 'non_vegan'
                              ? 'bg-error-container border-error text-error'
                              : 'bg-secondary-container border-primary text-on-secondary-container'
                            : 'bg-surface-container-lowest border-outline-variant text-on-surface hover:bg-surface-container-low'
                        )}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="VeganProductScanner-reviewFlaggedInput" className="font-semibold text-on-surface block mb-1">
                    Phụ gia động vật phát hiện (cách nhau bằng dấu phẩy)
                  </label>
                  <input id="VeganProductScanner-reviewFlaggedInput"
                    type="text"
                    value={reviewFlaggedInput}
                    onChange={(e) => setReviewFlaggedInput(e.target.value)}
                    placeholder="VD: Gelatin, E120, Whey..."
                    className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>

                <div>
                  <label htmlFor="VeganProductScanner-reviewNotes" className="font-semibold text-on-surface block mb-1">
                    Nhận xét thẩm định
                  </label>
                  <textarea id="VeganProductScanner-reviewNotes"
                    rows={3}
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
              </>
            ) : (
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-on-surface">Trạng thái:</span>
                  <StatusPill
                    status={getStatusPillTone(selectedReviewItem.veganStatus)}
                    label={
                      VEGAN_STATUS_LABELS[selectedReviewItem.veganStatus] ||
                      selectedReviewItem.veganStatus
                    }
                  />
                </div>
                {selectedReviewItem.flaggedNonVeganIngredients?.length > 0 && (
                  <p className="text-error font-semibold">
                    Phụ gia cảnh báo:{' '}
                    {selectedReviewItem.flaggedNonVeganIngredients.join(', ')}
                  </p>
                )}
                <p className="text-on-surface">
                  <b>Nhận xét Mod:</b>{' '}
                  {selectedReviewItem.nutritionistNotes || 'Chưa có nhận xét.'}
                </p>
              </div>
            )}
          </form>
        )}
      </Modal>

      {/* Delete Product Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError('');
        }}
        onConfirm={handleConfirmDelete}
        title="Xóa sản phẩm khỏi kho thẩm định"
        description={
          deleteTarget
            ? `Xóa sản phẩm "${deleteTarget.productName}" khỏi cơ sở dữ liệu?`
            : ''
        }
        confirmLabel="Xóa sản phẩm"
        tone="danger"
        loading={deleting}
        error={deleteError}
      />
    </div>
  );
};
