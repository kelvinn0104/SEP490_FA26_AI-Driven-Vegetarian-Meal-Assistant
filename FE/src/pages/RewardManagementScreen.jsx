import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Edit3,
  Gift,
  PlusCircle,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { rewardsApi, recipeImageUrl } from '../api';
import { useAuth } from '../context/AuthContext';
import {
  ActionIcon,
  AdminPageHeader,
  ApiErrorBanner,
  AvatarBadge,
  ConfirmDialog,
  EmptyState,
  FilterToolbar,
  LoadingSkeleton,
  SectionSwitch,
  Modal,
  StatusPill,
  SuperAdminReadOnlyBanner,
  ToastBanner,
} from '../components/admin/AdminPrimitives';
import { ImageUploadField } from '../components/ui/OperationalHelpers';
import { cn, formatVnNumber } from '../utils/adminHelpers';

const REWARD_STATUS_LABELS = {
  active: 'Đang khả dụng',
  out_of_stock: 'Hết quà',
  paused: 'Tạm dừng',
};

const CLAIM_STATUS_LABELS = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  delivered: 'Đã giao',
  rejected: 'Từ chối',
};

const CATEGORY_LABELS = {
  voucher: 'Voucher',
  ebook: 'Ebook',
  physical: 'Quà sinh thái',
  seed: 'Hạt giống',
};

