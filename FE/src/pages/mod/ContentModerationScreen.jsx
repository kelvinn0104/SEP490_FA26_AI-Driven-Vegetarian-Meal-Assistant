import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { moderationApi } from '../../api';

const riskMeta = {
  safe: { label: 'GREEN · An toàn', badge: 'bg-emerald-100 text-emerald-800', panel: 'bg-emerald-50 border-emerald-200' },
  warning: { label: 'YELLOW · Cần xem', badge: 'bg-amber-100 text-amber-800', panel: 'bg-amber-50 border-amber-200' },
  danger: { label: 'RED · Nguy hiểm', badge: 'bg-red-100 text-red-800', panel: 'bg-red-50 border-red-200' },
  unknown: { label: 'GRAY · Chưa phân tích', badge: 'bg-gray-100 text-gray-700', panel: 'bg-gray-50 border-gray-200' },
};

function renderHighlightedContent(content, highlights = []) {
  if (!content || !highlights.length) return content || 'Không có mô tả chi tiết';
  let parts = [{ text: content, highlight: null }];
  [...highlights].sort((a, b) => (b.quote || '').length - (a.quote || '').length).forEach((highlight) => {
    if (!highlight.quote) return;
    const next = [];
    parts.forEach((part) => {
      if (part.highlight) { next.push(part); return; }
      let start = 0; let index = part.text.indexOf(highlight.quote);
      while (index >= 0) {
        if (index > start) next.push({ text: part.text.slice(start, index), highlight: null });
        next.push({ text: highlight.quote, highlight });
        start = index + highlight.quote.length;
        index = part.text.indexOf(highlight.quote, start);
      }
      if (start < part.text.length) next.push({ text: part.text.slice(start), highlight: null });
    });
    parts = next;
  });
  return parts.map((part, index) => part.highlight ? (
    <mark key={index} title={part.highlight.reason} className={`rounded px-0.5 cursor-help ${part.highlight.category === 'non_vegan' || part.highlight.category === 'offensive' || part.highlight.category === 'adult' || part.highlight.category === 'violence' ? 'bg-red-200 text-red-950' : 'bg-amber-200 text-amber-950'}`}>{part.text}</mark>
  ) : <React.Fragment key={index}>{part.text}</React.Fragment>);
}

