import './review.css';
import { inReviewGroup, screeningNote, publicationGaps } from '../../utils/reviewQueue';
import { staffSearch } from '../../utils/staffInput';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileText,
  Flag,
  RefreshCw,
  ShieldAlert,
  Utensils,
  Video,
} from 'lucide-react';
import { communityService, moderationApi, recipesApi, recipeImageUrl } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { mediaLink, postMedia } from '../../user/postData';
import {
  AdminPageHeader,
  ApiErrorBanner,
  AvatarBadge,
  EmptyState,
  FilterToolbar,
  LoadingSkeleton,
  Drawer,
  ReviewImage,
  Modal,
  PaginationBar,
  StatusPill,
  SuperAdminReadOnlyBanner,
  ToastBanner,
} from '../../components/admin/AdminPrimitives';
import {
  cn,
  formatVnNumber,
  normalizeModerationItem,
} from '../../utils/adminHelpers';

function ReadingPane({ inline, children, footer, title, subtitle, ...props }) {
  if (!inline) return <Drawer {...props} title={title} subtitle={subtitle} footer={footer}>{children}</Drawer>;
  if (!props.isOpen) return null;
  return (
    <article className="va-surface review-reader" aria-label="Nội dung đang xem">
      <div className="review-body" key={subtitle + title}>
        <h2>{title}</h2>
        <p className="review-byline">{subtitle}</p>
        {children}
      </div>
      {footer && <footer>{footer}</footer>}
    </article>
  );
}

const TYPE_META = {
  recipe: { label: 'Công thức', icon: Utensils },
  blog: { label: 'Bài viết cộng đồng', icon: FileText },
  video: { label: 'Video', icon: Video },
  report: { label: 'Khiếu nại', icon: Flag },
};

const PRIORITY_META = {
  high: { label: 'Ưu tiên cao', tone: 'high' },
  medium: { label: 'Trung bình', tone: 'medium' },
  low: { label: 'Thấp', tone: 'low' },
};

const TARGET_TYPE_LABELS = {
  post: 'Bài viết',
  comment: 'Bình luận',
  recipe: 'Công thức',
};

const PUBLISH_ERROR_CODES = new Set([
  'RECIPE_MISSING_INSTRUCTIONS',
  'RECIPE_MISSING_INGREDIENTS',
  'RECIPE_MISSING_NUTRITION',
]);

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getActionErrorMessage(err, isUnlinkedRecipe) {
  const code = err?.code;
  if (isUnlinkedRecipe && (PUBLISH_ERROR_CODES.has(code) || err?.status === 400)) {
    return {
      message:
        err?.message ||
        'Công thức chưa đủ hướng dẫn, nguyên liệu hoặc chỉ số dinh dưỡng nên chưa thể xuất bản.',
      needsRecipeCompletion: true,
    };
  }
  if (err?.status === 409) {
    return {
      message: err?.message || 'Báo cáo này đã được xử lý trước đó.',
      needsRecipeCompletion: false,
    };
  }
  return {
    message: err?.message || 'Không thể thực hiện thao tác kiểm duyệt.',
    needsRecipeCompletion: false,
  };
}