export const RewardManagementScreen = ({ readOnly = false }) => {
  const { isSuperAdmin } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;

  const [rewards, setRewards] = useState([]);
  const [claims, setClaims] = useState([]);
  const [stats, setStats] = useState({
    totalRewards: 0,
    availableRewards: 0,
    totalClaimsProcessed: 0,
    pendingClaimsCount: 0,
    totalKarmaPointsCirculated: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [activeTab, setActiveTab] = useState('rewards');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [claimStatusFilter, setClaimStatusFilter] = useState('pending');
  const [searchQuery, setSearchQuery] = useState('');

  // Reward Add/Edit Modal
  const [isRewardModalOpen, setIsRewardModalOpen] = useState(false);
  const [editingReward, setEditingReward] = useState(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formPoints, setFormPoints] = useState(500);
  const [formStock, setFormStock] = useState(50);
  const [formCategory, setFormCategory] = useState('voucher');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formStatus, setFormStatus] = useState('active');
  const [rewardModalError, setRewardModalError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Claim Process Modal
  const [selectedClaim, setSelectedClaim] = useState(null);
  const [claimDecision, setClaimDecision] = useState('approved');
  const [claimNotes, setClaimNotes] = useState('');
  const [claimModalError, setClaimModalError] = useState('');

  // Delete Reward Confirm
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [rewardList, statData, claimList] = await Promise.all([
        rewardsApi.getRewards({
          category: categoryFilter !== 'all' ? categoryFilter : undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
        }),
        rewardsApi.getStats(),
        rewardsApi.getClaims({
          status: claimStatusFilter !== 'all' ? claimStatusFilter : undefined,
        }),
      ]);

      setRewards(Array.isArray(rewardList) ? rewardList : []);
      if (statData) setStats(statData);
      setClaims(Array.isArray(claimList) ? claimList : []);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu kho quà đổi thưởng.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, statusFilter, claimStatusFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const visibleRewards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rewards;
    return rewards.filter(
      (r) =>
        (r.title || '').toLowerCase().includes(q) ||
        (r.description || '').toLowerCase().includes(q)
    );
  }, [rewards, searchQuery]);

  const visibleClaims = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return claims;
    return claims.filter(
      (c) =>
        (c.rewardTitle || '').toLowerCase().includes(q) ||
        (c.userName || '').toLowerCase().includes(q) ||
        (c.userEmail || '').toLowerCase().includes(q)
    );
  }, [claims, searchQuery]);

  const handleOpenCreateReward = () => {
    if (isReadOnly) return;
    setEditingReward(null);
    setFormTitle('');
    setFormDescription('');
    setFormPoints(500);
    setFormStock(50);
    setFormCategory('voucher');
    setFormImageUrl('');
    setFormStatus('active');
    setRewardModalError('');
    setIsRewardModalOpen(true);
  };

  const handleOpenEditReward = (item) => {
    if (isReadOnly) return;
    setEditingReward(item);
    setFormTitle(item.title || '');
    setFormDescription(item.description || '');
    setFormPoints(item.pointsRequired ?? 500);
    setFormStock(item.stockQuantity ?? 0);
    setFormCategory(item.category || 'voucher');
    setFormImageUrl(item.imageUrl || '');
    setFormStatus(item.status || 'active');
    setRewardModalError('');
    setIsRewardModalOpen(true);
  };

  const handleSaveReward = async (e) => {
    e.preventDefault();
    if (isReadOnly) return;

    if (!formTitle.trim()) {
      setRewardModalError('Tiêu đề phần thưởng không được để trống.');
      return;
    }

    const parsedPoints = Number(formPoints);
    if (!Number.isInteger(parsedPoints) || parsedPoints < 50 || parsedPoints > 50000) {
      setRewardModalError('Điểm Mầm Xanh yêu cầu phải là số nguyên từ 50 đến 50.000 điểm.');
      return;
    }

    const parsedStock = Number(formStock);
    if (!Number.isInteger(parsedStock) || parsedStock < 0 || parsedStock > 10000) {
      setRewardModalError('Số lượng tồn kho phải là số nguyên từ 0 đến 10.000.');
      return;
    }

    try {
      setIsSubmitting(true);
      setRewardModalError('');
      const payload = {
        title: formTitle.trim(),
        description: formDescription.trim(),
        pointsRequired: parsedPoints,
        stockQuantity: parsedStock,
        category: formCategory,
        imageUrl: formImageUrl.trim() || null,
        status: formStatus,
      };

      if (editingReward) {
        await rewardsApi.updateReward(editingReward.id, payload);
      } else {
        await rewardsApi.createReward(payload);
      }

      setIsRewardModalOpen(false);
      await fetchData();
      setToast({
        message: editingReward
          ? `Đã cập nhật quà "${formTitle.trim()}".`
          : `Đã thêm quà "${formTitle.trim()}" vào kho.`,
        tone: 'success',
      });
    } catch (err) {
      setRewardModalError(err.message || 'Lỗi khi lưu phần thưởng.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDeleteReward = async () => {
    if (isReadOnly || !deleteTarget) return;
    try {
      setDeleting(true);
      setDeleteError('');
      await rewardsApi.deleteReward(deleteTarget.id);
      const title = deleteTarget.title;
      setDeleteTarget(null);
      await fetchData();
      setToast({ message: `Đã xóa phần thưởng "${title}".`, tone: 'success' });
    } catch (err) {
      setDeleteError(err.message || 'Không thể xóa phần thưởng.');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmProcessClaim = async (e) => {
    e.preventDefault();
    if (isReadOnly || !selectedClaim) return;

    try {
      setIsSubmitting(true);
      setClaimModalError('');
      await rewardsApi.processClaim(selectedClaim.id, {
        decision: claimDecision,
        notes: claimNotes.trim() || null,
      });
      const claimId = selectedClaim.id;
      setSelectedClaim(null);
      await fetchData();
      setToast({
        message: `Đã xử lý yêu cầu đổi quà #${claimId}.`,
        tone: 'success',
      });
    } catch (err) {
      setClaimModalError(err.message || 'Lỗi khi xử lý yêu cầu đổi quà.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />

      <AdminPageHeader
        title="Phần thưởng"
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
                onClick={handleOpenCreateReward}
                className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
                <span>Thêm Phần thưởng Mới</span>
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
        label="Phần thưởng và yêu cầu đổi"
        selected={activeTab}
        onSelect={setActiveTab}
        items={[
          { id: 'rewards', label: 'Phần thưởng' },
          { id: 'claims', label: 'Yêu cầu đổi', count: !loading && !error ? stats.pendingClaimsCount : null },
        ]}
      />

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm phần thưởng hoặc người nhận"
        filters={
          activeTab === 'rewards'
            ? [
                {
                  key: 'category',
                  label: 'Loại quà',
                  value: categoryFilter,
                  onChange: setCategoryFilter,
                  options: [
                    { value: 'all', label: 'Mọi loại quà' },
                    { value: 'voucher', label: 'Voucher' },
                    { value: 'ebook', label: 'Ebook' },
                    { value: 'physical', label: 'Quà sinh thái' },
                    { value: 'seed', label: 'Hạt giống' },
                  ],
                },
                {
                  key: 'status',
                  label: 'Trạng thái',
                  value: statusFilter,
                  onChange: setStatusFilter,
                  options: [
                    { value: 'all', label: 'Mọi trạng thái' },
                    { value: 'active', label: 'Đang khả dụng' },
                    { value: 'out_of_stock', label: 'Hết quà' },
                    { value: 'paused', label: 'Tạm dừng' },
                  ],
                },
              ]
            : [
                {
                  key: 'claimStatus',
                  label: 'Trạng thái',
                  value: claimStatusFilter,
                  onChange: setClaimStatusFilter,
                  options: [
                    { value: 'all', label: 'Mọi trạng thái' },
                    { value: 'pending', label: 'Chờ duyệt' },
                    { value: 'approved', label: 'Đã duyệt' },
                    { value: 'delivered', label: 'Đã giao' },
                    { value: 'rejected', label: 'Từ chối' },
                  ],
                },
              ]
        }
        resultCount={activeTab === 'rewards' ? visibleRewards.length : visibleClaims.length}
        onReset={() => {
          setSearchQuery('');
          if (activeTab === 'rewards') {
            setCategoryFilter('all');
            setStatusFilter('all');
          } else {
            setClaimStatusFilter('pending');
          }
        }}
      />

      {loading ? (
        <LoadingSkeleton rows={4} variant={activeTab === 'rewards' ? 'cards' : 'table'} />
      ) : activeTab === 'rewards' ? (
        visibleRewards.length === 0 ? (
          <div className="rounded-2xl bg-surface border border-outline-variant p-6">
            <EmptyState
              icon={<Gift className="w-6 h-6 text-primary" />}
              title="Chưa có phần thưởng phù hợp"
              description="Thêm phần thưởng mới hoặc thay đổi bộ lọc."
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {visibleRewards.map((item) => {
              const imgSrc = item.imageUrl ? recipeImageUrl(item.imageUrl) : '';
              return (
                <div
                  key={item.id}
                  className="bg-surface rounded-2xl border border-outline-variant flex flex-col overflow-hidden hover:border-primary/40 transition-colors"
                >
                  <div className="h-36 relative bg-surface-container">
                    {imgSrc ? (
                      <img
                        src={imgSrc}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-on-surface-variant/50">
                        <Gift className="w-10 h-10" aria-hidden="true" />
                      </div>
                    )}
                    <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
                      <StatusPill
                        status={item.status === 'out_of_stock' ? 'error' : item.status}
                        label={REWARD_STATUS_LABELS[item.status] || item.status}
                        size="xs"
                      />
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#111a15]/75 text-[#d9ed94] font-mono tabular-nums">
                        {formatVnNumber(item.pointsRequired)} điểm
                      </span>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
                        {CATEGORY_LABELS[item.category] || item.category}
                      </span>
                      <h4 className="font-bold text-sm text-on-surface line-clamp-2 mt-0.5">
                        {item.title}
                      </h4>
                      <p className="text-on-surface-variant line-clamp-2 mt-1">
                        {item.description || 'Không có mô tả.'}
                      </p>
                    </div>

                    <div className="pt-2.5 border-t border-outline-variant flex items-center justify-between">
                      <span className="font-mono text-on-surface-variant tabular-nums">
                        Tồn: <b className="text-on-surface">{item.stockQuantity}</b> · Đổi:{' '}
                        <b className="text-on-surface">{item.claimedQuantity}</b>
                      </span>
                      {!isReadOnly && (
                        <div className="flex items-center gap-1">
                          <ActionIcon
                            icon={<Edit3 className="w-4 h-4" />}
                            label="Chỉnh sửa phần thưởng"
                            tone="primary"
                            onClick={() => handleOpenEditReward(item)}
                          />
                          <ActionIcon
                            icon={<Trash2 className="w-4 h-4" />}
                            label="Xóa phần thưởng"
                            tone="danger"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(item);
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : visibleClaims.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-outline-variant p-6">
          <EmptyState
            icon={<Gift className="w-6 h-6 text-primary" />}
            title="Không có yêu cầu đổi quà phù hợp"
            description="Thử chuyển bộ lọc trạng thái sang Tất cả."
          />
        </div>
      ) : (
        <div className="space-y-3">
          {visibleClaims.map((claim) => (
            <div
              key={claim.id}
              className="bg-surface rounded-2xl border border-outline-variant p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
            >
              <div className="flex items-start gap-3 min-w-0">
                <AvatarBadge
                  name={claim.userName}
                  src={claim.userAvatar}
                  hasCustomAvatar={false}
                  size="md"
                />
                <div className="space-y-1 min-w-0">
                  <span className="font-bold text-primary font-mono block">
                    {formatVnNumber(claim.pointsSpent)} Điểm Mầm Xanh · {claim.claimDate}
                  </span>
                  <h4 className="text-sm font-bold text-on-surface truncate">
                    {claim.rewardTitle}
                  </h4>
                  <p className="text-on-surface-variant truncate">
                    Hội viên: <b className="text-on-surface">{claim.userName}</b> ({claim.userEmail})
                  </p>
                  {claim.notes && (
                    <p className="text-on-surface-variant line-clamp-1">Ghi chú: {claim.notes}</p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <StatusPill
                  status={claim.status}
                  label={CLAIM_STATUS_LABELS[claim.status] || claim.status}
                />
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedClaim(claim);
                      setClaimDecision(
                        claim.status === 'delivered' || claim.status === 'rejected'
                          ? claim.status
                          : 'approved'
                      );
                      setClaimNotes(claim.notes || 'Đã xác nhận và gửi mã quà tặng.');
                      setClaimModalError('');
                    }}
                    className="h-8 px-3.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold cursor-pointer"
                  >
                    Xử lý
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Reward Modal */}
      <Modal
        isOpen={isRewardModalOpen && !isReadOnly}
        onClose={() => setIsRewardModalOpen(false)}
        title={editingReward ? 'Cập nhật Quà tặng' : 'Thêm Phần thưởng Mới'}
        subtitle="Điểm cần đổi 50–50.000 · Tồn kho 0–10.000."
        headerIcon={<Gift className="w-5 h-5" />}
        size="md"
        error={rewardModalError}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsRewardModalOpen(false)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="reward-form"
              disabled={isSubmitting}
              className="h-9 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Đang lưu...' : 'Lưu quà tặng'}
            </button>
          </>
        }
      >
        <form id="reward-form" onSubmit={handleSaveReward} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-on-surface block mb-1">
              Tên phần thưởng <span className="text-error">*</span>
            </label>
            <input
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="VD: Voucher 100.000đ nhà hàng thuần chay"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="font-semibold text-on-surface block mb-1">Mô tả</label>
            <textarea
              rows={2}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-on-surface block mb-1">
                Điểm cần đổi (50–50.000) <span className="text-error">*</span>
              </label>
              <input
                type="number"
                min={50}
                max={50000}
                required
                value={formPoints}
                onChange={(e) => setFormPoints(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm font-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="font-semibold text-on-surface block mb-1">
                Tồn kho (0–10.000) <span className="text-error">*</span>
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                required
                value={formStock}
                onChange={(e) => setFormStock(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm font-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-on-surface block mb-1">Phân loại</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="voucher">Voucher Đối tác</option>
                <option value="ebook">Ebook Dinh dưỡng</option>
                <option value="physical">Quà Sinh thái Eco</option>
                <option value="seed">Hạt giống Rau hữu cơ</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-on-surface block mb-1">Trạng thái</label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="active">Đang khả dụng (active)</option>
                <option value="out_of_stock">Hết quà (out_of_stock)</option>
                <option value="paused">Tạm dừng (paused)</option>
              </select>
            </div>
          </div>

          <ImageUploadField
            label="Hình ảnh phần thưởng (URL hoặc tải ảnh lên)"
            value={formImageUrl}
            onChange={setFormImageUrl}
          />
        </form>
      </Modal>

      {/* Process Claim Modal */}
      <Modal
        isOpen={Boolean(selectedClaim) && !isReadOnly}
        onClose={() => setSelectedClaim(null)}
        title={selectedClaim ? `Xử lý Đổi quà #${selectedClaim.id}` : 'Xử lý Đổi quà'}
        subtitle={
          selectedClaim
            ? `${selectedClaim.userName} · ${selectedClaim.rewardTitle}`
            : undefined
        }
        headerIcon={<Gift className="w-5 h-5" />}
        size="sm"
        error={claimModalError}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedClaim(null)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="process-claim-form"
              disabled={isSubmitting}
              className="h-9 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Đang xử lý...' : 'Xác nhận'}
            </button>
          </>
        }
      >
        {selectedClaim && (
          <form id="process-claim-form" onSubmit={handleConfirmProcessClaim} className="space-y-4 text-xs">
            <div className="flex items-center gap-3 p-3 rounded-xl bg-surface-container-low border border-outline-variant">
              <AvatarBadge
                name={selectedClaim.userName}
                src={selectedClaim.userAvatar}
                hasCustomAvatar={false}
                size="md"
              />
              <div className="min-w-0">
                <p className="font-semibold text-on-surface truncate">{selectedClaim.userName}</p>
                <p className="text-[11px] font-mono text-on-surface-variant truncate">
                  {formatVnNumber(selectedClaim.pointsSpent)} điểm · {selectedClaim.claimDate}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'approved', label: 'Duyệt cấp quà' },
                { id: 'delivered', label: 'Đã giao' },
                { id: 'rejected', label: 'Từ chối' },
              ].map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setClaimDecision(d.id)}
                  className={cn(
                    'p-2.5 rounded-xl border font-semibold cursor-pointer transition-colors',
                    claimDecision === d.id
                      ? d.id === 'rejected'
                        ? 'bg-error-container border-error text-error'
                        : 'bg-secondary-container border-primary text-on-secondary-container'
                      : 'bg-surface-container-lowest border-outline-variant text-on-surface'
                  )}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <div>
              <label className="font-semibold text-on-surface block mb-1">
                Ghi chú hoặc mã voucher gửi người dùng
              </label>
              <textarea
                rows={3}
                value={claimNotes}
                onChange={(e) => setClaimNotes(e.target.value)}
                placeholder="Ghi chú hoặc mã voucher gửi người dùng..."
                className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Reward Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError('');
        }}
        onConfirm={handleConfirmDeleteReward}
        title="Xóa phần thưởng"
        description={
          deleteTarget
            ? `Xóa phần thưởng "${deleteTarget.title}" khỏi kho quà?`
            : ''
        }
        confirmLabel="Xóa phần thưởng"
        tone="danger"
        loading={deleting}
        error={deleteError}
      />
    </div>
  );
};
