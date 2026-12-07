import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Award,
  ClipboardCheck,
  Edit3,
  Plus,
  PlusCircle,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { challengesApi, recipeImageUrl } from '../../api';
import { useAuth } from '../../context/AuthContext';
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
  renderIcon,
} from '../../components/admin/AdminPrimitives';
import { ImageUploadField } from '../../components/ui/OperationalHelpers';
import { cn, formatVnNumber } from '../../utils/adminHelpers';

const BADGE_ICON_OPTIONS = [
  { key: 'military_tech', label: 'Huy chương' },
  { key: 'emoji_events', label: 'Cúp Vàng' },
  { key: 'eco', label: 'Lá Xanh' },
  { key: 'spa', label: 'Mầm Sống' },
  { key: 'fitness_center', label: 'Thể Hình' },
  { key: 'bolt', label: 'Năng Lượng' },
  { key: 'star', label: 'Ngôi Sao' },
  { key: 'auto_awesome', label: 'Tinh Túy' },
];

const CHALLENGE_STATUS_LABELS = {
  active: 'Đang diễn ra',
  upcoming: 'Sắp mở',
  completed: 'Đã kết thúc',
  draft: 'Bản nháp',
};

const DIFFICULTY_LABELS = {
  easy: 'Dễ tiếp cận',
  medium: 'Trung bình',
  hard: 'Nâng cao',
};

const CHECKIN_STATUS_LABELS = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
};