export const ContentModerationScreen = ({ onUpdatePendingCount }) => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all');
  const [selectedItem, setSelectedItem] = useState(null);
  const [riskFilter, setRiskFilter] = useState('all');
  const [riskCounts, setRiskCounts] = useState({ safe: 0, warning: 0, danger: 0, unknown: 0, total: 0 });

  const fetchPendingQueue = async () => {
    try {
      setLoading(true);
      let data;
      try {
        const queue = await moderationApi.getQueue({ page: 1, pageSize: 100 });
        data = queue?.items || [];
      } catch {
        // Backward-compatible fallback if an older API instance is running.
        data = await moderationApi.getPending();
      }
      setItems(data || []);
      try { setRiskCounts(await moderationApi.getRiskCounts() || { safe: 0, warning: 0, danger: 0, unknown: 0, total: data?.length || 0 }); } catch { /* older API */ }
      if (onUpdatePendingCount) onUpdatePendingCount(data ? data.length : 0);
    } catch (err) {
      console.error('Failed to load moderation queue from database:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPendingQueue();
  }, []);

  useEffect(() => {
    if (!selectedItem) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedItem(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedItem]);

  const pendingItems = items.filter((i) => i.status === 'pending');

  const filteredItems = pendingItems.filter((i) => {
    const matchesType = activeTab === 'all' || i.type === activeTab;
    const matchesRisk = riskFilter === 'all' || (i.riskLevel || 'unknown') === riskFilter;
    return matchesType && matchesRisk;
  });

  const handleAction = async (id, newStatus, suggestedReason = '') => {
    try {
      if (newStatus === 'approved') {
        await moderationApi.approve(id, 'Nội dung đạt chuẩn thuần chay và dinh dưỡng.');
        alert('Đã PHÊ DUYỆT và xuất bản nội dung thành công!');
      } else if (newStatus === 'rejected') {
        const reason = window.prompt('Nhập lý do từ chối:', suggestedReason || 'Nội dung vi phạm tiêu chuẩn cộng đồng.');
        if (reason === null) return; // User cancelled prompt
        await moderationApi.reject(id, reason || 'Nội dung vi phạm tiêu chuẩn.');
        alert('Đã TỪ CHỐI nội dung vi phạm.');
      } else if (newStatus === 'revision') {
        const reason = window.prompt('Nhập yêu cầu cần tác giả chỉnh sửa:', suggestedReason || 'Vui lòng bổ sung đầy đủ thông tin định lượng.');
        if (reason === null) return;
        await moderationApi.requestRevision(id, reason || 'Yêu cầu bổ sung thông tin.');
        alert('Đã gửi YÊU CẦU CHỈNH SỬA cho tác giả.');
      }

      if (selectedItem?.id === id) {
        setSelectedItem(null);
      }
      await fetchPendingQueue();
    } catch (err) {
      alert(`Lỗi khi xử lý kiểm duyệt: ${err.message || 'Thao tác không thành công'}`);
    }
  };

  return (
    <div className="flex flex-col w-full gap-space-lg">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-error text-xs font-bold uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-error animate-ping"></span>
            <span>Hàng đợi kiểm duyệt tự động & chuyên gia</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight mt-1">
            Kiểm duyệt bài viết cộng đồng
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant font-medium">
            AI hỗ trợ đánh giá rủi ro và chỉ ra đoạn cần chú ý. Quyết định cuối cùng thuộc về Moderator.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="px-3.5 py-1.5 rounded-full bg-error-container text-on-error-container text-xs font-bold font-mono">
            {pendingItems.length} mục đang chờ xử lý
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-surface-container-high/60 pb-1 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'all'
              ? 'bg-surface-container-lowest text-primary shadow-xs border border-surface-container-high'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          Tất cả ({pendingItems.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('recipe')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'recipe'
              ? 'bg-surface-container-lowest text-primary shadow-xs border border-surface-container-high'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          Công thức món ({pendingItems.filter((i) => i.type === 'recipe').length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('blog')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'blog'
              ? 'bg-surface-container-lowest text-primary shadow-xs border border-surface-container-high'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          Bài viết ({pendingItems.filter((i) => i.type === 'blog').length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('video')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'video'
              ? 'bg-surface-container-lowest text-primary shadow-xs border border-surface-container-high'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          Video Thực dưỡng ({pendingItems.filter((i) => i.type === 'video').length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('report')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'report'
              ? 'bg-surface-container-lowest text-error shadow-xs border border-surface-container-high'
              : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          Báo cáo vi phạm ({pendingItems.filter((i) => i.type === 'report').length})
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-on-surface-variant mr-1">Mức rủi ro:</span>
        {[
          ['all', `Tất cả (${riskCounts.total || pendingItems.length})`],
          ['danger', `🔴 ${riskCounts.danger || 0}`],
          ['warning', `🟡 ${riskCounts.warning || 0}`],
          ['safe', `🟢 ${riskCounts.safe || 0}`],
          ['unknown', `⚪ ${riskCounts.unknown || 0}`],
        ].map(([value, label]) => (
          <button key={value} type="button" onClick={() => setRiskFilter(value)}
            className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${riskFilter === value ? 'border-primary bg-primary/10 text-primary' : 'border-surface-container-high text-on-surface-variant hover:bg-surface-container-low'}`}>
            {label}
          </button>
        ))}
      </div>

      {/* Loading State */}
      {loading && (
        <div className="py-20 flex flex-col items-center justify-center gap-3">
          <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin"></div>
          <span className="text-xs text-on-surface-variant">Đang tải danh sách chờ duyệt từ cơ sở dữ liệu...</span>
        </div>
      )}

      {/* Items List */}
      {!loading && (
        <div className="space-y-4">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl bg-surface-container-lowest p-5 sm:p-6 border border-surface-container-high/50 shadow-xs hover:shadow-md transition-all flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  {item.authorAvatar ? (
                    <img
                      src={item.authorAvatar}
                      alt={item.author}
                      className="w-10 h-10 rounded-full object-cover ring-1 ring-surface-container-high shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-surface-container-high flex items-center justify-center text-on-surface shrink-0">
                      <span className="material-symbols-outlined text-[20px]">person</span>
                    </div>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-bold ${
                          item.type === 'recipe'
                            ? 'bg-primary-fixed text-on-primary-fixed-variant'
                            : item.type === 'video'
                            ? 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                            : 'bg-error-container text-on-error-container'
                        }`}
                      >
                        {item.type === 'recipe'
                          ? 'Công thức mới'
                          : item.type === 'video'
                          ? 'Video tải lên'
                          : 'Báo cáo vi phạm'}
                      </span>
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold ${riskMeta[item.riskLevel || 'unknown'].badge}`}>
                        {riskMeta[item.riskLevel || 'unknown'].label} · {item.riskScore ?? 0}/100
                      </span>
                      <span className="text-xs text-outline font-mono">{item.submittedAt}</span>
                    </div>

                    <h3 className="font-bold text-base sm:text-lg text-on-surface mt-1.5">
                      {item.title}
                    </h3>
                    <p className="text-xs text-outline font-medium">
                      Tác giả: <span className="text-on-surface font-semibold">{item.author}</span> • Chuyên mục: <span className="text-primary font-medium">{item.category}</span>
                    </p>
                  </div>
                </div>

                {/* AI Scores Summary Badge */}
                <div className="flex items-center gap-2 self-start sm:self-auto p-2 rounded-xl bg-surface-container-low border border-surface-container-high/40">
                  <div className="text-[11px] font-mono leading-tight">
                    <p className="text-on-surface font-bold">
                      Điểm rủi ro: {item.riskScore ?? 0}/100
                    </p>
                    <p className="text-outline">Độ tin cậy AI: {item.aiScore}%</p>
                  </div>
                </div>
              </div>

              {/* Content Preview */}
              <p className="text-xs sm:text-sm text-on-surface-variant leading-relaxed bg-surface-container-low/40 p-3.5 rounded-xl border border-surface-container-high/30">
                {item.content || 'Nội dung chia sẻ công thức ẩm thực thực dưỡng đã được kiểm tra bởi thuật toán VeggieAI.'}
              </p>

              {item.aiSummary && (
                <div className={`rounded-xl border p-3 ${riskMeta[item.riskLevel || 'unknown'].panel}`}>
                  <p className="text-xs font-bold mb-1">Tóm tắt AI</p>
                  <p className="text-xs leading-relaxed">{item.aiSummary}</p>
                  {!!item.riskCategories?.length && <div className="flex flex-wrap gap-1.5 mt-2">{item.riskCategories.map((category) => <span key={category} className="px-2 py-0.5 rounded-full bg-white/70 text-[10px] font-semibold">{category}</span>)}</div>}
                </div>
              )}

              {/* Macros Breakdown if Available */}
              {item.calories > 0 && (
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono bg-surface-container-low/30 p-2.5 rounded-lg border border-surface-container-high/20">
                  <span className="text-on-surface font-bold">Dinh dưỡng / Khẩu phần:</span>
                  <span className="text-primary font-semibold">{item.calories} kcal</span>
                  <span className="text-outline">Protein: <b className="text-on-surface">{item.protein}</b></span>
                  <span className="text-outline">Carb: <b className="text-on-surface">{item.carbs}</b></span>
                  <span className="text-outline">Fat: <b className="text-on-surface">{item.fat}</b></span>
                </div>
              )}

              {/* AI Flag Reason if available */}
              {item.flagReason && (
                <div className="flex items-center gap-2 text-xs bg-surface-container-low p-2 rounded-lg text-on-surface-variant">
                  <span className="material-symbols-outlined text-secondary text-[16px]">info</span>
                  <span><b>Đánh giá AI:</b> {item.flagReason}</span>
                </div>
              )}

              {/* Action buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-surface-container-high/40">
                <button
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  className="text-xs font-bold text-primary hover:text-primary-container flex items-center gap-1 cursor-pointer"
                >
                  <span>Xem chi tiết nội dung đầy đủ</span>
                  <span className="material-symbols-outlined text-[16px]">open_in_new</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAction(item.id, 'revision', item.highlights?.[0]?.reason || item.aiSummary || item.flagReason || '')}
                    className="px-3.5 py-2 rounded-xl bg-surface-container-low text-on-surface font-semibold text-xs hover:bg-surface-container cursor-pointer transition-colors"
                  >
                    Yêu cầu sửa
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction(item.id, 'rejected', item.highlights?.[0]?.reason || item.aiSummary || item.flagReason || '')}
                    className="px-3.5 py-2 rounded-xl bg-error-container text-on-error-container font-semibold text-xs hover:bg-error-container/80 cursor-pointer transition-colors"
                  >
                    Từ chối
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAction(item.id, 'approved')}
                    className="px-4 py-2 rounded-xl bg-primary text-on-primary font-bold text-xs hover:bg-primary-container shadow-xs cursor-pointer transition-colors"
                  >
                    Phê duyệt ngay
                  </button>
                </div>
              </div>
            </div>
          ))}

          {filteredItems.length === 0 && (
            <div className="py-16 text-center rounded-2xl bg-surface-container-lowest border border-dashed border-surface-container-high p-8">
              <span className="material-symbols-outlined text-secondary text-[48px]">
                task_alt
              </span>
              <h3 className="font-bold text-base text-on-surface mt-2">
                Hàng đợi kiểm duyệt trống!
              </h3>
              <p className="text-xs text-outline mt-1">
                Tất cả nội dung công thức và báo cáo vi phạm trong cơ sở dữ liệu đã được xử lý an toàn.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Item Detail Modal */}
      {selectedItem && createPortal(
        <div 
          onClick={() => setSelectedItem(null)}
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[640px] bg-[#F8F9FE] rounded-[24px] shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100 flex flex-col max-h-[90vh]"
          >
            <div className="p-6 pb-4 shrink-0 bg-[#F8F9FE]">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#FCE8E6] text-[#B3261E]">
                      {selectedItem.id}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-[#E8DEF8] text-[#4A4458]">
                      {selectedItem.category}
                    </span>
                  </div>
                  <h3 className="font-bold text-[20px] sm:text-[22px] text-[#1C1B1F]">
                    {selectedItem.title}
                  </h3>
                  <p className="text-[13px] text-[#49454F] mt-1">
                    Tác giả: <span className="font-bold">{selectedItem.author}</span> • Gửi lúc: <span className="font-mono">{selectedItem.submittedAt}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="text-[#49454F] hover:bg-[#EADDFF] p-1.5 rounded-full transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[20px]">close</span>
                </button>
              </div>
            </div>

            <div className="px-6 pb-6 overflow-y-auto bg-white flex-1 rounded-t-[24px]">
              <div className="pt-6 space-y-6">
                {/* AI Evaluation Banner */}
                <div className={`flex gap-4 p-4 rounded-2xl border ${(selectedItem.riskLevel || 'unknown') === 'danger' ? 'bg-[#FFF9F9] border-[#FCE8E6]' : (selectedItem.riskLevel || 'unknown') === 'warning' ? 'bg-[#FFFBEB] border-[#FDE68A]' : 'bg-[#F0FDF8] border-[#A7F3D0]'}`}>
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 ${(selectedItem.riskLevel || 'unknown') === 'danger' ? 'bg-[#B3261E]' : (selectedItem.riskLevel || 'unknown') === 'warning' ? 'bg-[#B45309]' : 'bg-[#006948]'}`}>
                    <span className="material-symbols-outlined text-[24px]">
                      {(selectedItem.riskLevel || 'unknown') === 'danger' || (selectedItem.riskLevel || 'unknown') === 'warning' ? 'warning' : (selectedItem.riskLevel || 'unknown') === 'unknown' ? 'help' : 'verified'}
                    </span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className={`font-bold text-[15px] ${(selectedItem.riskLevel || 'unknown') === 'danger' ? 'text-[#B3261E]' : (selectedItem.riskLevel || 'unknown') === 'warning' ? 'text-[#B45309]' : 'text-[#006948]'}`}>
                        {riskMeta[selectedItem.riskLevel || 'unknown'].label} · Điểm rủi ro {selectedItem.riskScore ?? 0}/100
                      </h4>
                      <span className={`px-2 py-0.5 text-white text-[10px] font-bold rounded-full ${(selectedItem.riskLevel || 'unknown') === 'danger' ? 'bg-[#B3261E]' : (selectedItem.riskLevel || 'unknown') === 'warning' ? 'bg-[#B45309]' : 'bg-[#006948]'}`}>
                        Độ tin cậy AI: {selectedItem.aiScore}%
                      </span>
                    </div>
                    <p className="text-[13px] text-[#49454F] mt-1.5 leading-relaxed">
                      {selectedItem.aiSummary || selectedItem.flagReason || 'AI chưa có kết quả. Moderator cần tự đọc toàn bộ nội dung.'}
                    </p>
                  </div>
                </div>

                {!!selectedItem.riskCategories?.length && (
                  <div className="flex flex-wrap gap-2">{selectedItem.riskCategories.map((category) => <span key={category} className="px-2.5 py-1 rounded-full bg-[#F1F3F4] text-[#444746] text-[11px] font-semibold">{category}</span>)}</div>
                )}
                <p className="text-xs text-[#5F6368]">Gợi ý của AI: <b>{selectedItem.suggestedAction || 'review'}</b>. Đây chỉ là khuyến nghị; Moderator là người quyết định.</p>

                {/* Content Details */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-bold text-[#79747E] tracking-wider uppercase">Nội dung gửi kiểm duyệt</span>
                    <span className="text-[11px] font-mono text-[#79747E]">{selectedItem.submittedAt}</span>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#F8F9FE] text-[14px] text-[#1C1B1F] leading-relaxed border border-[#EADDFF]">
                    {renderHighlightedContent(selectedItem.content, selectedItem.highlights)}
                  </div>
                </div>

                {/* Nutritional Data if Recipe */}
                {selectedItem.calories > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-xl bg-surface-container-low text-center">
                      <span className="text-[11px] text-outline block">Calo</span>
                      <span className="text-base font-bold text-primary font-mono">{selectedItem.calories} kcal</span>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container-low text-center">
                      <span className="text-[11px] text-outline block">Chất đạm</span>
                      <span className="text-base font-bold text-on-surface font-mono">{selectedItem.protein}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container-low text-center">
                      <span className="text-[11px] text-outline block">Carbohydrate</span>
                      <span className="text-base font-bold text-on-surface font-mono">{selectedItem.carbs}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-surface-container-low text-center">
                      <span className="text-[11px] text-outline block">Chất béo</span>
                      <span className="text-base font-bold text-on-surface font-mono">{selectedItem.fat}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 bg-white border-t border-[#EADDFF] flex flex-wrap items-center justify-end shrink-0 gap-3">
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="px-4 py-2 text-[14px] text-[#49454F] font-semibold hover:bg-[#F4F4F4] rounded-xl transition-colors cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => handleAction(selectedItem.id, 'revision', selectedItem.highlights?.[0]?.reason || selectedItem.aiSummary || selectedItem.flagReason || '')}
                className="px-4 py-2 text-[14px] rounded-xl bg-surface-container-low text-on-surface font-bold hover:bg-surface-container transition-colors cursor-pointer"
              >
                Yêu cầu sửa
              </button>
              <button
                type="button"
                onClick={() => handleAction(selectedItem.id, 'rejected', selectedItem.highlights?.[0]?.reason || selectedItem.aiSummary || selectedItem.flagReason || '')}
                className="px-4 py-2 rounded-xl bg-[#B3261E] text-white font-bold text-[14px] hover:bg-[#8C1D18] transition-colors shadow-sm cursor-pointer"
              >
                Từ chối
              </button>
              <button
                type="button"
                onClick={() => handleAction(selectedItem.id, 'approved')}
                className="px-5 py-2 rounded-xl bg-primary text-on-primary font-bold text-[14px] hover:bg-primary-container transition-colors shadow-sm cursor-pointer"
              >
                Phê duyệt ngay
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
