import { staffSearch } from '../utils/staffInput';
import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  CheckCircle2,
  Eye,
  Inbox,
  MessageSquareWarning,
  RefreshCw,
  Star,
} from 'lucide-react';
import { feedbacksApi } from '../api';
import { useAuth } from '../context/AuthContext';
import {
  AdminPageHeader,
  ApiErrorBanner,
  AvatarBadge,
  PagedTable,
  FilterToolbar,
  SectionSwitch,
  Modal,
  StatusPill,
  SuperAdminReadOnlyBanner,
  ToastBanner,
} from '../components/admin/AdminPrimitives';
import { cn, formatVnNumber } from '../utils/adminHelpers';

const SPAM_POLICY_CATEGORIES = new Set(['spam', 'offensive', 'inappropriate']);

const STATUS_LABELS = {
  open: 'Chờ xử lý',
  resolved: 'Đã giải quyết',
  dismissed: 'Đã bỏ qua',
  acknowledged: 'Đã ghi nhận',
};

const TARGET_TYPE_LABELS = {
  post: 'Bài viết',
  comment: 'Bình luận',
  recipe: 'Công thức',
  meal_plan: 'Thực đơn AI',
  chat_message: 'Tư vấn AI',
};

export const FeedbackManagementScreen = ({ readOnly = false }) => {
  const { isSuperAdmin } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;

  const [feedbacks, setFeedbacks] = useState([]);
  const [stats, setStats] = useState({
    totalReports: 0,
    openReports: 0,
    resolvedReports: 0,
    dismissedReports: 0,
    nutritionMisinformationCount: 0,
    spamPolicyCount: 0,
    avgAiSatisfaction: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [activeTab, setActiveTab] = useState(() =>
    new URLSearchParams(window.location.search).get('filter') === 'open' ? 'reports' : 'all'
  );
  const [statusFilter, setStatusFilter] = useState(() =>
    new URLSearchParams(window.location.search).get('filter') === 'open' ? 'open' : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedItem, setSelectedItem] = useState(null);
  const [decision, setDecision] = useState('resolved');
  const [resolutionNote, setResolutionNote] = useState('');
  const [hideTarget, setHideTarget] = useState(false);
  const [modalError, setModalError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const listRequest = useRef(0);
  const fetchFeedbacksAndStats = useCallback(async () => {
    const request = ++listRequest.current;
    try {
      setLoading(true);
      setError('');

      // For 'spam_policy' tab, fetch all reports (category undefined) so 'spam', 'offensive', and 'inappropriate' all return
      const categoryParam =
        activeTab === 'nutrition_misinformation' ? 'nutrition_misinformation' : undefined;
      const typeParam =
        activeTab === 'ai_feedback'
          ? 'ai_feedback'
          : ['reports', 'spam_policy', 'nutrition_misinformation'].includes(activeTab)
          ? 'report'
          : undefined;

      const [listRes, statsRes] = await Promise.all([
        feedbacksApi.getFeedbacks({
          type: typeParam,
          category: categoryParam,
          status: statusFilter,
        }),
        feedbacksApi.getStats(),
      ]);

      if (request !== listRequest.current) return;
      setFeedbacks(Array.isArray(listRes) ? listRes : []);
      if (statsRes) setStats(statsRes);
    } catch (err) {
      if (request !== listRequest.current) return;
      setError(err.message || 'Không thể tải danh sách phản hồi & báo cáo.');
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [activeTab, statusFilter]);

  useEffect(() => {
    fetchFeedbacksAndStats();
  }, [fetchFeedbacksAndStats]);

  const visibleFeedbacks = useMemo(() => {
    const match = staffSearch(searchQuery);
    return feedbacks.filter((item) => {
      if (activeTab === 'spam_policy' && !SPAM_POLICY_CATEGORIES.has(item.category)) {
        return false;
      }
      return (
        match(item.id, item.content, item.reporterName, item.reporterEmail, item.targetTitle, item.categoryLabel)
      );
    });
  }, [feedbacks, activeTab, searchQuery]);

  const handleOpenResolve = (item) => {
    setSelectedItem(item);
    setDecision(item.status === 'dismissed' || item.status === 'acknowledged' ? 'dismissed' : 'resolved');
    setResolutionNote(
      item.resolutionNote ||
        'Đã thẩm định phản hồi và cập nhật trạng thái xử lý theo tiêu chuẩn VeggieAI.'
    );
    setHideTarget(false);
    setModalError('');
  };

  const handleConfirmResolve = async (e) => {
    e.preventDefault();
    if (isReadOnly || isSubmitting || !selectedItem || selectedItem.status !== 'open') return;
    if (resolutionNote.length > 500) {
      setModalError('Ghi chú xử lý tối đa 500 ký tự.');
      return;
    }

    try {
      setIsSubmitting(true);
      setModalError('');
      await feedbacksApi.resolveFeedback(
        selectedItem.id,
        {
          decision,
          resolutionNote: resolutionNote.trim() || null,
          hideTargetContent: selectedItem.feedbackType === 'report' && decision === 'resolved' && hideTarget,
        },
        selectedItem.feedbackType
      );

      setSelectedItem(null);
      await fetchFeedbacksAndStats();
      setToast({
        message: `Đã cập nhật xử lý phản hồi #${selectedItem.id}.`,
        tone: 'success',
      });
    } catch (err) {
      if ([404, 409].includes(err.status)) {
        setSelectedItem(null);
        await fetchFeedbacksAndStats();
        setError('Phản hồi đã thay đổi. Vui lòng kiểm tra lại danh sách.');
        return;
      }
      setModalError(err.message || 'Lỗi khi xử lý phản hồi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isSelectedOpen = selectedItem?.status === 'open';
  const canEditSelected = !isReadOnly && isSelectedOpen;

  const columns = [
    {
      key: 'reporter',
      sortField: 'reporterName',
      label: 'Người gửi',
      render: (item) => (
        <div className="flex items-center gap-2.5 min-w-[170px]">
          <AvatarBadge
            name={item.reporterName}
            src={item.reporterAvatar}
            hasCustomAvatar={false}
            size="sm"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-on-surface truncate">
              {item.reporterName || 'Người dùng'}
            </p>
            <p className="text-[11px] text-on-surface-variant font-mono truncate">
              {item.reporterEmail || '—'}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'category',
      label: 'Phân loại & Đối tượng',
      render: (item) => (
        <div className="space-y-1 max-w-[230px]">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant text-[10px] font-semibold text-on-surface">
              {item.categoryLabel || item.category}
            </span>
            <span className="text-[10px] font-mono text-on-surface-variant">
              {TARGET_TYPE_LABELS[item.targetType] || item.targetType} #{item.targetId}
            </span>
          </div>
          <p className="text-xs font-semibold text-on-surface truncate">
            {item.targetTitle || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'content',
      label: 'Nội dung / Đánh giá',
      render: (item) => (
        <div className="max-w-xs space-y-1">
          {item.feedbackType === 'ai_feedback' && item.rating != null && (
            <div className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-tertiary">
              <Star className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>{item.rating}/5</span>
              {item.isAccurate !== null && item.isAccurate !== undefined && (
                <span className="text-on-surface-variant font-sans font-medium">
                  · {item.isAccurate ? 'Chính xác' : 'Cần chỉnh'}
                </span>
              )}
            </div>
          )}
          <p className="text-xs text-on-surface line-clamp-2">
            {item.content || 'Không có mô tả chi tiết.'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Trạng thái',
      render: (item) => (
        <StatusPill
          status={item.status}
          label={STATUS_LABELS[item.status] || item.status}
        />
      ),
    },
    {
      key: 'createdAt',
      sortField: 'createdAt',
      label: 'Thời gian',
      render: (item) => (
        <span className="font-mono text-[11px] text-on-surface-variant whitespace-nowrap">
          {item.createdAt || '—'}
        </span>
      ),
    },
    {
      key: 'action',
      label: 'Thao tác',
      align: 'right',
      render: (item) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleOpenResolve(item);
          }}
          className={cn(
            'h-8 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors',
            !isReadOnly && item.status === 'open'
              ? 'bg-primary hover:bg-primary-container text-on-primary'
              : 'border border-outline-variant bg-surface-container-low hover:bg-surface-container text-on-surface'
          )}
        >
          {!isReadOnly && item.status === 'open' ? (
            <span>Xử lý</span>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Chi tiết</span>
            </>
          )}
        </button>
      ),
    },
  ];

  const tabs = [
    { id: 'all', label: 'Tất cả' },
    { id: 'reports', label: 'Báo cáo' },
    { id: 'nutrition_misinformation', label: 'Dinh dưỡng' },
    { id: 'spam_policy', label: 'Vi phạm' },
    { id: 'ai_feedback', label: 'Phản hồi AI' },
  ];

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />

      <AdminPageHeader
        title="Phản hồi và báo cáo"
        badge={!loading && !error && stats.openReports > 0 ? (
          <button
            type="button"
            className="va-button"
            onClick={() => {
              setActiveTab('reports');
              setStatusFilter('open');
              setSearchQuery('');
            }}
          >
            {formatVnNumber(stats.openReports)} báo cáo đang mở
          </button>
        ) : null}
        actions={
          <button
            type="button"
            onClick={fetchFeedbacksAndStats}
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

      <ApiErrorBanner
        error={error}
        onDismiss={() => setError('')}
        onRetry={fetchFeedbacksAndStats}
      />

      <SectionSwitch
        label="Loại phản hồi"
        selected={activeTab}
        onSelect={setActiveTab}
        items={tabs}
      />

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm phản hồi hoặc người gửi"
        filters={[
          {
            key: 'status',
            label: 'Trạng thái',
            value: statusFilter,
            onChange: setStatusFilter,
            options: [
              { value: 'all', label: 'Mọi trạng thái' },
              { value: 'open', label: 'Chờ xử lý' },
              { value: 'resolved', label: 'Đã giải quyết' },
              { value: 'dismissed', label: 'Đã bỏ qua' },
              { value: 'acknowledged', label: 'Đã ghi nhận (AI)' },
            ],
          },
        ]}
        resultCount={visibleFeedbacks.length}
        onReset={() => {
          setSearchQuery('');
          setStatusFilter('all');
          setActiveTab('all');
        }}
      />

      <PagedTable key={JSON.stringify([activeTab,statusFilter,searchQuery])}
        columns={columns}
        rows={visibleFeedbacks}
        keyField={(row) => `${row.feedbackType}-${row.id}`}
        loading={loading}
        onRowClick={handleOpenResolve}
        emptyTitle="Chưa có phản hồi hoặc báo cáo phù hợp"
        emptyDescription="Thử thay đổi bộ lọc trạng thái hoặc từ khóa tìm kiếm."
      />

      <Modal
        isOpen={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={selectedItem ? `Chi tiết Phản hồi #${selectedItem.id}` : 'Chi tiết Phản hồi'}
        subtitle={
          selectedItem
            ? `${selectedItem.categoryLabel || selectedItem.category} · ${
                TARGET_TYPE_LABELS[selectedItem.targetType] || selectedItem.targetType
              } #${selectedItem.targetId}`
            : undefined
        }
        headerIcon={<MessageSquareWarning className="w-5 h-5" />}
        size="md"
        error={modalError}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedItem(null)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Đóng
            </button>
            {canEditSelected && (
              <button
                type="submit"
                form="resolve-feedback-form"
                disabled={isSubmitting}
                className="h-9 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isSubmitting ? 'Đang lưu...' : 'Xác nhận xử lý'}
              </button>
            )}
          </>
        }
      >
        {selectedItem && (
          <form id="resolve-feedback-form" onSubmit={handleConfirmResolve} className="space-y-4 text-xs">
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <AvatarBadge
                    name={selectedItem.reporterName}
                    src={selectedItem.reporterAvatar}
                    hasCustomAvatar={false}
                    size="sm"
                  />
                  <div>
                    <p className="font-semibold text-on-surface">{selectedItem.reporterName}</p>
                    <p className="text-[11px] font-mono text-on-surface-variant">
                      {selectedItem.createdAt}
                    </p>
                  </div>
                </div>
                <StatusPill
                  status={selectedItem.status}
                  label={STATUS_LABELS[selectedItem.status] || selectedItem.status}
                />
              </div>

              <div className="text-xs text-on-surface">
                <span className="text-on-surface-variant">Đối tượng: </span>
                <b>{selectedItem.targetTitle}</b>
              </div>

              {selectedItem.feedbackType === 'report' && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-surface border border-outline-variant text-on-surface">
                    {selectedItem.reportCount ?? 1} lượt báo cáo
                  </span>
                  {selectedItem.reporterAgeDays != null && (
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-surface border border-outline-variant text-on-surface-variant">
                      Tuổi TK: {selectedItem.reporterAgeDays} ngày
                    </span>
                  )}
                </div>
              )}

              {selectedItem.feedbackType === 'ai_feedback' && selectedItem.rating != null && (
                <div className="flex items-center gap-2 text-xs font-semibold text-tertiary">
                  <Star className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Đánh giá: {selectedItem.rating}/5 sao</span>
                  <span>·</span>
                  <span>{selectedItem.isAccurate ? 'Thông tin chính xác' : 'Cần cải thiện'}</span>
                </div>
              )}

              <p className="p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-on-surface leading-relaxed">
                {selectedItem.content || 'Không có nội dung mô tả.'}
              </p>
            </div>

            {canEditSelected ? (
              <div className="space-y-3.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDecision('resolved')}
                    className={cn(
                      'p-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                      decision === 'resolved'
                        ? 'bg-secondary-container border-primary text-on-secondary-container'
                        : 'bg-surface-container-lowest border-outline-variant text-on-surface hover:bg-surface-container-low'
                    )}
                  >
                    {selectedItem.feedbackType === 'ai_feedback'
                      ? 'Ghi nhận cải thiện AI'
                      : 'Tiếp nhận & Giải quyết'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDecision('dismissed')}
                    className={cn(
                      'p-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                      decision === 'dismissed'
                        ? 'bg-surface-container border-primary text-on-surface'
                        : 'bg-surface-container-lowest border-outline-variant text-on-surface hover:bg-surface-container-low'
                    )}
                  >
                    {selectedItem.feedbackType === 'ai_feedback'
                      ? 'Đánh dấu đã xem (Acknowledged)'
                      : 'Bỏ qua (Không vi phạm)'}
                  </button>
                </div>

                {selectedItem.feedbackType === 'report' && decision === 'resolved' && (
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-error-container/60 border border-error/25 text-error font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hideTarget}
                      onChange={(e) => setHideTarget(e.target.checked)}
                      className="rounded accent-error"
                    />
                    <span>Đồng thời gỡ / ẩn nội dung bị báo cáo khỏi ứng dụng</span>
                  </label>
                )}

                <div>
                  <label htmlFor="FeedbackManagement-resolutionNote" className="font-semibold text-on-surface block mb-1">
                    Ghi chú xử lý (tối đa 500 ký tự)
                  </label>
                  <textarea id="FeedbackManagement-resolutionNote"
                    rows={3}
                    maxLength={500}
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
                  />
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant space-y-2">
                <div className="flex items-center gap-2 font-semibold text-on-surface">
                  {selectedItem.status === 'open' ? (
                    <>
                      <Inbox className="w-4 h-4 text-tertiary" aria-hidden="true" />
                      <span>Đang chờ Điều phối viên (Mod) xử lý</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-primary" aria-hidden="true" />
                      <span>Nhật ký xử lý (Chỉ đọc)</span>
                    </>
                  )}
                </div>
                {selectedItem.handlerName && (
                  <p className="text-on-surface-variant">
                    Người xử lý: <b className="text-on-surface">{selectedItem.handlerName}</b>
                    {selectedItem.handledAt ? ` · ${selectedItem.handledAt}` : ''}
                  </p>
                )}
                {selectedItem.resolutionNote && (
                  <p className="text-on-surface bg-surface-container-lowest p-2.5 rounded-xl border border-outline-variant">
                    {selectedItem.resolutionNote}
                  </p>
                )}
              </div>
            )}
          </form>
        )}
      </Modal>
    </div>
  );
};
