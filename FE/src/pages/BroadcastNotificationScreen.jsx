import { staffSearch } from '../utils/staffInput';
import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  BellPlus,
  Edit3,
  ExternalLink,
  Megaphone,
  RefreshCw,
  Send,
  Trash2,
} from 'lucide-react';
import { broadcastsApi } from '../api';
import { useAuth } from '../context/AuthContext';
import {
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
  ActionIcon,
} from '../components/admin/AdminPrimitives';
import { cn } from '../utils/adminHelpers';

/**
 * BE BroadcastNotificationService.MapToDto returns `scheduledAt` as UTC "dd/MM/yyyy HH:mm".
 * Convert UTC string -> browser local "yyyy-MM-ddTHH:mm" for <input type="datetime-local">,
 * matching `new Date(formScheduleDate).toISOString()` on save with zero timezone drift.
 */
function utcVnStringToLocalInput(raw) {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  const vnMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  let dateObj = null;
  if (vnMatch) {
    const [, dd, mm, yyyy, hh, min, sec] = vnMatch;
    dateObj = new Date(
      Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(sec || 0))
    );
  } else {
    const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
    const isoCandidate = /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(trimmed) && !hasTz
      ? `${trimmed.replace(' ', 'T')}Z`
      : trimmed;
    dateObj = new Date(isoCandidate);
  }
  if (!dateObj || Number.isNaN(dateObj.getTime())) return '';
  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const min = String(dateObj.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

const BROADCAST_TYPE_LABELS = {
  tip: 'Mẹo Dinh dưỡng',
  challenge: 'Thử thách',
  urgent: 'Cảnh báo',
  recipe: 'Công thức mới',
  event: 'Sự kiện & Workshop',
};

const BROADCAST_STATUS_LABELS = {
  sent: 'Đã phát sóng',
  scheduled: 'Đang hẹn giờ',
  draft: 'Bản nháp',
};

export const BroadcastNotificationScreen = ({ readOnly = false }) => {
  const { isSuperAdmin } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;

  const [broadcasts, setBroadcasts] = useState([]);
  const [stats, setStats] = useState({
    totalSent: 0,
    scheduledCount: 0,
    avgOpenRate: 0,
    totalClicks: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Compose / Edit Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formTitle, setFormTitle] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formType, setFormType] = useState('tip');
  const [formAudience, setFormAudience] = useState('all');
  const [formSendMode, setFormSendMode] = useState('draft');
  const [formScheduleDate, setFormScheduleDate] = useState('');
  const [formActionUrl, setFormActionUrl] = useState('');
  const [modalError, setModalError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Confirm Dialogs
  const [sendNowTarget, setSendNowTarget] = useState(null);
  const [sendNowError, setSendNowError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const listRequest = useRef(0);
  const fetchBroadcasts = useCallback(async () => {
    const request = ++listRequest.current;
    try {
      setLoading(true);
      setError('');
      const [listRes, statsRes] = await Promise.all([
        broadcastsApi.getBroadcasts({
          status: statusFilter !== 'all' ? statusFilter : undefined,
          type: typeFilter !== 'all' ? typeFilter : undefined,
        }),
        broadcastsApi.getStats(),
      ]);

      if (request !== listRequest.current) return;
      setBroadcasts(Array.isArray(listRes) ? listRes : []);
      if (statsRes) setStats(statsRes);
    } catch (err) {
      if (request !== listRequest.current) return;
      setError(err.message || 'Không thể tải danh sách thông báo phát sóng.');
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  }, [statusFilter, typeFilter]);

  useEffect(() => {
    fetchBroadcasts();
  }, [fetchBroadcasts]);

  const visibleBroadcasts = useMemo(() => {
    const match = staffSearch(searchQuery);
    return broadcasts.filter(
      (b) =>
        match(b.id, b.title, b.message, b.typeLabel)
    );
  }, [broadcasts, searchQuery]);

  const handleOpenCompose = () => {
    if (isReadOnly) return;
    setEditingItem(null);
    setFormTitle('');
    setFormMessage('');
    setFormType('tip');
    setFormAudience('all');
    setFormSendMode('draft');
    setFormScheduleDate('');
    setFormActionUrl('');
    setModalError('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (item) => {
    if (isReadOnly) return;
    setEditingItem(item);
    setFormTitle(item.title || '');
    setFormMessage(item.message || '');
    setFormType(item.type || 'tip');
    setFormAudience(item.targetAudience || 'all');
    setFormSendMode(
      item.status === 'scheduled' ? 'schedule' : item.status === 'draft' ? 'draft' : 'now'
    );
    setFormScheduleDate(utcVnStringToLocalInput(item.scheduledAt));
    setFormActionUrl(item.actionUrl || '');
    setModalError('');
    setIsModalOpen(true);
  };

  const handleSaveBroadcast = async (e) => {
    e.preventDefault();
    if (isReadOnly) return;
    if (isSubmitting) return;
    if (formActionUrl.trim()) {
      const link = formActionUrl.trim();
      try {
        const url = new URL(link, location.origin);
        if (!(/^\/(?![/\\])/.test(link) || /^https:\/\//i.test(link)) || url.username || url.password || /[\s\\]/.test(link)) throw new Error();
      } catch {
        setModalError('Dùng đường dẫn nội bộ bắt đầu bằng / hoặc địa chỉ https:// hợp lệ.');
        return;
      }
    }
    if (!formTitle.trim()) {
      setModalError('Tiêu đề thông báo không được để trống.');
      return;
    }
    if (!formMessage.trim()) {
      setModalError('Nội dung thông báo không được để trống.');
      return;
    }
    if (formSendMode === 'schedule') {
      if (!formScheduleDate) {
        setModalError('Vui lòng chọn thời điểm hẹn giờ gửi thông báo.');
        return;
      }
      const parsedDate = new Date(formScheduleDate);
      if (!Number.isFinite(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
        setModalError('Chọn thời điểm gửi sau thời gian hiện tại.');
        return;
      }
    }

    try {
      setIsSubmitting(true);
      setModalError('');
      const statusValue =
        formSendMode === 'schedule' ? 'scheduled' : formSendMode === 'draft' ? 'draft' : 'sent';
      const payload = {
        title: formTitle.trim(),
        message: formMessage.trim(),
        type: formType,
        targetAudience: formAudience,
        status: statusValue,
        scheduledAt:
          formSendMode === 'schedule' ? new Date(formScheduleDate).toISOString() : null,
        actionUrl: formActionUrl.trim() || null,
      };

      if (editingItem) {
        await broadcastsApi.updateBroadcast(editingItem.id, payload);
      } else {
        await broadcastsApi.createBroadcast(payload);
      }

      setIsModalOpen(false);
      await fetchBroadcasts();
      setToast({
        message: editingItem ? 'Đã cập nhật thông báo phát sóng.' : 'Đã lưu thông báo phát sóng mới.',
        tone: 'success',
      });
    } catch (err) {
      setModalError(err.message || 'Lỗi khi lưu hoặc phát sóng thông báo.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmSendNow = async () => {
    if (isReadOnly || !sendNowTarget) return;
    try {
      setActionLoading(true);
      setSendNowError('');
      await broadcastsApi.sendNow(sendNowTarget.id);
      const title = sendNowTarget.title;
      setSendNowTarget(null);
      await fetchBroadcasts();
      setToast({ message: `Đã phát sóng ngay thông báo "${title}".`, tone: 'success' });
    } catch (err) {
      setSendNowError(err.message || 'Lỗi khi phát sóng thông báo.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (isReadOnly || !deleteTarget) return;
    try {
      setActionLoading(true);
      setDeleteError('');
      await broadcastsApi.deleteBroadcast(deleteTarget.id);
      const title = deleteTarget.title;
      setDeleteTarget(null);
      await fetchBroadcasts();
      setToast({ message: `Đã xóa thông báo "${title}".`, tone: 'success' });
    } catch (err) {
      setDeleteError(err.message || 'Không thể xóa thông báo.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />

      <AdminPageHeader
        title="Thông báo"
        actions={
          <>
            <button
              type="button"
              onClick={fetchBroadcasts}
              disabled={loading}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Làm mới</span>
            </button>
            {!isReadOnly && (
              <button
                type="button"
                onClick={handleOpenCompose}
                className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <BellPlus className="w-4 h-4" aria-hidden="true" />
                <span>Soạn thông báo</span>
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

      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchBroadcasts} />

      <SectionSwitch
        label="Trạng thái thông báo"
        selected={statusFilter}
        onSelect={setStatusFilter}
        items={[
          { id: 'all', label: 'Tất cả' },
          { id: 'scheduled', label: 'Đã lên lịch', count: !loading && !error ? stats.scheduledCount : null },
          { id: 'draft', label: 'Bản nháp' },
          { id: 'sent', label: 'Đã gửi' },
        ]}
      />

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm trong thông báo"
        filters={[
          {
            key: 'type',
            label: 'Phân loại',
            value: typeFilter,
            onChange: setTypeFilter,
            options: [
              { value: 'all', label: 'Mọi loại' },
              { value: 'tip', label: 'Mẹo Dinh dưỡng' },
              { value: 'challenge', label: 'Thử thách' },
              { value: 'urgent', label: 'Cảnh báo' },
              { value: 'recipe', label: 'Công thức mới' },
              { value: 'event', label: 'Sự kiện & Workshop' },
            ],
          },
        ]}
        resultCount={visibleBroadcasts.length}
        onReset={() => {
          setSearchQuery('');
          setStatusFilter('all');
          setTypeFilter('all');
        }}
      />

      {loading ? (
        <LoadingSkeleton rows={4} variant="table" />
      ) : visibleBroadcasts.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-outline-variant p-6">
          <EmptyState
            icon={<Megaphone className="w-6 h-6 text-primary" />}
            title="Chưa có bản tin thông báo phù hợp"
            description="Soạn thông báo mới hoặc điều chỉnh bộ lọc trạng thái/phân loại."
          />
        </div>
      ) : (
        <div className="space-y-3">
          {visibleBroadcasts.map((item) => (
            <div
              key={item.id}
              className="bg-surface rounded-2xl border border-outline-variant p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-primary/40 transition-colors"
            >
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-semibold">
                    {item.typeLabel || BROADCAST_TYPE_LABELS[item.type] || item.type}
                  </span>
                  <StatusPill
                    status={item.status}
                    label={BROADCAST_STATUS_LABELS[item.status] || item.status}
                  />
                  <span className="text-on-surface-variant font-mono text-[11px]">
                    {item.createdAt}
                  </span>
                </div>

                <h3 className="text-base font-bold text-on-surface">{item.title}</h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">{item.message}</p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-on-surface-variant pt-1">
                  <span>
                    Nhóm nhận: <b className="text-on-surface">{item.targetAudienceLabel}</b>
                  </span>
                  {item.scheduledAt && (
                    <span className="font-mono">
                      Lịch gửi: <b className="text-on-surface">{item.scheduledAt}</b>
                    </span>
                  )}
                  {item.sentAt && (
                    <span className="font-mono">
                      Đã gửi: <b className="text-on-surface">{item.sentAt}</b>
                    </span>
                  )}
                  {item.actionUrl && (
                    <span className="inline-flex items-center gap-1 font-mono text-primary">
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      <span>{item.actionUrl}</span>
                    </span>
                  )}
                </div>
              </div>

              {!isReadOnly && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {item.status !== 'sent' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSendNowError('');
                        setSendNowTarget(item);
                      }}
                      className="h-8 px-3 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Phát sóng ngay</span>
                    </button>
                  )}
                  <ActionIcon
                    icon={<Edit3 className="w-4 h-4" />}
                    label="Chỉnh sửa thông báo"
                    tone="primary"
                    onClick={() => handleOpenEdit(item)}
                  />
                  <ActionIcon
                    icon={<Trash2 className="w-4 h-4" />}
                    label="Xóa thông báo"
                    tone="danger"
                    onClick={() => {
                      setDeleteError('');
                      setDeleteTarget(item);
                    }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Compose / Edit Modal */}
      <Modal
        isOpen={isModalOpen && !isReadOnly}
        onClose={() => setIsModalOpen(false)}
        title={editingItem ? 'Sửa thông báo' : 'Soạn thông báo'}
        subtitle="Chọn người nhận và thời gian gửi."
        headerIcon={<Megaphone className="w-5 h-5" />}
        size="md"
        error={modalError}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsModalOpen(false)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="broadcast-form"
              disabled={isSubmitting}
              className="h-9 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSubmitting
                ? 'Đang xử lý...'
                : formSendMode === 'now'
                ? 'Gửi ngay'
                : formSendMode === 'schedule'
                ? 'Lưu lịch gửi'
                : 'Lưu bản nháp'}
            </button>
          </>
        }
      >
        <form id="broadcast-form" onSubmit={handleSaveBroadcast} className="space-y-4 text-xs">
          <div>
            <label htmlFor="broadcast-title" className="font-semibold text-on-surface block mb-1">
              Tiêu đề <span className="text-error">*</span>
            </label>
            <input
              type="text"
              required
              id="broadcast-title"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="VD: Thực đơn thuần chay bổ sung B12 tuần mới"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label htmlFor="broadcast-message" className="font-semibold text-on-surface block mb-1">
              Nội dung ({formMessage.length}/300) <span className="text-error">*</span>
            </label>
            <textarea
              rows={3}
              required
              maxLength={300}
              id="broadcast-message"
              value={formMessage}
              onChange={(e) => setFormMessage(e.target.value)}
              placeholder="Nội dung hiển thị trong hộp thư"
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="broadcast-type" className="font-semibold text-on-surface block mb-1">Phân loại</label>
              <select
                id="broadcast-type"
                value={formType}
                onChange={(e) => setFormType(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="tip">Mẹo Dinh dưỡng</option>
                <option value="challenge">Thử thách</option>
                <option value="urgent">Cảnh báo</option>
                <option value="recipe">Công thức mới</option>
                <option value="event">Sự kiện & Workshop</option>
              </select>
            </div>

            <div>
              <label htmlFor="broadcast-audience" className="font-semibold text-on-surface block mb-1">Đối tượng nhận</label>
              <select
                id="broadcast-audience"
                value={formAudience}
                onChange={(e) => setFormAudience(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="all">Toàn bộ người dùng đang hoạt động</option>
                <option value="challenge_participants">Hội viên đang tham gia Thử thách</option>
                <option value="beginners">Người dùng mới đăng ký (30 ngày)</option>
                <option value="fitness">Nhóm mục tiêu Thể thao / Tăng cơ</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="broadcast-url" className="font-semibold text-on-surface block mb-1">
              Liên kết đính kèm (tùy chọn)
            </label>
            <input
              type="text"
              maxLength={500}
              id="broadcast-url"
              value={formActionUrl}
              onChange={(e) => setFormActionUrl(e.target.value)}
              placeholder="VD: /challenges hoặc https://veggieai.vn/recipes/12"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm font-mono text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-on-surface block">Chế độ phát hành</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'now', label: 'Gửi ngay' },
                { id: 'schedule', label: 'Hẹn giờ' },
                { id: 'draft', label: 'Lưu nháp' },
              ].map((m) => {
                const disabledBecauseSent = editingItem?.status === 'sent' && m.id !== 'now';
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={disabledBecauseSent}
                    aria-pressed={formSendMode === m.id}
                    onClick={() => setFormSendMode(m.id)}
                    className={cn(
                      'py-2 rounded-xl border font-semibold cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed',
                      formSendMode === m.id
                        ? 'bg-secondary-container text-on-secondary-container border-primary'
                        : 'bg-surface-container-lowest border-outline-variant text-on-surface hover:bg-surface-container-low'
                    )}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {formSendMode === 'schedule' && (
            <div>
              <label htmlFor="broadcast-date" className="font-semibold text-on-surface block mb-1">
                Thời điểm hẹn gửi <span className="text-error">*</span>
              </label>
              <input
                type="datetime-local"
                required
                id="broadcast-date"
                value={formScheduleDate}
                onChange={(e) => setFormScheduleDate(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm font-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          )}
          {formSendMode === 'now' && (
            <label className="flex items-start gap-2 rounded-lg bg-[var(--va-warn-bg)] p-3 text-sm">
              <input key={formAudience} type="checkbox" className="mt-1" required />
              {formAudience === 'all' ? 'Xác nhận gửi ngay cho toàn bộ người dùng đang hoạt động.' : 'Xác nhận gửi ngay cho nhóm người nhận đã chọn.'}
            </label>
          )}
          {(formTitle.trim() || formMessage.trim()) && (
            <section aria-label="Xem trước thông báo" className="va-surface bg-surface-container-low p-3">
              <h3 className="text-xs font-medium text-on-surface-variant">Xem trước trong hộp thư</h3>
              <p className="mt-2 break-words text-sm font-semibold">{formTitle.trim() || 'Chưa có tiêu đề'}</p>
              {formMessage.trim() && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-on-surface-variant">{formMessage.trim()}</p>}
            </section>
          )}
        </form>
      </Modal>

      {/* Send Now Confirm */}
      <ConfirmDialog
        isOpen={Boolean(sendNowTarget)}
        onClose={() => {
          setSendNowTarget(null);
          setSendNowError('');
        }}
        onConfirm={handleConfirmSendNow}
        title="Xác nhận phát sóng ngay"
        description={
          sendNowTarget
            ? `Phát sóng thông báo "${sendNowTarget.title}" ngay lập tức tới ${sendNowTarget.targetAudienceLabel}?`
            : ''
        }
        confirmLabel="Phát sóng ngay"
        tone="primary"
        loading={actionLoading}
        error={sendNowError}
      />

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError('');
        }}
        onConfirm={handleConfirmDelete}
        title="Xóa thông báo phát sóng"
        description={
          deleteTarget
            ? `Xóa bản tin "${deleteTarget.title}" khỏi hệ thống?`
            : ''
        }
        confirmLabel="Xóa thông báo"
        tone="danger"
        loading={actionLoading}
        error={deleteError}
      />
    </div>
  );
};