export const ContentModerationScreen = ({
  readOnly = false,
  onUpdatePendingCount,
  onNavigate,
}) => {
  const { isSuperAdmin, hasPermission } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;
  const canApprove = !isReadOnly && hasPermission('content_approve');
  const canReject =
    !isReadOnly && (hasPermission('content_delete') || hasPermission('content_approve'));
  const canHandleReports =
    !isReadOnly && (hasPermission('content_approve') || hasPermission('content_delete'));

  const [viewMode, setViewMode] = useState(() => new URLSearchParams(location.search).get('item') === 'reports' ? 'reports' : 'pending');
  const [historyError, setHistoryError] = useState('');
  const queueRequest = useRef(0);
  const reportRequest = useRef(0);
  const [items, setItems] = useState([]);
  const [historyItems, setHistoryItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [publishBlockBanner, setPublishBlockBanner] = useState('');
  const [toast, setToast] = useState('');

  // Pending / History filters
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selection, setSelectedItem] = useState(null);
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1100px)').matches);
  const [inspection, setInspection] = useState(null);
  const [order, setOrder] = useState('new');
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1100px)');
    const sync = () => setWide(mq.matches);
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const initialItemId = useRef(viewMode === 'reports' ? null : new URLSearchParams(window.location.search).get('item'));

  // Moderation decision modal (replaces window.prompt)
  const [decisionState, setDecisionState] = useState(null); // { item, action: 'approved' | 'rejected' | 'revision' }
  const [decisionReason, setDecisionReason] = useState('');
  const [decisionSubmitting, setDecisionSubmitting] = useState(false);
  const [decisionError, setDecisionError] = useState('');
  const [decisionNeedsRecipeLink, setDecisionNeedsRecipeLink] = useState(false);

  // Staff Reports state
  const [reportsData, setReportsData] = useState({
    items: [],
    totalCount: 0,
    page: 1,
    pageSize: 20,
  });
  const [reportsLoading, setReportsLoading] = useState(false);
  const [reportsError, setReportsError] = useState('');
  const [reportStatusFilter, setReportStatusFilter] = useState('open');
  const [reportPage, setReportPage] = useState(1);
  const [reportSearch, setReportSearch] = useState('');

  // Report handling modal
  const [selectedReport, setSelectedReport] = useState(null);
  const [reportDecision, setReportDecision] = useState('resolved');
  const [reportRemoveContent, setReportRemoveContent] = useState(false);
  const [reportNote, setReportNote] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportModalError, setReportModalError] = useState('');

  const fetchModerationData = useCallback(async () => {
    const request = ++queueRequest.current;
    try {
      setLoading(true);
      setError('');
      const [pending, history] = await Promise.allSettled([
        moderationApi.getPending(),
        moderationApi.getHistory(50),
      ]);
      if (request !== queueRequest.current) return;
      const historyRes = history.value;
      setHistoryError(history.status === 'rejected' ? 'Chưa tải được lịch sử kiểm duyệt.' : '');
      const normalizedHistory = Array.isArray(historyRes) ? historyRes.map(normalizeModerationItem) : [];
      setHistoryItems(normalizedHistory);
      if (pending.status === 'rejected') throw pending.reason;
      const pendingRes = pending.value;
      const normalizedPending = (Array.isArray(pendingRes) ? pendingRes : [])
        .map(normalizeModerationItem)
        .filter((item) => !item.isUnlinkedRecipe);
      setItems(normalizedPending);
      if (initialItemId.current) {
        const targetKey = initialItemId.current.trim();
        const targetLower = targetKey.toLowerCase();
        const matchItem = (list) =>
          list.find((it) => {
            const idStr = String(it.id ?? '');
            const titleStr = String(it.title ?? '').toLowerCase();
            return (
              idStr === targetKey ||
              idStr === `mod-${targetKey}` ||
              (targetLower.length >= 3 && titleStr.startsWith(targetLower))
            );
          });
        const pendingMatch = matchItem(normalizedPending);
        const historyMatch = pendingMatch ? null : matchItem(normalizedHistory);
        initialItemId.current = null;
        if (pendingMatch) {
          setSelectedItem(pendingMatch);
        } else if (historyMatch) {
          setViewMode('history');
          setSelectedItem(historyMatch);
        } else {
          setToast('Mục đã rời hàng đợi chờ duyệt.');
        }
      }
      if (onUpdatePendingCount) {
        onUpdatePendingCount(normalizedPending.length);
      }
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu kiểm duyệt từ cơ sở dữ liệu.');
    } finally {
      if (request === queueRequest.current) setLoading(false);
    }
  }, [onUpdatePendingCount]);

  const fetchReports = useCallback(
    async (status = reportStatusFilter, page = reportPage) => {
      const request = ++reportRequest.current;
      try {
        setReportsLoading(true);
        setReportsError('');
        const res = await moderationApi.getReports({
          status,
          page,
          pageSize: 20,
        });
        if (request !== reportRequest.current) return;
        if (page > 1 && !res?.items?.length) {
          setReportPage(Math.max(1, Math.ceil((res?.totalCount || 0) / 20)));
          return;
        }
        setReportsData({
          items: Array.isArray(res?.items) ? res.items : [],
          totalCount: Number(res?.totalCount) || 0,
          page: Number(res?.page) || page,
          pageSize: Number(res?.pageSize) || 20,
        });
      } catch (err) {
        if (request !== reportRequest.current) return;
        setReportsError(err.message || 'Không thể tải danh sách báo cáo vi phạm.');
      } finally {
        if (request === reportRequest.current) setReportsLoading(false);
      }
    },
    [reportStatusFilter, reportPage]
  );

  useEffect(() => {
    fetchModerationData();
  }, [fetchModerationData]);

  useEffect(() => {
    if (viewMode === 'reports') fetchReports(reportStatusFilter, reportPage);
  }, [fetchReports, reportStatusFilter, reportPage, viewMode]);

  const sourceList = viewMode === 'pending' ? items : historyItems;

  const filteredItems = useMemo(() => {
    const match = staffSearch(searchQuery);
    const rows = sourceList.filter((item) => {
      if (!inReviewGroup(item, typeFilter)) return false;
      return (
        match(item.id, item.title, item.author, item.category, item.content, item.flagReason)
      );
    });
    return order === 'old' ? rows.reverse() : rows;
  }, [sourceList, typeFilter, searchQuery, order]);

  const inline = wide && viewMode === 'pending';
  const selectedItem = loading || viewMode === 'reports' || (viewMode === 'pending' ? error : historyError)
    ? null : filteredItems.includes(selection) ? selection : inline ? filteredItems[0] : null;
  useEffect(() => {
    if (!selectedItem || viewMode !== 'pending') return;
    let cancelled = false;
    const load = selectedItem.isUnlinkedRecipe
      ? recipesApi.getRecipeById(selectedItem.id)
      : communityService.getPostById(selectedItem.id.replace(/^mod-/, ''));
    load.then(data => {
      if (!cancelled) setInspection({ item: selectedItem, data });
    }).catch(() => {
      if (!cancelled) setInspection({ item: selectedItem, data: null });
    });
    return () => { cancelled = true; };
  }, [selectedItem, viewMode]);

  const checking = viewMode === 'pending' && selectedItem && inspection?.item !== selectedItem;
  const detail = selectedItem && !checking && viewMode === 'pending' ? inspection?.data : null;
  const post = !selectedItem?.isUnlinkedRecipe ? detail : null;
  const changed = post && (post.status !== 'pending' || post.title !== selectedItem.title ||
    (post.content || '') !== (selectedItem.content || '') || (post.mediaUrl || '') !== (selectedItem.mediaUrl || ''));
  const missing = selectedItem?.isUnlinkedRecipe && detail ? publicationGaps(detail) : [];
  const currentIndex = filteredItems.indexOf(selectedItem);
  const goTo = offset => {
    const next = filteredItems[currentIndex + offset];
    setSelectedItem(next);
    if (inline) document.getElementById('review-row-' + (currentIndex + offset))?.scrollIntoView({block:'nearest'});
  };
  const navigateToRecipeManagement = useCallback(() => {
    if (typeof onNavigate === 'function') {
      onNavigate('recipe-management', selectedItem?.isUnlinkedRecipe ? { itemId: selectedItem.id } : undefined);
      return;
    }
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', '/recipe-management');
      window.dispatchEvent(new window.PopStateEvent('popstate'));
    }
  }, [onNavigate, selectedItem]);

  const mediaUrl = selectedItem?.mediaUrl ? recipeImageUrl(selectedItem.mediaUrl) : '';
  const safeMedia = mediaLink(mediaUrl);
  const attachment = postMedia(mediaUrl);
  const video = (selectedItem?.isVideo || attachment?.kind !== 'link') ? attachment : null;


  const filteredReports = useMemo(() => {
    const match = staffSearch(reportSearch);
    return reportsData.items.filter(
      (r) =>
        match(r.id, r.targetPreview, r.reason, r.category, r.reporterName, r.targetType)
    );
  }, [reportsData.items, reportSearch]);

  const openDecisionModal = (item, action) => {
    if (isReadOnly || checking || changed || !detail || (action === 'approved' && missing.length)) return;
    if (action === 'rejected' && !canReject) return;
    if ((action === 'approved' || action === 'revision') && !canApprove) return;

    setDecisionState({ item, action });
    setDecisionReason('');
    setDecisionError('');
    setDecisionNeedsRecipeLink(false);
  };

  const submitModerationDecision = async (e) => {
    e.preventDefault();
    if (!decisionState || isReadOnly || decisionSubmitting) return;
    const { item, action } = decisionState;
    const trimmedReason = decisionReason.trim();

    if (!item.isUnlinkedRecipe && action !== 'approved' && !trimmedReason) {
      setDecisionError('Vui lòng nhập lý do hoặc yêu cầu chỉnh sửa cụ thể.');
      return;
    }

    try {
      setDecisionSubmitting(true);
      setDecisionError('');
      setDecisionNeedsRecipeLink(false);
      setPublishBlockBanner('');

      if (item.isUnlinkedRecipe) {
        const targetStatus =
          action === 'approved'
            ? 'published'
            : action === 'rejected'
            ? 'hidden'
            : 'draft';
        await recipesApi.updateStatus(item.id, targetStatus);
      } else if (action === 'approved') {
        await moderationApi.approve(
          item.id,
          trimmedReason || 'Đã duyệt.'
        );
      } else if (action === 'rejected') {
        await moderationApi.reject(item.id, trimmedReason);
      } else {
        await moderationApi.requestRevision(item.id, trimmedReason);
      }

      setDecisionState(null);
      if (selectedItem?.id === item.id) {
        setSelectedItem(null);
      }
      setToast(
        item.isUnlinkedRecipe
          ? ({ approved: 'Đã xuất bản', rejected: 'Đã ẩn', revision: 'Đã chuyển về nháp' })[action] + ' “' + item.title + '”.'
          : action === 'approved'
          ? `Đã phê duyệt "${item.title}".`
          : action === 'rejected'
          ? `Đã từ chối "${item.title}".`
          : `Đã gửi yêu cầu chỉnh sửa cho "${item.title}".`
      );
      await fetchModerationData();
    } catch (err) {
      if ([404, 409].includes(err.status) && !item.isUnlinkedRecipe) {
        setDecisionState(null);
        setSelectedItem(null);
        setToast('Nội dung đã thay đổi. Vui lòng kiểm tra lại hàng đợi.');
        await fetchModerationData();
        return;
      }
      const parsed = getActionErrorMessage(err, item.isUnlinkedRecipe && action === 'approved');
      setDecisionError(parsed.message);
      setDecisionNeedsRecipeLink(parsed.needsRecipeCompletion);
      if (parsed.needsRecipeCompletion) {
        setPublishBlockBanner(parsed.message);
      }
    } finally {
      setDecisionSubmitting(false);
    }
  };

  const openReportModal = (report) => {
    setSelectedReport(report);
    setReportDecision(report.status === 'dismissed' ? 'dismissed' : 'resolved');
    setReportRemoveContent(false);
    setReportNote('');
    setReportModalError('');
  };

  const submitReportHandle = async (e) => {
    e.preventDefault();
    if (reportSubmitting || !selectedReport || !canHandleReports || selectedReport.status !== 'open') return;
    if (reportNote.length > 500) {
      setReportModalError('Ghi chú xử lý tối đa 500 ký tự.');
      return;
    }

    try {
      setReportSubmitting(true);
      setReportModalError('');
      await moderationApi.handleReport(selectedReport.id, {
        status: reportDecision,
        removeContent: reportDecision === 'resolved' ? reportRemoveContent : false,
        note: reportNote.trim() || undefined,
      });
      setSelectedReport(null);
      setToast(`Đã xử lý báo cáo #${selectedReport.id}.`);
      await fetchReports(reportStatusFilter, reportPage);
    } catch (err) {
      if ([404, 409].includes(err.status)) {
        setSelectedReport(null);
        setToast('Báo cáo đã thay đổi. Vui lòng kiểm tra lại danh sách.');
        await fetchReports();
        return;
      }
      const parsed = getActionErrorMessage(err, false);
      setReportModalError(parsed.message);
    } finally {
      setReportSubmitting(false);
    }
  };

  const refreshActiveTab = () => {
    if (viewMode === 'reports') {
      fetchReports(reportStatusFilter, reportPage);
    } else {
      fetchModerationData();
    }
  };

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />

      <AdminPageHeader
        title="Kiểm duyệt"
        actions={
          <button
            type="button"
            onClick={refreshActiveTab}
            disabled={viewMode === 'reports' ? reportsLoading : loading}
            className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={cn('w-3.5 h-3.5', (viewMode === 'reports' ? reportsLoading : loading) && 'animate-spin')}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </button>
        }
      />

      <ToastBanner message={toast} onClose={() => setToast('')} />
      <ApiErrorBanner
        error={viewMode === 'reports' ? reportsError : viewMode === 'history' ? historyError : error}
        onRetry={refreshActiveTab}
      />

      {publishBlockBanner && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-[var(--va-warn-bg)] border border-outline-variant text-on-surface text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-tertiary shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-bold">Chưa thể xuất bản công thức chưa hoàn thiện</p>
              <p className="text-on-surface-variant mt-0.5">{publishBlockBanner}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={navigateToRecipeManagement}
              className="h-8 px-3.5 rounded-xl bg-primary text-on-primary font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Mở Kho Công thức để hoàn thiện</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setPublishBlockBanner('')}
              className="text-on-surface-variant underline cursor-pointer"
            >
              Ẩn
            </button>
          </div>
        </div>
      )}

      <div className="va-tabs" role="group" aria-label="Hàng đợi kiểm duyệt">
        {[
          { id: 'pending', label: 'Chờ duyệt', count: !loading && !error ? items.length : null },
          { id: 'history', label: 'Đã xử lý' },
          { id: 'reports', label: 'Báo cáo' },
        ].map(({ id, label, count }) => (
          <button key={id} type="button" aria-pressed={viewMode === id} onClick={() => {
            setSelectedItem(null);
            setTypeFilter('all');
            setSearchQuery('');
            setOrder('new');
            setViewMode(id);
          }}>
            {label}
            {count != null && <span>{formatVnNumber(count)}</span>}
          </button>
        ))}
      </div>

      {viewMode === 'reports' ? (
        <div className="space-y-4">
          <FilterToolbar
            search={reportSearch}
            onSearchChange={setReportSearch}
            searchPlaceholder="Tìm trong trang này theo nội dung, người báo cáo, lý do"
            filters={[
              {
                key: 'status',
                label: 'Trạng thái',
                value: reportStatusFilter,
                defaultValue: 'open',
                onChange: (val) => {
                  setReportStatusFilter(val);
                  setReportPage(1);
                },
                options: [
                  { value: 'open', label: 'Đang mở (Chờ xử lý)' },
                  { value: 'resolved', label: 'Đã xử lý' },
                  { value: 'dismissed', label: 'Đã bỏ qua' },
                  { value: 'all', label: 'Tất cả trạng thái' },
                ],
              },
            ]}
            resultCount={filteredReports.length}
            onReset={() => {
              setReportSearch('');
              setReportStatusFilter('open');
              setReportPage(1);
            }}
          />

          {reportsLoading ? (
            <LoadingSkeleton rows={5} variant="table" />
          ) : reportsError ? null : filteredReports.length === 0 ? (
            <div className="rounded-2xl bg-surface border border-outline-variant p-6">
              <EmptyState
                icon={<ShieldAlert className="w-6 h-6 text-primary" aria-hidden="true" />}
                title={reportSearch.trim() ? 'Không có kết quả trên trang này' : 'Không có báo cáo vi phạm nào'}
                description="Không tìm thấy báo cáo nào khớp với trạng thái và từ khóa đang chọn."
              />
            </div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((report) => {
                const prio = PRIORITY_META[String(report.priority || 'low').toLowerCase()] || PRIORITY_META.low;
                return (
                  <div
                    key={report.id}
                    className="rounded-2xl bg-surface border border-outline-variant p-4 sm:p-5 flex flex-col gap-3.5"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-primary">
                            #{report.id}
                          </span>
                          <StatusPill status={report.status} />
                          <StatusPill status={prio.tone} label={prio.label} />
                          <span className="px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant text-[11px] font-mono font-semibold text-on-surface">
                            {TARGET_TYPE_LABELS[report.targetType] || report.targetType} #{report.targetId}
                          </span>
                          {report.category && (
                            <span className="px-2 py-0.5 rounded-full bg-tertiary-container text-on-tertiary-container text-[11px] font-semibold">
                              {report.category}
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm sm:text-base font-semibold text-on-surface break-words">
                          {report.targetPreview || `Đối tượng ${report.targetType} #${report.targetId}`}
                        </h3>

                        {report.reason && (
                          <p className="text-xs text-on-surface-variant bg-surface-container-low/70 border border-outline-variant rounded-xl px-3 py-2 leading-relaxed">
                            <span className="font-semibold text-on-surface">Lý do báo cáo:</span>{' '}
                            {report.reason}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap lg:flex-col items-start lg:items-end gap-2 shrink-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                          <span className="px-2 py-1 rounded-lg bg-surface-container-low border border-outline-variant font-semibold text-on-surface">
                            {report.reportCount ?? 1} lượt báo cáo
                          </span>
                          <span className="px-2 py-1 rounded-lg bg-surface-container-low border border-outline-variant font-semibold text-primary">
                            TrustScore: {Number(report.trustScore ?? 0).toFixed(2)}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-on-surface-variant">
                          Tạo: {formatDateTime(report.createdAt)}
                          {report.handledAt ? ` • Xử lý: ${formatDateTime(report.handledAt)}` : ''}
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-outline-variant/70 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 text-xs text-on-surface-variant">
                        <AvatarBadge name={report.reporterName || 'Người dùng'} size="sm" />
                        <span>
                          Người báo cáo:{' '}
                          <b className="text-on-surface">{report.reporterName || 'Ẩn danh'}</b>
                        </span>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-surface-container-low border border-outline-variant">
                          Tuổi TK: {report.reporterAgeDays ?? 0} ngày
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openReportModal(report)}
                        className={cn(
                          'h-8 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer',
                          canHandleReports && report.status === 'open'
                            ? 'bg-primary text-on-primary hover:bg-primary-container'
                            : 'border border-outline-variant bg-surface-container-low text-on-surface hover:bg-surface-container'
                        )}
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {canHandleReports && report.status === 'open'
                            ? 'Xử lý báo cáo'
                            : 'Xem chi tiết'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}

              <PaginationBar
                page={reportsData.page}
                pageSize={reportsData.pageSize}
                totalCount={reportsData.totalCount}
                onPageChange={(next) => { setReportSearch(""); setReportPage(next); }}
              />
            </div>
          )}
        </div>
      ) : (
        /* PENDING & HISTORY TABS */
        <div className="space-y-4">
          {viewMode === 'pending' && !loading && !error && (
            <div role="group" aria-label="Lọc hàng đợi" className="review-counts va-surface">
              {[
                ['all', 'Tất cả', ClipboardCheck],
                ['community', 'Bài cộng đồng', FileText],
                ['attention', 'Có cảnh báo', ShieldAlert],
              ].map(([key, label, Icon]) => (
                <button key={key} type="button" aria-pressed={typeFilter === key}
                  onClick={() => { setTypeFilter(key); setSearchQuery(''); setSelectedItem(null); }}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{label}</span>
                  <b>{items.filter(item => inReviewGroup(item, key)).length}</b>
                </button>
              ))}
            </div>
          )}
          {viewMode === 'history' && <p className="review-byline">Tối đa 50 quyết định gần nhất</p>}
          <FilterToolbar
            search={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Tìm bài, tác giả, nội dung hoặc ghi chú"
            filters={[{
              key: 'type',
              label: 'Loại nội dung',
              value: typeFilter,
              onChange: setTypeFilter,
              options: [
                { value: 'all', label: 'Tất cả nội dung' },
                { value: 'community', label: 'Bài cộng đồng' },
                { value: 'media', label: 'Có tệp đính kèm' },
                ...(viewMode === 'pending' ? [{ value: 'attention', label: 'Có cảnh báo' }] : []),
                { value: 'blog', label: 'Bài viết' },
                { value: 'video', label: 'Video' },
                { value: 'report', label: 'Khiếu nại' },
              ],
            }, {
              key: 'order', label: 'Sắp xếp', value: order, defaultValue: 'new', onChange: setOrder,
              options: [{ value: 'new', label: 'Mới nhất' }, { value: 'old', label: 'Cũ nhất' }],
            }]}
            resultCount={!loading && !(viewMode === 'history' ? historyError : error) ? filteredItems.length : undefined}
            onReset={() => {
              setSearchQuery('');
              setTypeFilter('all');
              setOrder('new');
            }}
          />

          <div className={inline && selectedItem ? 'review-grid' : ''}>
          {loading ? (
            <LoadingSkeleton rows={4} variant="table" />
          ) : (viewMode === 'history' ? historyError : error) ? null : filteredItems.length === 0 ? (
            <div className="rounded-2xl bg-surface border border-outline-variant p-6">
              <EmptyState
                icon={<CheckCircle2 className="w-6 h-6 text-primary" aria-hidden="true" />}
                title={
                  viewMode === 'pending'
                    ? 'Không có mục chờ duyệt'
                    : 'Chưa có quyết định kiểm duyệt'
                }
                description={
                  viewMode === 'pending'
                    ? 'Thử đổi bộ lọc để xem thêm nội dung.'
                    : undefined
                }
              />
            </div>
          ) : (
            <ul className="va-surface review-list" aria-label="Danh sách kiểm duyệt">
              {filteredItems.map((item, index) => {
                const { label, icon: TypeIcon } = TYPE_META[item.type] || TYPE_META.recipe;
                const warning = viewMode === 'pending' && screeningNote(item);
                const thumb = item.mediaUrl && !item.isVideo && mediaLink(recipeImageUrl(item.mediaUrl));
                return (
                  <li key={item.id + '-' + index}>
                    <button type="button" onClick={() => setSelectedItem(item)}
                      id={'review-row-' + index}
                      aria-current={selectedItem === item} aria-label={'Xem chi tiết ' + item.title}>
                      {thumb ? <ReviewImage src={thumb.href} alt="" loading="lazy" referrerPolicy="no-referrer" className="review-thumb" />
                        : <span className="review-thumb"><TypeIcon size={20} aria-hidden="true" /></span>}
                      <span className="min-w-0 flex-1">
                        <span className="review-meta">{item.isUnlinkedRecipe || item.type === 'recipe' || item.communityRecipe || item.recipeId ? 'Công thức' : item.isVideo ? label : 'Bài cộng đồng'} · {item.submittedAt?.slice(0, 10).split('-').reverse().join('/')}</span>
                        <strong>{item.title || item.content}</strong>
                        <span className="review-meta truncate">{item.author}</span>
                        {warning && <span className="review-warning"><AlertTriangle size={13} />{warning}</span>}
                        {viewMode === 'history' && item.decision && <StatusPill status={item.decision} />}
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-outline" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
      <ReadingPane inline={inline}
        isOpen={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={selectedItem?.title}
        subtitle={
          selectedItem
            ? [selectedItem.author, selectedItem.submittedAt?.slice(0, 10).split('-').reverse().join('/') +
                ' ' + (selectedItem.submittedAt?.slice(11, 16) || ''), selectedItem.id].filter(Boolean).join(' · ')
            : ''
        }
        footer={
          selectedItem && (
            <>
              {viewMode === 'pending' && (
                <div className="review-pager">
                  <button type="button" className="va-button" aria-label="Mục trước" disabled={currentIndex <= 0} onClick={() => goTo(-1)}>‹</button>
                  <span>{currentIndex + 1}/{filteredItems.length}</span>
                  <button type="button" className="va-button" aria-label="Mục tiếp theo" disabled={currentIndex >= filteredItems.length - 1} onClick={() => goTo(1)}>›</button>
                </div>
              )}
              {!isReadOnly && viewMode === 'pending' && (
                <>
                  {canApprove && (
                    <button
                      type="button"
                      disabled={!detail || changed}
                      onClick={() => openDecisionModal(selectedItem, 'revision')}
                      className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface-container-low text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer"
                    >
                      {selectedItem.isUnlinkedRecipe ? 'Đưa về nháp' : 'Yêu cầu sửa'}
                    </button>
                  )}
                  {canReject && (
                    <button
                      type="button"
                      disabled={!detail || changed}
                      onClick={() => openDecisionModal(selectedItem, 'rejected')}
                      className="h-9 px-4 rounded-xl bg-error text-on-error text-xs font-semibold cursor-pointer"
                    >
                      {selectedItem.isUnlinkedRecipe ? 'Ẩn công thức' : 'Từ chối'}
                    </button>
                  )}
                  {canApprove && (
                    <button
                      type="button"
                      disabled={!detail || changed || missing.length > 0}
                      onClick={() => openDecisionModal(selectedItem, 'approved')}
                      className="h-9 px-4 rounded-xl bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                    >
                      {selectedItem.isUnlinkedRecipe ? 'Xuất bản' : 'Phê duyệt'}
                    </button>
                  )}
                </>
              )}
            </>
          )
        }
      >
        {selectedItem && (
          <div key={selectedItem.id} className="space-y-4">
            {selectedItem.decision && <StatusPill status={selectedItem.decision} />}
            {checking && <p className="review-byline" role="status">Đang đối chiếu nội dung…</p>}
            {viewMode === 'pending' && !checking && (!detail || changed) && (
              <div role="alert" className="review-alert">
                {changed ? 'Nội dung đã thay đổi.' : 'Chưa tải được bản đầy đủ.'}
                <button type="button" className="va-button" onClick={fetchModerationData}>Tải lại</button>
              </div>
            )}
            {post?.moderation?.decision === 'revision' && <p className="review-alert">Đang chờ tác giả chỉnh sửa</p>}
            {!!missing.length && <p className="review-alert">Chưa thể xuất bản. Còn thiếu {missing.join(', ')}.</p>}
            {viewMode === 'pending' && screeningNote(selectedItem) ? (
              <p className="review-alert"><ShieldAlert size={18} />{screeningNote(selectedItem)}</p>
            ) : selectedItem.flagReason && (viewMode === 'history' || !selectedItem.flagReason.startsWith('Sàng lọc tự động:')) && (
              <p className="rounded-lg bg-surface-container-low p-3 text-sm text-on-surface-variant">
                <strong className="text-on-surface">Ghi chú</strong> · {selectedItem.flagReason}
              </p>
            )}
            {selectedItem.reviewedBy && (
              <p className="text-sm text-on-surface-variant">
                {selectedItem.reviewedBy}{selectedItem.reviewedAt && ` · ${selectedItem.reviewedAt}`}
              </p>
            )}
            {selectedItem.isUnlinkedRecipe && !isReadOnly && viewMode === 'pending' && (
              <button type="button" className="va-button" onClick={navigateToRecipeManagement}>
                Mở kho công thức <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            )}

            {selectedItem.content?.trim() !== selectedItem.title?.trim() && selectedItem.content && (
              <p className="review-copy">{selectedItem.content}</p>
            )}
            {selectedItem.mediaUrl && !safeMedia && <p role="alert">Không thể mở liên kết đính kèm này.</p>}
            {video?.kind === 'youtube' && (
              <iframe
                className="aspect-video w-full rounded-lg border border-outline-variant"
                src={video.src}
                title={selectedItem.title}
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            )}
            {video?.kind === 'video' && (
              <video className="max-h-72 w-full rounded-lg bg-surface-container-low" src={video.src} controls playsInline preload="metadata" />
            )}
            {video?.kind === 'link' && (
              <a className="va-button" href={video.src} target="_blank" rel="noreferrer">
                Mở video <ArrowRight className="size-4" aria-hidden="true" />
              </a>
            )}
            {safeMedia && !video && (
              <a className="block" href={safeMedia.href} target="_blank" rel="noreferrer" aria-label="Mở ảnh gốc">
                <ReviewImage src={safeMedia.href} referrerPolicy="no-referrer" alt={selectedItem.title} className="max-h-72 w-full rounded-lg bg-surface-container-low object-contain" />
              </a>
            )}

            {post?.recipeId && (
              <div className="review-ready">
                <Utensils size={16} />{post.recipeTitle || 'Công thức đính kèm'}
                {hasPermission('nutri_read') && <button className="va-button ml-auto" type="button"
                  onClick={() => onNavigate('recipe-management', { itemId: 'r' + post.recipeId })}>Đối chiếu</button>}
              </div>
            )}
            {post?.communityRecipe && (
              <details className="review-ingredients">
                <summary>Công thức trích từ bài · {post.communityRecipe.title || post.communityRecipe.status}</summary>
                {post.communityRecipe.ingredients?.map((i, idx) => <div key={idx}>{i.name} <b>{i.amount}</b></div>)}
                {post.communityRecipe.steps?.map((step, idx) => <p key={idx}>{idx + 1}. {step}</p>)}
              </details>
            )}
            {selectedItem.isUnlinkedRecipe && detail?.ingredients?.length > 0 && (
              <details className="review-ingredients" open>
                <summary>{detail.ingredients.length} nguyên liệu · {detail.servings} khẩu phần</summary>
                {detail.ingredients.map(i => <div key={i.ingredientId}>{i.name || i.ingredientName}<b>{i.quantityG == null ? '—' : i.quantityG + ' g'}</b></div>)}
              </details>
            )}
            {selectedItem.hasValidNutrition === true && selectedItem.calories > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-xl bg-surface-container-low border border-outline-variant text-center">
                <div>
                  <span className="text-[11px] text-on-surface-variant block">Năng lượng</span>
                  <span className="font-mono font-bold text-primary text-sm">
                    {selectedItem.calories} kcal
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-on-surface-variant block">Protein</span>
                  <span className="font-mono font-bold text-on-surface text-sm">
                    {selectedItem.protein || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-on-surface-variant block">Carbs</span>
                  <span className="font-mono font-bold text-on-surface text-sm">
                    {selectedItem.carbs || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-on-surface-variant block">Fat</span>
                  <span className="font-mono font-bold text-on-surface text-sm">
                    {selectedItem.fat || '—'}
                  </span>
                </div>
              </div>
            )}


          </div>
        )}
      </ReadingPane>
          </div>
        </div>
      )}

      {/* Moderation Decision Modal (replaces window.prompt) */}
      <Modal
        isOpen={Boolean(decisionState)}
        onClose={() => !decisionSubmitting && setDecisionState(null)}
        title={
          decisionState?.action === 'approved'
            ? decisionState?.item?.isUnlinkedRecipe
              ? 'Xác nhận xuất bản công thức'
              : 'Xác nhận phê duyệt nội dung'
            : decisionState?.action === 'rejected'
            ? decisionState?.item?.isUnlinkedRecipe
              ? 'Xác nhận ẩn công thức'
              : 'Từ chối nội dung vi phạm'
            : decisionState?.item?.isUnlinkedRecipe
            ? 'Chuyển công thức về bản nháp'
            : 'Yêu cầu tác giả chỉnh sửa'
        }
        subtitle={decisionState?.item?.title}
        error={decisionError}
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={decisionSubmitting}
              onClick={() => setDecisionState(null)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            {decisionNeedsRecipeLink && (
              <button
                type="button"
                onClick={() => {
                  setDecisionState(null);
                  navigateToRecipeManagement();
                }}
                className="h-9 px-3.5 rounded-xl bg-secondary text-on-secondary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Mở Kho Công thức để hoàn thiện</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="submit"
              form="moderation-decision-form"
              disabled={decisionSubmitting || (!decisionState?.item.isUnlinkedRecipe && decisionState?.action !== 'approved' && !decisionReason.trim())}
              className={cn(
                'h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50',
                decisionState?.action === 'rejected'
                  ? 'bg-error text-on-error'
                  : 'bg-primary text-on-primary hover:bg-primary-container'
              )}
            >
              {decisionSubmitting ? 'Đang xử lý...' : 'Xác nhận'}
            </button>
          </>
        }
      >
        <form id="moderation-decision-form" onSubmit={submitModerationDecision} className="space-y-3">
          {decisionState?.item?.isUnlinkedRecipe && (
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant text-xs text-on-surface-variant leading-relaxed">
              Mục này là công thức chưa gắn bài đăng ({decisionState.item.id}). Thao tác sẽ cập nhật trực tiếp trạng thái công thức trên Kho Công thức.
            </div>
          )}
          {!decisionState?.item?.isUnlinkedRecipe && (
          <div className="space-y-3">
            <p className="text-sm text-on-surface-variant">
              {decisionState?.action === 'approved' ? 'Bài viết sẽ hiển thị công khai trên cộng đồng.'
                : decisionState?.action === 'revision' ? 'Tác giả sẽ nhận yêu cầu sửa. Bài vẫn ở hàng chờ.'
                : 'Bài sẽ bị gỡ. Tác giả sẽ nhận được lý do từ chối.'}
            </p>
            <label htmlFor="decision-note" className="block text-xs font-semibold text-on-surface">
              {decisionState?.action === 'approved'
                ? 'Ghi chú kiểm duyệt (tùy chọn)'
                : decisionState?.action === 'rejected'
                ? 'Lý do từ chối *'
                : 'Nội dung cần tác giả chỉnh sửa *'}
            </label>
            <textarea
              rows={3}
              id="decision-note"
              required={decisionState?.action !== 'approved'}
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              placeholder={decisionState?.action === 'revision' ? 'Nêu rõ chi tiết cần sửa và cách bổ sung…' : 'Ghi chú cho tác giả…'}
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs sm:text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>
          )}
        </form>
      </Modal>

      {/* Handle Staff Report Modal */}
      <Modal
        isOpen={Boolean(selectedReport)}
        onClose={() => !reportSubmitting && setSelectedReport(null)}
        title={selectedReport ? `Báo cáo vi phạm #${selectedReport.id}` : ''}
        subtitle={
          selectedReport
            ? `${TARGET_TYPE_LABELS[selectedReport.targetType] || selectedReport.targetType} #${selectedReport.targetId} • ${selectedReport.reporterName || 'Ẩn danh'}`
            : ''
        }
        error={reportModalError}
        size="md"
        footer={
          selectedReport && (
            <>
              <button
                type="button"
                disabled={reportSubmitting}
                onClick={() => setSelectedReport(null)}
                className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
              >
                Đóng
              </button>
              {canHandleReports && selectedReport.status === 'open' && (
                <button
                  type="submit"
                  form="handle-report-form"
                  disabled={reportSubmitting}
                  className="h-9 px-4 rounded-xl bg-primary text-on-primary hover:bg-primary-container text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {reportSubmitting ? 'Đang lưu...' : 'Xác nhận xử lý'}
                </button>
              )}
            </>
          )
        }
      >
        {selectedReport && (
          <form id="handle-report-form" onSubmit={submitReportHandle} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant space-y-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={selectedReport.status} />
                <StatusPill
                  status={selectedReport.priority || 'low'}
                  label={(PRIORITY_META[selectedReport.priority] || PRIORITY_META.low).label}
                />
                <span className="font-mono text-on-surface-variant">
                  {selectedReport.reportCount ?? 1} lượt • TrustScore:{' '}
                  {Number(selectedReport.trustScore ?? 0).toFixed(2)} • Tuổi TK:{' '}
                  {selectedReport.reporterAgeDays ?? 0} ngày
                </span>
              </div>
              <p className="font-semibold text-on-surface">
                {selectedReport.targetPreview || 'Không có trích đoạn nội dung.'}
              </p>
              {selectedReport.reason && (
                <p className="text-on-surface-variant">
                  <b>Lý do:</b> {selectedReport.reason}
                </p>
              )}
              <p className="font-mono text-[11px] text-on-surface-variant">
                Gửi lúc: {formatDateTime(selectedReport.createdAt)}
                {selectedReport.handledAt
                  ? ` • Đã xử lý: ${formatDateTime(selectedReport.handledAt)}`
                  : ''}
              </p>
            </div>

            {selectedReport.status !== 'open' ? (
              <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant text-xs text-on-surface-variant">
                Báo cáo này đã ở trạng thái <b>{selectedReport.status}</b> và không thể xử lý lại.
              </div>
            ) : (
              canHandleReports && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setReportDecision('resolved')}
                      className={cn(
                        'p-3 rounded-xl border text-xs font-semibold text-left cursor-pointer transition-colors',
                        reportDecision === 'resolved'
                          ? 'bg-secondary-container text-on-secondary-container border-primary'
                          : 'bg-surface border-outline-variant text-on-surface-variant'
                      )}
                    >
                      Xác nhận vi phạm (Resolved)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReportDecision('dismissed');
                        setReportRemoveContent(false);
                      }}
                      className={cn(
                        'p-3 rounded-xl border text-xs font-semibold text-left cursor-pointer transition-colors',
                        reportDecision === 'dismissed'
                          ? 'bg-surface-container text-on-surface border-primary'
                          : 'bg-surface border-outline-variant text-on-surface-variant'
                      )}
                    >
                      Không vi phạm (Dismissed)
                    </button>
                  </div>

                  {reportDecision === 'resolved' && (
                    <label className="flex items-start gap-2.5 p-3 rounded-xl bg-error-container/60 border border-error/25 text-xs font-semibold text-on-error-container cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reportRemoveContent}
                        onChange={(e) => setReportRemoveContent(e.target.checked)}
                        className="mt-0.5 accent-[var(--color-error)]"
                      />
                      <span>
                        Gỡ / ẩn nội dung bị báo cáo khỏi ứng dụng và đóng các báo cáo trùng lặp đang mở
                      </span>
                    </label>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-on-surface">
                        Ghi chú gửi người báo cáo (tùy chọn)
                      </label>
                      <span className="text-[11px] font-mono text-on-surface-variant">
                        {reportNote.length}/500
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      maxLength={500}
                      value={reportNote}
                      onChange={(e) => setReportNote(e.target.value)}
                      placeholder="Nhập ghi chú xử lý..."
                      className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs sm:text-sm text-on-surface focus:outline-none focus:border-primary"
                    />
                  </div>
                </div>
              )
            )}
          </form>
        )}
      </Modal>
    </div>
  );
};