export const VeganChallengeManagementScreen = ({ readOnly = false }) => {
  const { isSuperAdmin } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;

  const [challenges, setChallenges] = useState([]);
  const [checkins, setCheckins] = useState([]);
  const [stats, setStats] = useState({
    totalChallenges: 0,
    activeChallenges: 0,
    totalParticipants: 0,
    pendingCheckins: 0,
    avgCompletionRate: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [mainTab, setMainTab] = useState('challenges');
  const [challengeStatusFilter, setChallengeStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [checkinStatusFilter, setCheckinStatusFilter] = useState('pending');
  const [searchQuery, setSearchQuery] = useState('');

  // Create / Edit Challenge Modal
  const [isChallengeModalOpen, setIsChallengeModalOpen] = useState(false);
  const [editingChallenge, setEditingChallenge] = useState(null);
  const [challengeModalError, setChallengeModalError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formDurationDays, setFormDurationDays] = useState(21);
  const [formCategory, setFormCategory] = useState('beginner');
  const [formDifficulty, setFormDifficulty] = useState('easy');
  const [formBadgeName, setFormBadgeName] = useState('Mầm Xanh Kiên Trì');
  const [formBadgeIcon, setFormBadgeIcon] = useState('emoji_events');
  const [formBannerUrl, setFormBannerUrl] = useState('');
  const [formStatus, setFormStatus] = useState('active');
  const [formTasks, setFormTasks] = useState([]);
  const [newTaskInput, setNewTaskInput] = useState('');
  const [formNutritionistNote, setFormNutritionistNote] = useState('');

  // Check-in Review Modal
  const [selectedCheckin, setSelectedCheckin] = useState(null);
  const [reviewDecision, setReviewDecision] = useState('approved');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewError, setReviewError] = useState('');

  // Delete Challenge ConfirmDialog
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [challengeList, statData, checkinList] = await Promise.all([
        challengesApi.getChallenges({
          status: challengeStatusFilter !== 'all' ? challengeStatusFilter : undefined,
          category: categoryFilter !== 'all' ? categoryFilter : undefined,
          difficulty: difficultyFilter !== 'all' ? difficultyFilter : undefined,
        }),
        challengesApi.getStats(),
        challengesApi.getCheckinsQueue({
          status: checkinStatusFilter !== 'all' ? checkinStatusFilter : undefined,
        }),
      ]);

      setChallenges(Array.isArray(challengeList) ? challengeList : []);
      if (statData) setStats(statData);
      setCheckins(Array.isArray(checkinList) ? checkinList : []);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu thử thách lối sống chay.');
    } finally {
      setLoading(false);
    }
  }, [challengeStatusFilter, categoryFilter, difficultyFilter, checkinStatusFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const visibleChallenges = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return challenges;
    return challenges.filter(
      (c) =>
        (c.title || '').toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q) ||
        (c.badgeName || '').toLowerCase().includes(q)
    );
  }, [challenges, searchQuery]);

  const visibleCheckins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return checkins;
    return checkins.filter(
      (c) =>
        (c.mealTitle || '').toLowerCase().includes(q) ||
        (c.userName || '').toLowerCase().includes(q) ||
        (c.challengeTitle || '').toLowerCase().includes(q)
    );
  }, [checkins, searchQuery]);

  const handleOpenCreate = () => {
    if (isReadOnly) return;
    setEditingChallenge(null);
    setFormTitle('');
    setFormDescription('');
    setFormDurationDays(21);
    setFormCategory('beginner');
    setFormDifficulty('easy');
    setFormBadgeName('Mầm Xanh Kiên Trì');
    setFormBadgeIcon('emoji_events');
    setFormBannerUrl('');
    setFormStatus('active');
    setFormTasks(['Ăn 100% bữa ăn thuần thực vật', 'Đảm bảo nguồn đạm thực vật chính']);
    setNewTaskInput('');
    setFormNutritionistNote('');
    setChallengeModalError('');
    setIsChallengeModalOpen(true);
  };

  const handleOpenEdit = (challenge) => {
    if (isReadOnly) return;
    setEditingChallenge(challenge);
    setFormTitle(challenge.title || '');
    setFormDescription(challenge.description || '');
    setFormDurationDays(challenge.durationDays || 7);
    setFormCategory(challenge.category || 'beginner');
    setFormDifficulty(challenge.difficulty || 'easy');
    setFormBadgeName(challenge.badgeName || 'Hiệp Sĩ Thực Dưỡng');
    setFormBadgeIcon(challenge.badgeIcon || 'military_tech');
    setFormBannerUrl(challenge.bannerUrl || '');
    setFormStatus(challenge.status || 'active');
    setFormTasks(Array.isArray(challenge.dailyTasks) ? [...challenge.dailyTasks] : []);
    setNewTaskInput('');
    setFormNutritionistNote(challenge.nutritionistNote || '');
    setChallengeModalError('');
    setIsChallengeModalOpen(true);
  };

  const handleSaveChallenge = async (e) => {
    e.preventDefault();
    if (isReadOnly) return;

    if (!formTitle.trim()) {
      setChallengeModalError('Tiêu đề thử thách không được để trống.');
      return;
    }

    const parsedDays = Number(formDurationDays);
    if (!Number.isInteger(parsedDays) || parsedDays < 3 || parsedDays > 90) {
      setChallengeModalError('Thời lượng thử thách phải là số nguyên từ 3 đến 90 ngày.');
      return;
    }

    if (!formBadgeName.trim()) {
      setChallengeModalError('Tên huy hiệu hoàn thành không được để trống.');
      return;
    }

    try {
      setIsSubmitting(true);
      setChallengeModalError('');
      const payload = {
        title: formTitle.trim(),
        description: formDescription.trim(),
        durationDays: parsedDays,
        category: formCategory,
        difficulty: formDifficulty,
        badgeName: formBadgeName.trim(),
        badgeIcon: formBadgeIcon.trim() || 'military_tech',
        bannerUrl: formBannerUrl.trim() || null,
        status: formStatus,
        dailyTasks: formTasks,
        nutritionistNote: formNutritionistNote.trim() || null,
      };

      if (editingChallenge) {
        await challengesApi.updateChallenge(editingChallenge.id, payload);
      } else {
        await challengesApi.createChallenge(payload);
      }

      setIsChallengeModalOpen(false);
      await fetchData();
      setToast({
        message: editingChallenge
          ? 'Đã cập nhật chiến dịch thử thách.'
          : 'Đã tạo chiến dịch thử thách mới.',
        tone: 'success',
      });
    } catch (err) {
      setChallengeModalError(err.message || 'Lỗi khi lưu chiến dịch thử thách.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (isReadOnly || !deleteTarget) return;
    try {
      setDeleting(true);
      setDeleteError('');
      await challengesApi.deleteChallenge(deleteTarget.id);
      const title = deleteTarget.title;
      setDeleteTarget(null);
      await fetchData();
      setToast({ message: `Đã xóa thử thách "${title}".`, tone: 'success' });
    } catch (err) {
      setDeleteError(err.message || 'Không thể xóa thử thách.');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmReview = async (e) => {
    e.preventDefault();
    if (isReadOnly || !selectedCheckin) return;

    try {
      setIsSubmitting(true);
      setReviewError('');
      await challengesApi.reviewCheckin(selectedCheckin.id, {
        decision: reviewDecision,
        nutritionistComment: reviewComment.trim() || null,
      });
      setSelectedCheckin(null);
      await fetchData();
      setToast({
        message: `Đã thẩm định check-in ngày ${selectedCheckin.dayNumber} của ${selectedCheckin.userName}.`,
        tone: 'success',
      });
    } catch (err) {
      setReviewError(err.message || 'Lỗi khi thẩm định check-in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />

      <AdminPageHeader
        title="Thử thách"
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
                onClick={handleOpenCreate}
                className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
                <span>Thiết lập Thử thách Mới</span>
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
        label="Thử thách và bài check-in"
        selected={mainTab}
        onSelect={setMainTab}
        items={[
          { id: 'challenges', label: 'Thử thách' },
          { id: 'checkins', label: 'Bài check-in', count: !loading && !error ? stats.pendingCheckins : null },
        ]}
      />

      <FilterToolbar
        search={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Tìm thử thách hoặc thành viên"
        filters={
          mainTab === 'challenges'
            ? [
                {
                  key: 'status',
                  label: 'Trạng thái',
                  value: challengeStatusFilter,
                  onChange: setChallengeStatusFilter,
                  options: [
                    { value: 'all', label: 'Mọi trạng thái' },
                    { value: 'active', label: 'Đang diễn ra' },
                    { value: 'upcoming', label: 'Sắp mở' },
                    { value: 'completed', label: 'Đã kết thúc' },
                    { value: 'draft', label: 'Bản nháp' },
                  ],
                },
                {
                  key: 'category',
                  label: 'Danh mục',
                  value: categoryFilter,
                  onChange: setCategoryFilter,
                  options: [
                    { value: 'all', label: 'Mọi danh mục' },
                    { value: 'beginner', label: 'Khởi đầu Chay' },
                    { value: 'fitness', label: 'Đạm Cao & Thể Thao' },
                    { value: 'detox', label: 'Thanh lọc Xanh' },
                    { value: 'sugar_free', label: 'Giảm Đường' },
                    { value: 'habit', label: 'Thói quen Sống khỏe' },
                  ],
                },
                {
                  key: 'difficulty',
                  label: 'Độ khó',
                  value: difficultyFilter,
                  onChange: setDifficultyFilter,
                  options: [
                    { value: 'all', label: 'Mọi độ khó' },
                    { value: 'easy', label: 'Dễ tiếp cận' },
                    { value: 'medium', label: 'Trung bình' },
                    { value: 'hard', label: 'Nâng cao' },
                  ],
                },
              ]
            : [
                {
                  key: 'checkinStatus',
                  label: 'Trạng thái',
                  value: checkinStatusFilter,
                  onChange: setCheckinStatusFilter,
                  options: [
                    { value: 'all', label: 'Tất cả' },
                    { value: 'pending', label: 'Chờ duyệt' },
                    { value: 'approved', label: 'Đã duyệt' },
                    { value: 'rejected', label: 'Từ chối' },
                  ],
                },
              ]
        }
        resultCount={mainTab === 'challenges' ? visibleChallenges.length : visibleCheckins.length}
        onReset={() => {
          setSearchQuery('');
          if (mainTab === 'challenges') {
            setChallengeStatusFilter('all');
            setCategoryFilter('all');
            setDifficultyFilter('all');
          } else {
            setCheckinStatusFilter('pending');
          }
        }}
      />

      {loading ? (
        <LoadingSkeleton rows={4} variant={mainTab === 'challenges' ? 'cards' : 'table'} />
      ) : mainTab === 'challenges' ? (
        visibleChallenges.length === 0 ? (
          <div className="rounded-2xl bg-surface border border-outline-variant p-6">
            <EmptyState
              icon={<Award className="w-6 h-6 text-primary" />}
              title="Chưa có chiến dịch thử thách phù hợp"
              description="Thiết lập thử thách mới hoặc thay đổi bộ lọc."
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleChallenges.map((challenge) => {
              const bannerSrc = challenge.bannerUrl
                ? recipeImageUrl(challenge.bannerUrl)
                : '';
              return (
                <div
                  key={challenge.id}
                  className="bg-surface rounded-2xl border border-outline-variant flex flex-col overflow-hidden hover:border-primary/40 transition-colors"
                >
                  <div className="h-36 relative bg-surface-container">
                    {bannerSrc ? (
                      <img
                        src={bannerSrc}
                        alt={challenge.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-linear-to-br from-[#2b543c] to-[#1f412d]" />
                    )}
                    <div className="absolute inset-0 bg-linear-to-t from-[#111a15]/85 via-[#111a15]/30 to-transparent" />
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#111a15]/70 text-white text-[11px] font-mono font-semibold">
                        {challenge.durationDays} ngày · {DIFFICULTY_LABELS[challenge.difficulty] || challenge.difficulty}
                      </span>
                      <StatusPill
                        status={challenge.status === 'completed' ? 'ended' : challenge.status}
                        label={CHALLENGE_STATUS_LABELS[challenge.status] || challenge.status}
                        size="xs"
                      />
                    </div>
                    <div className="absolute bottom-3 left-3 right-3 text-white space-y-0.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#d9ed94]">
                        {renderIcon(challenge.badgeIcon || 'military_tech', { className: 'w-3.5 h-3.5' })}
                        <span className="truncate">{challenge.badgeName}</span>
                      </div>
                      <h3 className="text-base font-bold line-clamp-1">{challenge.title}</h3>
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                    <div className="space-y-2">
                      <p className="text-on-surface-variant line-clamp-2 leading-relaxed">
                        {challenge.description || 'Không có mô tả chi tiết.'}
                      </p>
                      {challenge.dailyTasks?.length > 0 && (
                        <ul className="space-y-1 text-on-surface bg-surface-container-low/70 p-2.5 rounded-xl border border-outline-variant/60">
                          {challenge.dailyTasks.slice(0, 3).map((t, i) => (
                            <li key={i} className="truncate">
                              · {t}
                            </li>
                          ))}
                        </ul>
                      )}
                      {challenge.nutritionistNote && (
                        <p className="text-[11px] text-primary line-clamp-1">
                          Ghi chú chuyên môn: {challenge.nutritionistNote}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-outline-variant flex items-center justify-between">
                      <span className="font-mono text-on-surface-variant">
                        <b className="text-on-surface">{formatVnNumber(challenge.participantsCount || 0)}</b> tham gia
                      </span>
                      {!isReadOnly && (
                        <div className="flex items-center gap-1">
                          <ActionIcon
                            icon={<Edit3 className="w-4 h-4" />}
                            label="Chỉnh sửa thử thách"
                            tone="primary"
                            onClick={() => handleOpenEdit(challenge)}
                          />
                          <ActionIcon
                            icon={<Trash2 className="w-4 h-4" />}
                            label="Xóa thử thách"
                            tone="danger"
                            onClick={() => {
                              setDeleteError('');
                              setDeleteTarget(challenge);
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
      ) : visibleCheckins.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-outline-variant p-6">
          <EmptyState
            icon={<ClipboardCheck className="w-6 h-6 text-primary" />}
            title="Không có lượt check-in nào phù hợp"
            description="Thử chuyển bộ lọc trạng thái sang Tất cả hoặc kiểm tra lại từ khóa."
          />
        </div>
      ) : (
        <div className="space-y-3">
          {visibleCheckins.map((item) => {
            const mediaSrc = item.mediaUrl ? recipeImageUrl(item.mediaUrl) : '';
            return (
              <div
                key={item.id}
                className="bg-surface rounded-2xl border border-outline-variant p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {mediaSrc ? (
                    <img
                      src={mediaSrc}
                      alt={item.mealTitle}
                      className="w-16 h-16 rounded-xl object-cover border border-outline-variant shrink-0"
                    />
                  ) : (
                    <AvatarBadge
                      name={item.userName}
                      src={item.userAvatar}
                      hasCustomAvatar={false}
                      size="lg"
                    />
                  )}
                  <div className="text-xs space-y-1 min-w-0">
                    <span className="font-semibold text-primary block truncate">
                      {item.challengeTitle} · Ngày {item.dayNumber}
                    </span>
                    <h4 className="font-bold text-sm text-on-surface truncate">{item.mealTitle}</h4>
                    <div className="flex items-center gap-2 text-on-surface-variant flex-wrap">
                      <AvatarBadge
                        name={item.userName}
                        src={item.userAvatar}
                        hasCustomAvatar={false}
                        size="xs"
                      />
                      <span className="font-semibold text-on-surface">{item.userName}</span>
                      <span>·</span>
                      <span className="font-mono">{item.createdAt}</span>
                    </div>
                    {item.notes && (
                      <p className="text-on-surface-variant line-clamp-1">{item.notes}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <StatusPill
                    status={item.status}
                    label={CHECKIN_STATUS_LABELS[item.status] || item.status}
                  />
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCheckin(item);
                        setReviewDecision('approved');
                        setReviewComment(
                          item.nutritionistComment || 'Mâm cơm đạt chuẩn dinh dưỡng thuần chay!'
                        );
                        setReviewError('');
                      }}
                      className="h-8 px-3.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer"
                    >
                      Thẩm định
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Challenge Modal */}
      <Modal
        isOpen={isChallengeModalOpen && !isReadOnly}
        onClose={() => setIsChallengeModalOpen(false)}
        title={editingChallenge ? 'Cập nhật Thử thách' : 'Tạo Chiến dịch Thử thách Mới'}
        subtitle="Thời lượng 3–90 ngày."
        headerIcon={<Award className="w-5 h-5" />}
        size="lg"
        error={challengeModalError}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsChallengeModalOpen(false)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="challenge-form"
              disabled={isSubmitting}
              className="h-9 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Đang lưu...' : 'Lưu chiến dịch'}
            </button>
          </>
        }
      >
        <form id="challenge-form" onSubmit={handleSaveChallenge} className="space-y-4 text-xs">
          <div>
            <label className="font-semibold text-on-surface block mb-1">
              Tên thử thách <span className="text-error">*</span>
            </label>
            <input
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="VD: 21 Ngày Khởi Đầu Thuần Chay Cân Bằng"
              className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div>
            <label className="font-semibold text-on-surface block mb-1">Mô tả mục tiêu</label>
            <textarea
              rows={2}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="font-semibold text-on-surface block mb-1">
                Số ngày (3–90) <span className="text-error">*</span>
              </label>
              <input
                type="number"
                min={3}
                max={90}
                required
                value={formDurationDays}
                onChange={(e) => setFormDurationDays(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm font-mono text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="font-semibold text-on-surface block mb-1">Danh mục</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="beginner">Khởi đầu Chay</option>
                <option value="fitness">Đạm Cao & Thể Thao</option>
                <option value="detox">Thanh lọc Xanh</option>
                <option value="sugar_free">Giảm Đường</option>
                <option value="habit">Thói quen Sống khỏe</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-on-surface block mb-1">Độ khó</label>
              <select
                value={formDifficulty}
                onChange={(e) => setFormDifficulty(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="easy">Dễ tiếp cận</option>
                <option value="medium">Trung bình</option>
                <option value="hard">Nâng cao</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-on-surface block mb-1">Trạng thái</label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="active">Đang diễn ra (active)</option>
                <option value="upcoming">Sắp mở (upcoming)</option>
                <option value="completed">Đã kết thúc (completed)</option>
                <option value="draft">Bản nháp (draft)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-on-surface block mb-1">
                Tên huy hiệu hoàn thành <span className="text-error">*</span>
              </label>
              <input
                type="text"
                required
                value={formBadgeName}
                onChange={(e) => setFormBadgeName(e.target.value)}
                placeholder="VD: Hiệp Sĩ Thực Dưỡng"
                className="w-full h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="font-semibold text-on-surface block mb-1">Biểu tượng huy hiệu</label>
              <div className="grid grid-cols-4 gap-1.5">
                {BADGE_ICON_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    title={opt.label}
                    onClick={() => setFormBadgeIcon(opt.key)}
                    className={cn(
                      'h-9 rounded-xl border flex items-center justify-center gap-1 text-[11px] font-medium cursor-pointer transition-colors',
                      formBadgeIcon === opt.key
                        ? 'bg-secondary-container border-primary text-primary'
                        : 'bg-surface-container-lowest border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
                    )}
                  >
                    {renderIcon(opt.key, { className: 'w-4 h-4' })}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <ImageUploadField
            label="Ảnh Banner Chiến dịch (URL hoặc tải ảnh lên)"
            value={formBannerUrl}
            onChange={setFormBannerUrl}
          />

          <div className="space-y-2">
            <label className="font-semibold text-on-surface block">Nhiệm vụ hàng ngày</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTaskInput}
                onChange={(e) => setNewTaskInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (newTaskInput.trim()) {
                      setFormTasks([...formTasks, newTaskInput.trim()]);
                      setNewTaskInput('');
                    }
                  }
                }}
                placeholder="Nhập nhiệm vụ hàng ngày..."
                className="flex-1 h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newTaskInput.trim()) return;
                  setFormTasks([...formTasks, newTaskInput.trim()]);
                  setNewTaskInput('');
                }}
                className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface-container-low hover:bg-surface-container font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Thêm</span>
              </button>
            </div>
            {formTasks.length > 0 && (
              <div className="space-y-1.5">
                {formTasks.map((t, idx) => (
                  <div
                    key={idx}
                    className="flex justify-between items-center px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant"
                  >
                    <span className="text-on-surface">{t}</span>
                    <button
                      type="button"
                      onClick={() => setFormTasks(formTasks.filter((_, i) => i !== idx))}
                      aria-label="Xóa nhiệm vụ"
                      className="p-1 rounded text-error hover:bg-error-container cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="font-semibold text-on-surface block mb-1">
              Ghi chú chuyên môn của Chuyên gia dinh dưỡng
            </label>
            <textarea
              rows={2}
              value={formNutritionistNote}
              onChange={(e) => setFormNutritionistNote(e.target.value)}
              placeholder="Lưu ý về đạm, B12, sắt hoặc nhóm người nên cân nhắc..."
              className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>
        </form>
      </Modal>

      {/* Check-in Review Modal */}
      <Modal
        isOpen={Boolean(selectedCheckin) && !isReadOnly}
        onClose={() => setSelectedCheckin(null)}
        title={
          selectedCheckin
            ? `Thẩm định Check-in Ngày ${selectedCheckin.dayNumber}`
            : 'Thẩm định Check-in'
        }
        subtitle={
          selectedCheckin
            ? `${selectedCheckin.userName} · ${selectedCheckin.challengeTitle}`
            : undefined
        }
        headerIcon={<ClipboardCheck className="w-5 h-5" />}
        size="sm"
        error={reviewError}
        footer={
          <>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setSelectedCheckin(null)}
              className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="submit"
              form="review-checkin-form"
              disabled={isSubmitting}
              className="h-9 px-5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? 'Đang gửi...' : 'Xác nhận'}
            </button>
          </>
        }
      >
        {selectedCheckin && (
          <form id="review-checkin-form" onSubmit={handleConfirmReview} className="space-y-4 text-xs">
            {selectedCheckin.mediaUrl && (
              <img
                src={recipeImageUrl(selectedCheckin.mediaUrl)}
                alt={selectedCheckin.mealTitle}
                className="w-full h-44 object-cover rounded-xl border border-outline-variant"
              />
            )}
            <div className="p-3 rounded-xl bg-surface-container-low border border-outline-variant">
              <p className="font-semibold text-on-surface">{selectedCheckin.mealTitle}</p>
              {selectedCheckin.notes && (
                <p className="text-on-surface-variant mt-1">{selectedCheckin.notes}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setReviewDecision('approved')}
                className={cn(
                  'p-2.5 rounded-xl border font-semibold cursor-pointer transition-colors',
                  reviewDecision === 'approved'
                    ? 'bg-secondary-container border-primary text-on-secondary-container'
                    : 'bg-surface-container-lowest border-outline-variant text-on-surface'
                )}
              >
                Phê duyệt
              </button>
              <button
                type="button"
                onClick={() => setReviewDecision('rejected')}
                className={cn(
                  'p-2.5 rounded-xl border font-semibold cursor-pointer transition-colors',
                  reviewDecision === 'rejected'
                    ? 'bg-error-container border-error text-error'
                    : 'bg-surface-container-lowest border-outline-variant text-on-surface'
                )}
              >
                Yêu cầu chụp lại
              </button>
            </div>

            <div>
              <label className="font-semibold text-on-surface block mb-1">Nhận xét gửi hội viên</label>
              <textarea
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Nhận xét gửi người dùng..."
                className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface focus:outline-none focus:border-primary"
              />
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Challenge Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          setDeleteTarget(null);
          setDeleteError('');
        }}
        onConfirm={handleConfirmDelete}
        title="Xóa chiến dịch thử thách"
        description={
          deleteTarget
            ? `Xóa thử thách "${deleteTarget.title}" khỏi hệ thống?`
            : ''
        }
        confirmLabel="Xóa thử thách"
        tone="danger"
        loading={deleting}
        error={deleteError}
      />
    </div>
  );
};
