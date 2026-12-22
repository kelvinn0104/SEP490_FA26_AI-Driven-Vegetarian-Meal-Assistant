import { DialogLayer, ReviewImage } from '../../components/admin/AdminPrimitives';
import { useRef, useState, useEffect, useMemo } from 'react';
import { Eye, Pencil, Plus, Trash2, X, ZoomIn } from 'lucide-react';
import { challengesApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import {
  SuperAdminReadOnlyBanner,
  ApiErrorBanner,
  ImageUploadField,
} from '../../components/ui/OperationalHelpers';
import { useDialog } from '../../components/ui/DialogProvider';
import { AdminPageHeader, SectionSwitch } from '../../components/admin/AdminPrimitives';

const CHALLENGE_STATUS_LABELS = {
  active: 'Đang diễn ra',
  upcoming: 'Sắp mở',
  completed: 'Đã kết thúc',
  draft: 'Bản nháp',
};

const CHECKIN_STATUS_META = {
  pending: { label: 'Chờ duyệt', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  approved: { label: 'Đã duyệt', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  rejected: { label: 'Từ chối', cls: 'bg-rose-100 text-rose-800 border-rose-200' },
};

export const VeganChallengeManagementScreen = ({ readOnly = false }) => {
  const { isSuperAdmin } = useAuth();
  const { confirm } = useDialog();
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

  const [mainTab, setMainTab] = useState(() => new URLSearchParams(location.search).get('filter') === 'checkins' ? 'checkins' : 'challenges');
  const [challengeStatusFilter, setChallengeStatusFilter] = useState(() => new URLSearchParams(location.search).get('filter') === 'active' ? 'active' : 'all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [difficultyFilter, setDifficultyFilter] = useState('all');
  const [checkinStatusFilter, setCheckinStatusFilter] = useState('pending');
  const [searchQuery, setSearchQuery] = useState('');

  const [isChallengeModalOpen, setIsChallengeModalOpen] = useState(false);
  const [editingChallenge, setEditingChallenge] = useState(null);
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

  const [selectedCheckin, setSelectedCheckin] = useState(null);
  const [reviewDecision, setReviewDecision] = useState('approved');
  const [reviewComment, setReviewComment] = useState('');

  const [detailChallenge, setDetailChallenge] = useState(null);
  const [detailCheckins, setDetailCheckins] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [previewImage, setPreviewImage] = useState(null);

  const [formError, setFormError] = useState('');
  const listRequest = useRef(0);
  const pendingSearch = useRef();
  const fetchData = async () => {
    clearTimeout(pendingSearch.current);
    const request = ++listRequest.current;
    try {
      setLoading(true);
      setError('');
      const [challengeList, statData, checkinList] = await Promise.all([
        mainTab !== 'challenges' ? null : challengesApi.getChallenges({
          status: challengeStatusFilter !== 'all' ? challengeStatusFilter : undefined,
          category: categoryFilter !== 'all' ? categoryFilter : undefined,
          difficulty: difficultyFilter !== 'all' ? difficultyFilter : undefined,
          search: searchQuery.trim() || undefined,
        }),
        challengesApi.getStats(),
        mainTab !== 'checkins' ? null : challengesApi.getCheckinsQueue({
          status: checkinStatusFilter !== 'all' ? checkinStatusFilter : undefined,
          search: searchQuery.trim() || undefined,
        }),
      ]);

      if (request !== listRequest.current) return;
      if (challengeList) setChallenges(challengeList);
      if (statData) setStats(statData);
      if (checkinList) setCheckins(checkinList);
      if (detailChallenge) {
        const updatedTarget = (challengeList || []).find((c) => c.id === detailChallenge.id);
        if (updatedTarget) setDetailChallenge(updatedTarget);
      }
    } catch {
      if (request === listRequest.current) setError('Chưa tải được danh sách thử thách.');
    } finally {
      if (request === listRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    pendingSearch.current = setTimeout(fetchData, searchQuery.trim() ? 320 : 0);
    return () => {
      clearTimeout(pendingSearch.current);
      listRequest.current++;
    };
  }, [searchQuery, mainTab, challengeStatusFilter, categoryFilter, difficultyFilter, checkinStatusFilter]);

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
    setFormStatus('draft');
    setFormTasks([]);
    setFormNutritionistNote('');
    setNewTaskInput('');
    setFormError('');
    setIsChallengeModalOpen(true);
  };

  const handleOpenEdit = (challenge) => {
    if (isReadOnly) return;
    setEditingChallenge(challenge);
    setFormTitle(challenge.title);
    setFormDescription(challenge.description || '');
    setFormDurationDays(challenge.durationDays || 7);
    setFormCategory(challenge.category || 'beginner');
    setFormDifficulty(challenge.difficulty || 'easy');
    setFormBadgeName(challenge.badgeName || 'Mầm Xanh');
    setFormBadgeIcon(challenge.badgeIcon || 'military_tech');
    setFormBannerUrl(challenge.bannerUrl || '');
    setFormStatus(challenge.status || 'active');
    setFormTasks(challenge.dailyTasks ? [...challenge.dailyTasks] : []);
    setFormNutritionistNote(challenge.nutritionistNote || '');
    setNewTaskInput('');
    setFormError('');
    setIsChallengeModalOpen(true);
  };

  const handleSaveChallenge = async (e) => {
    e.preventDefault();
    if (isReadOnly || isSubmitting) return;
    if (!formTitle.trim()) return setFormError('Nhập tên thử thách.');
    if (newTaskInput.trim()) return setFormError('Thêm nhiệm vụ đang nhập hoặc xóa nội dung trước khi lưu.');
    setFormError('');

    try {
      setIsSubmitting(true);
      setError('');
      const payload = {
        title: formTitle.trim(),
        description: formDescription.trim(),
        durationDays: Number(formDurationDays),
        category: formCategory,
        difficulty: formDifficulty,
        badgeName: formBadgeName.trim(),
        badgeIcon: formBadgeIcon.trim(),
        bannerUrl: formBannerUrl.trim() || null,
        status: formStatus,
        dailyTasks: formTasks,
        nutritionistNote: formNutritionistNote.trim(),
      };

      if (editingChallenge) {
        await challengesApi.updateChallenge(editingChallenge.id, payload);
      } else {
        await challengesApi.createChallenge(payload);
      }

      setIsChallengeModalOpen(false);
      await fetchData();
    } catch (err) {
      setFormError(err.message || 'Chưa lưu được thử thách.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteChallenge = async (challenge) => {
    if (isReadOnly) return;
    const ok = await confirm({
      title: 'Xóa chiến dịch thử thách',
      message: `Xóa chiến dịch thử thách "${challenge.title}"?`,
      confirmText: 'Xóa thử thách',
      tone: 'danger',
      icon: 'delete_forever',
    });
    if (!ok) return;
    try {
      setError('');
      await challengesApi.deleteChallenge(challenge.id);
      await fetchData();
    } catch (err) {
      setError(err.message || 'Không thể xóa thử thách.');
    }
  };

  const detailRequest = useRef(0);
  const loadChallengeDetail = async (challengeId) => {
    const request = ++detailRequest.current;
    try {
      setDetailLoading(true);
      setDetailError('');
      const list = await challengesApi.getCheckinsQueue({ challengeId });
      if (request === detailRequest.current) setDetailCheckins(list || []);
    } catch (err) {
      if (request === detailRequest.current) setDetailError(err.message || 'Không thể tải danh sách thành viên tham gia thử thách.');
    } finally {
      if (request === detailRequest.current) setDetailLoading(false);
    }
  };

  const handleOpenDetail = (challenge) => {
    setDetailChallenge(challenge);
    setDetailCheckins([]);
    loadChallengeDetail(challenge.id);
  };

  const participantSummary = useMemo(() => {
    const byUser = new Map();
    for (const c of detailCheckins) {
      const uid = c.userId || c.userEmail || c.userName;
      if (!byUser.has(uid)) {
        byUser.set(uid, {
          userId: uid,
          userName: c.userName || 'Hội viên',
          userEmail: c.userEmail || '',
          userAvatar: c.userAvatar || '',
          totalCheckins: 0,
          approvedDays: new Set(),
          pendingCount: 0,
          rejectedCount: 0,
          latestStatus: c.status || 'pending',
          latestAt: c.createdAt || '',
        });
      }
      const entry = byUser.get(uid);
      entry.totalCheckins += 1;
      if (c.status === 'approved') entry.approvedDays.add(c.dayNumber);
      else if (c.status === 'pending') entry.pendingCount += 1;
      else if (c.status === 'rejected') entry.rejectedCount += 1;
    }
    return Array.from(byUser.values()).map((item) => ({
      ...item,
      approvedDaysCount: item.approvedDays.size,
    }));
  }, [detailCheckins]);

  const handleConfirmReview = async (e) => {
    e.preventDefault();
    if (isReadOnly || !selectedCheckin || isSubmitting) return;

    try {
      setIsSubmitting(true);
      setError('');
      await challengesApi.reviewCheckin(selectedCheckin.id, {
        decision: reviewDecision,
        nutritionistComment: reviewComment.trim(),
      });
      const reviewedChallengeId = selectedCheckin.challengeId;
      setSelectedCheckin(null);
      await fetchData();
      if (detailChallenge && detailChallenge.id === reviewedChallengeId) {
        await loadChallengeDetail(reviewedChallengeId);
      }
    } catch (err) {
      setError(err.message || 'Lỗi khi thẩm định check-in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />
      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchData} />

      <AdminPageHeader title="Thử thách" actions={!isReadOnly && (
        <button type="button" onClick={handleOpenCreate} className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Tạo thử thách</span>
        </button>
      )} />

      <SectionSwitch label="Thử thách và bài check-in" selected={mainTab} onSelect={tab => { setMainTab(tab); setSearchQuery(''); }}
        items={[
          { id: 'challenges', label: 'Thử thách' },
          { id: 'checkins', label: 'Bài check-in', count: !loading && !error ? stats.pendingCheckins : null },
        ]}
      />

      <div className="bg-surface-container-lowest p-4 rounded-xl border border-surface-container-high/60 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchData();
          }}
          className="flex-1 min-w-[240px]"
        >
          <input
            type="search" aria-label="Tìm kiếm trong thẻ hiện tại"
            placeholder={mainTab === 'challenges' ? 'Tìm thử thách' : 'Tìm thành viên check-in'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full px-4 py-2 text-xs bg-surface rounded-lg border border-surface-container-high"
          />
        </form>

        {mainTab === 'challenges' ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={challengeStatusFilter}
              onChange={(e) => setChallengeStatusFilter(e.target.value)}
              className="text-xs px-3 py-2 bg-surface rounded-lg border border-surface-container-high cursor-pointer"
            >
              <option value="all">Mọi trạng thái</option>
              <option value="active">Đang diễn ra</option>
              <option value="upcoming">Sắp mở</option>
              <option value="completed">Đã kết thúc</option>
              <option value="draft">Bản nháp</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs px-3 py-2 bg-surface rounded-lg border border-surface-container-high cursor-pointer"
            >
              <option value="all">Mọi danh mục</option>
              <option value="beginner">Khởi đầu Chay</option>
              <option value="fitness">Đạm Cao & Thể Thao</option>
              <option value="detox">Thanh lọc Xanh</option>
              <option value="sugar_free">Giảm Đường</option>
            </select>
            <select
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value)}
              className="text-xs px-3 py-2 bg-surface rounded-lg border border-surface-container-high cursor-pointer"
            >
              <option value="all">Mọi độ khó</option>
              <option value="easy">Dễ</option>
              <option value="medium">Trung bình</option>
              <option value="hard">Nâng cao</option>
            </select>
          </div>
        ) : (
          <select
            value={checkinStatusFilter}
            onChange={(e) => setCheckinStatusFilter(e.target.value)}
            className="text-xs px-3 py-2 bg-surface rounded-lg border border-surface-container-high cursor-pointer"
          >
            <option value="all">Tất cả</option>
            <option value="pending">Chờ duyệt</option>
            <option value="approved">Đã duyệt</option>
            <option value="rejected">Từ chối</option>
          </select>
        )}
      </div>

      {loading ? (
        <div className="py-16 text-center text-xs text-outline">Đang tải dữ liệu thử thách...</div>
      ) : mainTab === 'challenges' ? (
        challenges.length === 0 ? (
          <div className="py-16 text-center bg-surface-container-lowest rounded-2xl border border-surface-container-high/60 p-8 text-xs text-outline">
            Không có thử thách phù hợp.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {challenges.map((challenge) => (
              <div
                key={challenge.id}
                className="bg-surface-container-lowest rounded-2xl border border-surface-container-high/60 shadow-xs flex flex-col overflow-hidden"
              >
                <div
                  onClick={() => handleOpenDetail(challenge)}
                  className="h-36 relative bg-surface-container cursor-pointer group"
                >
                  {challenge.bannerUrl ? (
                    <ReviewImage
                      src={challenge.bannerUrl}
                      alt={challenge.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full bg-linear-to-r from-emerald-700 to-teal-800" />
                  )}
                  <div className="absolute inset-0 bg-linear-to-t from-black/80 via-black/30 to-transparent" />
                  <div className="absolute top-3 left-3 right-3 flex justify-between text-xs font-bold text-white">
                    <span className="px-2 py-0.5 rounded bg-black/60">
                      {challenge.durationDays} ngày
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-600">
                      {CHALLENGE_STATUS_LABELS[challenge.status] || challenge.statusLabel || challenge.status}
                    </span>
                  </div>
                  <div className="absolute bottom-3 left-3 right-3 text-white">
                    <p className="text-xs text-emerald-300">{challenge.badgeName}</p>
                    <h3 className="text-base font-bold line-clamp-1 group-hover:underline">{challenge.title}</h3>
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-3 text-xs">
                  <div onClick={() => handleOpenDetail(challenge)} className="cursor-pointer">
                    <p className="text-on-surface-variant line-clamp-2">{challenge.description}</p>
                    {challenge.dailyTasks?.length > 0 && (
                      <ul className="mt-2 space-y-1 text-on-surface">
                        {challenge.dailyTasks.slice(0, 3).map((t, i) => (
                          <li key={i} className="truncate">
                            • {t}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="pt-3 border-t border-surface-container-high/60 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-outline whitespace-nowrap">
                      <span>{challenge.participantsCount || 0} tham gia</span>
                      {(challenge.pendingCheckinsCount || 0) > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-sans font-semibold">
                          {challenge.pendingCheckinsCount} chờ duyệt
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenDetail(challenge)}
                        title="Xem chi tiết nội dung & người tham gia"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container text-on-surface hover:text-primary font-semibold whitespace-nowrap cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Chi tiết</span>
                      </button>
                      {!isReadOnly && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(challenge)}
                            title="Chỉnh sửa thử thách"
                            aria-label="Chỉnh sửa thử thách"
                            className="p-1.5 rounded-lg text-on-surface-variant hover:text-primary cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteChallenge(challenge)}
                            title="Xóa thử thách"
                            aria-label="Xóa thử thách"
                            className="p-1.5 rounded-lg text-on-surface-variant hover:text-error cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : checkins.length === 0 ? (
        <div className="py-16 text-center bg-surface-container-lowest rounded-2xl border border-surface-container-high/60 p-8 text-xs text-outline">
          Không có lượt check-in nào trong danh sách này.
        </div>
      ) : (
        <div className="space-y-3">
          {checkins.map((item) => (
            <div
              key={item.id}
              className="bg-surface-container-lowest rounded-2xl border border-surface-container-high/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-3">
                {item.mediaUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewImage({
                        url: item.mediaUrl,
                        title: `Ngày ${item.dayNumber} · ${item.mealTitle}`,
                        subtitle: `${item.userName}${item.createdAt ? ` · ${item.createdAt}` : ''}`,
                      })
                    }
                    title="Bấm để xem ảnh lớn"
                    className="relative group shrink-0 rounded-xl overflow-hidden cursor-zoom-in"
                  >
                    <ReviewImage
                      src={item.mediaUrl}
                      alt={item.mealTitle}
                      className="w-16 h-16 object-cover transition-transform group-hover:scale-105"
                    />
                    <span className="absolute inset-0 bg-black/0 group-hover:bg-black/30 grid place-items-center transition-colors">
                      <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100" aria-hidden="true" />
                    </span>
                  </button>
                )}
                <div className="text-xs space-y-1">
                  <span className="font-bold text-primary">
                    {item.challengeTitle} • Ngày {item.dayNumber}
                  </span>
                  <h4 className="font-bold text-sm text-on-surface">{item.mealTitle}</h4>
                  <p className="text-outline">
                    Hội viên: <b>{item.userName}</b> • {item.createdAt}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-surface-container text-xs font-bold">
                  {CHECKIN_STATUS_META[item.status]?.label || item.status}
                </span>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(''); setSelectedCheckin(item);
                      setReviewDecision('approved');
                      setReviewComment(item.nutritionistComment || 'Mâm cơm đạt chuẩn dinh dưỡng thuần chay!');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
                  >
                    Thẩm định
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {isChallengeModalOpen && !isReadOnly && (
        <DialogLayer label="Thông tin thử thách" className="max-w-2xl rounded-xl" onClose={() => !isSubmitting && setIsChallengeModalOpen(false)}>
          <div className="bg-surface-container-lowest w-full max-w-2xl rounded-2xl border border-surface-container-high shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-surface-container-high flex items-center justify-between">
              <h3 className="text-lg font-bold text-on-surface">
                {editingChallenge ? 'Sửa thử thách' : 'Tạo thử thách'}
              </h3>
              <button
                type="button"
                disabled={isSubmitting} onClick={() => setIsChallengeModalOpen(false)}
                aria-label="Đóng"
                className="p-1 rounded-lg text-on-surface-variant cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveChallenge} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              <div>
                <label htmlFor="VeganChallengeManagement-formTitle" className="font-bold text-on-surface block mb-1">Tên thử thách *</label>
                <input id="VeganChallengeManagement-formTitle"
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full px-3 py-2 bg-surface rounded-xl border border-surface-container-high"
                />
              </div>

              <div>
                <label htmlFor="VeganChallengeManagement-formDescription" className="font-bold text-on-surface block mb-1">Mô tả mục tiêu</label>
                <textarea id="VeganChallengeManagement-formDescription"
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-surface rounded-xl border border-surface-container-high"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="VeganChallengeManagement-formDurationDays" className="font-bold block mb-1">Số ngày</label>
                  <input id="VeganChallengeManagement-formDurationDays"
                    type="number"
                    required inputMode="numeric" min={3}
                    max={90}
                    value={formDurationDays}
                    onChange={(e) => setFormDurationDays(e.target.value)}
                    className="w-full px-3 py-2 bg-surface rounded-xl border border-surface-container-high"
                  />
                </div>
                <div>
                  <label htmlFor="VeganChallengeManagement-formCategory" className="font-bold block mb-1">Danh mục</label>
                  <select id="VeganChallengeManagement-formCategory"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-surface rounded-xl border border-surface-container-high"
                  >
                    <option value="beginner">Khởi đầu Chay</option>
                    <option value="fitness">Đạm Cao</option>
                    <option value="detox">Thanh lọc</option>
                    <option value="sugar_free">Giảm Đường</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="VeganChallengeManagement-formStatus" className="font-bold block mb-1">Trạng thái</label>
                  <select id="VeganChallengeManagement-formStatus"
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="w-full px-3 py-2 bg-surface rounded-xl border border-surface-container-high"
                  >
                    <option value="active">Đang diễn ra</option>
                    <option value="upcoming">Sắp mở</option>
                    <option value="completed">Đã kết thúc</option>
                    <option value="draft">Bản nháp</option>
                  </select>
                </div>
                <label className="font-bold">Độ khó
                  <select value={formDifficulty} onChange={e => setFormDifficulty(e.target.value)}
                    className="mt-1 w-full px-3 py-2 bg-surface rounded-xl border border-surface-container-high font-normal">
                    <option value="easy">Dễ</option>
                    <option value="medium">Trung bình</option>
                    <option value="hard">Nâng cao</option>
                  </select>
                </label>
              </div>

              <div className="space-y-1">
                <label htmlFor="VeganChallengeManagement-formBadgeName" className="font-semibold">Tên huy hiệu hoàn thành</label>
                <input id="VeganChallengeManagement-formBadgeName" value={formBadgeName} onChange={e => setFormBadgeName(e.target.value)}
                  className="w-full px-3 py-2" />
              </div>
              <ImageUploadField
                label="Ảnh bìa"
                value={formBannerUrl}
                onChange={setFormBannerUrl}
              />

              <div className="space-y-2">
                <label className="font-bold block">Nhiệm vụ hàng ngày</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTaskInput}
                    aria-label="Nhiệm vụ mới"
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        e.currentTarget.nextElementSibling?.click();
                      }
                    }}
                    onChange={(e) => setNewTaskInput(e.target.value)}
                    placeholder="Nhập nhiệm vụ..."
                    className="flex-1 px-3 py-2 bg-surface rounded-xl border border-surface-container-high"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newTaskInput.trim()) return;
                      if (formTasks.some(t => t.trim().toLowerCase() === newTaskInput.trim().toLowerCase())) {
                        setFormError('Nhiệm vụ này đã có trong danh sách.');
                        return;
                      }
                      setFormError('');
                      setFormTasks([...formTasks, newTaskInput.trim()]);
                      setNewTaskInput('');
                    }}
                    className="px-3 py-2 rounded-xl bg-surface-container-high font-bold cursor-pointer"
                  >
                    + Thêm
                  </button>
                </div>
                <div className="space-y-1">
                  {formTasks.map((t, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between items-center p-2 rounded-lg bg-surface border border-surface-container-high/50"
                    >
                      <span>{t}</span>
                      <button
                        type="button"
                        onClick={() => setFormTasks(formTasks.filter((_, i) => i !== idx))}
                        className="text-error cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting} onClick={() => setIsChallengeModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-surface-container font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-primary text-on-primary font-bold disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Đang lưu...' : 'Lưu thử thách'}
                </button>
              </div>
              <ApiErrorBanner error={formError} onDismiss={() => setFormError("")} />
            </form>
          </div>
        </DialogLayer>
      )}

      {detailChallenge && (
        <DialogLayer label="Chi tiết thử thách" className="max-w-3xl rounded-xl" onClose={() => setDetailChallenge(null)}>
          <div className="bg-surface-container-lowest w-full max-w-3xl rounded-2xl border border-surface-container-high shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="h-40 relative bg-surface-container shrink-0">
              {detailChallenge.bannerUrl ? (
                <ReviewImage
                  src={detailChallenge.bannerUrl}
                  alt={detailChallenge.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-linear-to-r from-emerald-700 to-teal-800" />
              )}
              <div className="absolute inset-0 bg-linear-to-t from-black/85 via-black/40 to-transparent" />
              <button
                type="button"
                onClick={() => setDetailChallenge(null)}
                aria-label="Đóng"
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/60 text-white hover:bg-black/80 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
              <div className="absolute bottom-4 left-6 right-6 text-white space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="px-2 py-0.5 rounded bg-emerald-600">
                    {detailChallenge.statusLabel || detailChallenge.status}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-black/55">
                    {detailChallenge.categoryLabel || detailChallenge.category}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-black/55">
                    {detailChallenge.difficultyLabel || detailChallenge.difficulty}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-black/55">
                    Huy hiệu: {detailChallenge.badgeName || 'Mầm Xanh'}
                  </span>
                </div>
                <h3 className="text-lg font-bold leading-snug">{detailChallenge.title}</h3>
                <p className="text-xs text-white/80">
                  Tạo bởi: {detailChallenge.creatorName || 'Điều phối viên (Mod)'}
                  {detailChallenge.createdAt ? ` · Ngày tạo: ${detailChallenge.createdAt}` : ''}
                </p>
              </div>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-surface border border-surface-container-high/70">
                  <div className="text-[11px] text-on-surface-variant">Người tham gia (đã duyệt)</div>
                  <div className="text-lg font-bold text-primary mt-0.5 font-mono">
                    {detailChallenge.participantsCount || 0} người
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-surface-container-high/70">
                  <div className="text-[11px] text-on-surface-variant">Tài khoản đã gửi điểm danh</div>
                  <div className="text-lg font-bold text-on-surface mt-0.5 font-mono">
                    {participantSummary.length} người
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-surface-container-high/70">
                  <div className="text-[11px] text-on-surface-variant">Tổng lượt check-in</div>
                  <div className="text-lg font-bold text-on-surface mt-0.5 font-mono">
                    {detailCheckins.length} lượt
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-surface-container-high/70">
                  <div className="text-[11px] text-on-surface-variant">Thời lượng / Hoàn thành</div>
                  <div className="text-lg font-bold text-emerald-700 mt-0.5 font-mono">
                    {detailChallenge.durationDays} ngày · {detailChallenge.completedCount || 0}
                  </div>
                </div>
              </div>

              <div className="space-y-3 bg-surface p-4 rounded-xl border border-surface-container-high/60">
                <div>
                  <h4 className="font-bold text-sm text-on-surface mb-1">Nội dung thử thách</h4>
                  <p className="text-on-surface-variant whitespace-pre-line leading-relaxed">
                    {detailChallenge.description || 'Chưa có mô tả chi tiết cho thử thách này.'}
                  </p>
                </div>

                {detailChallenge.dailyTasks?.length > 0 && (
                  <div>
                    <h5 className="font-bold text-on-surface mb-1.5">
                      Nhiệm vụ mỗi ngày ({detailChallenge.dailyTasks.length})
                    </h5>
                    <ul className="space-y-1 text-on-surface">
                      {detailChallenge.dailyTasks.map((t, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="text-emerald-600 font-bold">•</span>
                          <span>{t}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {detailChallenge.nutritionistNote && (
                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-emerald-950">
                    <span className="font-bold">Lưu ý chuyên gia dinh dưỡng: </span>
                    <span>{detailChallenge.nutritionistNote}</span>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-sm text-on-surface">
                    Danh sách đăng ký & điểm danh ({participantSummary.length} người · {detailCheckins.length} lượt)
                  </h4>
                  <button
                    type="button"
                    onClick={() => loadChallengeDetail(detailChallenge.id)}
                    className="px-2.5 py-1 rounded-lg bg-surface-container text-on-surface-variant hover:text-primary font-semibold cursor-pointer"
                  >
                    Làm mới
                  </button>
                </div>

                {detailError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                    {detailError}
                  </div>
                )}

                {detailLoading ? (
                  <div className="py-6 text-center text-outline">
                    Đang tải danh sách thành viên tham gia...
                  </div>
                ) : detailCheckins.length === 0 ? (
                  <div className="py-6 text-center rounded-xl bg-surface border border-surface-container-high/60 text-outline">
                    Chưa có thành viên nào gửi điểm danh cho thử thách này.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {participantSummary.map((p) => {
                        const badge = CHECKIN_STATUS_META[p.latestStatus] || CHECKIN_STATUS_META.pending;
                        return (
                          <div
                            key={p.userId}
                            className="p-3 rounded-xl bg-surface border border-surface-container-high/60 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {p.userAvatar ? (
                                <ReviewImage
                                  src={p.userAvatar}
                                  alt={p.userName}
                                  className="w-9 h-9 rounded-full object-cover shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-emerald-700 text-white grid place-items-center font-bold shrink-0">
                                  {(p.userName || 'U').slice(0, 1).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-bold text-on-surface truncate">{p.userName}</div>
                                <div className="text-[11px] text-outline truncate">
                                  {p.userEmail || 'Thành viên'} · {p.approvedDaysCount}/{detailChallenge.durationDays} ngày đạt ({p.totalCheckins} lượt gửi)
                                </div>
                              </div>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full border text-[11px] font-bold shrink-0 ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="space-y-2">
                      <h5 className="font-bold text-on-surface">Lịch sử check-in chi tiết</h5>
                      {detailCheckins.map((item) => {
                        const badge = CHECKIN_STATUS_META[item.status] || CHECKIN_STATUS_META.pending;
                        return (
                          <div
                            key={item.id}
                            className="p-3 rounded-xl bg-surface border border-surface-container-high/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              {item.mediaUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewImage({
                                      url: item.mediaUrl,
                                      title: `Ngày ${item.dayNumber} · ${item.mealTitle}`,
                                      subtitle: `${item.userName}${item.createdAt ? ` · ${item.createdAt}` : ''}`,
                                    })
                                  }
                                  title="Bấm để xem ảnh lớn"
                                  className="relative group shrink-0 rounded-lg overflow-hidden cursor-zoom-in border border-surface-container-high/60"
                                >
                                  <ReviewImage
                                    src={item.mediaUrl}
                                    alt={item.mealTitle}
                                    className="w-14 h-14 object-cover transition-transform group-hover:scale-105"
                                  />
                                  <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 grid place-items-center transition-colors">
                                    <ZoomIn className="w-4 h-4 text-white opacity-0 group-hover:opacity-100" aria-hidden="true" />
                                  </span>
                                </button>
                              )}
                              <div className="space-y-0.5 min-w-0">
                                <div className="font-bold text-on-surface">
                                  Ngày {item.dayNumber} · {item.mealTitle}
                                </div>
                                <div className="text-outline">
                                  <b>{item.userName}</b>
                                  {item.createdAt ? ` · ${item.createdAt}` : ''}
                                </div>
                                {item.notes && (
                                  <p className="text-on-surface-variant">Ghi chú: {item.notes}</p>
                                )}
                                {item.nutritionistComment && (
                                  <p className="text-emerald-800">
                                    Nhận xét ({item.reviewedByName || 'Mod'}): {item.nutritionistComment}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className={`px-2.5 py-1 rounded-full border font-bold ${badge.cls}`}>
                                {badge.label}
                              </span>
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setError(''); setSelectedCheckin(item);
                                    setReviewDecision('approved');
                                    setReviewComment(item.nutritionistComment || 'Mâm cơm đạt chuẩn dinh dưỡng thuần chay!');
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-primary text-on-primary font-bold cursor-pointer"
                                >
                                  Thẩm định
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-surface-container-high flex justify-end gap-2 shrink-0">
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailChallenge;
                    setDetailChallenge(null);
                    handleOpenEdit(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-primary text-on-primary font-bold cursor-pointer"
                >
                  Chỉnh sửa chiến dịch
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailChallenge(null)}
                className="px-4 py-2 rounded-xl bg-surface-container font-semibold cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </DialogLayer>
      )}

      {selectedCheckin && !isReadOnly && (
        <DialogLayer label="Duyệt bài điểm danh" className="max-w-md rounded-xl" onClose={() => !isSubmitting && setSelectedCheckin(null)}>
          <form
            onSubmit={handleConfirmReview}
            className="overflow-y-auto bg-surface-container-lowest w-full max-w-md rounded-2xl border border-surface-container-high shadow-2xl p-6 space-y-4 text-xs"
          >
            <h3 className="text-base font-bold text-on-surface">
              Duyệt Check-in Ngày {selectedCheckin.dayNumber} - {selectedCheckin.userName}
            </h3>
            {selectedCheckin.mediaUrl && (
              <button
                type="button"
                onClick={() =>
                  setPreviewImage({
                    url: selectedCheckin.mediaUrl,
                    title: `Ngày ${selectedCheckin.dayNumber} · ${selectedCheckin.mealTitle}`,
                    subtitle: selectedCheckin.userName,
                  })
                }
                title="Bấm để phóng to ảnh check-in"
                className="relative w-full h-40 rounded-xl overflow-hidden border border-surface-container-high/70 group cursor-zoom-in block"
              >
                <ReviewImage
                  src={selectedCheckin.mediaUrl}
                  alt={selectedCheckin.mealTitle}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-black/65 text-white text-[11px] font-semibold inline-flex items-center gap-1">
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                  Xem ảnh lớn
                </span>
              </button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setReviewDecision('approved')}
                className={`p-2.5 rounded-xl border font-bold cursor-pointer ${
                  reviewDecision === 'approved'
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                    : 'border-surface-container-high'
                }`}
              >
                Phê duyệt
              </button>
              <button
                type="button"
                onClick={() => setReviewDecision('rejected')}
                className={`p-2.5 rounded-xl border font-bold cursor-pointer ${
                  reviewDecision === 'rejected'
                    ? 'bg-rose-50 border-rose-500 text-rose-800'
                    : 'border-surface-container-high'
                }`}
              >
                Yêu cầu chụp lại
              </button>
            </div>
            <textarea
              rows={3}
              aria-label="Nhận xét gửi người dùng"
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Nhận xét gửi người dùng..."
              className="w-full p-3 rounded-xl bg-surface border border-surface-container-high"
            />
            <ApiErrorBanner error={error} onDismiss={() => setError('')} />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={isSubmitting} onClick={() => setSelectedCheckin(null)}
                className="px-4 py-2 rounded-xl bg-surface-container cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2 rounded-xl bg-primary text-on-primary font-bold cursor-pointer"
              >
                Xác nhận
              </button>
            </div>
          </form>
        </DialogLayer>
      )}

      {previewImage && (
        <DialogLayer label="Ảnh điểm danh" className="max-w-3xl rounded-xl" onClose={() => setPreviewImage(null)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-surface-container-lowest rounded-2xl border border-surface-container-high shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[90vh]"
          >
            <div className="px-5 py-3 border-b border-surface-container-high flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="font-bold text-sm text-on-surface truncate">
                  {previewImage.title || 'Ảnh điểm danh'}
                </h4>
                {previewImage.subtitle && (
                  <p className="text-xs text-outline truncate">{previewImage.subtitle}</p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-surface-container text-on-surface text-xs font-semibold hover:text-primary"
                >
                  Mở tab mới
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewImage(null)}
                  aria-label="Đóng"
                  className="p-1.5 rounded-lg bg-surface-container text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-black/90 flex items-center justify-center overflow-auto flex-1">
              <ReviewImage
                src={previewImage.url}
                alt={previewImage.title || 'Ảnh check-in'}
                className="max-h-[72vh] max-w-full object-contain rounded-lg"
              />
            </div>
          </div>
        </DialogLayer>
      )}
    </div>
  );
};
