import { FeatureUsage } from '../../components/admin/AdminInsights';
import { staffSearch } from '../../utils/staffInput';
import { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  Bot,
  Database,
  FlaskConical,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { aiApi } from '../../api';
import { useAuth } from '../../context/AuthContext';
import {
  cn,
  formatVnNumber,
} from '../../utils/adminHelpers';
import {
  AdminPageHeader,
  ConfirmDialog,
  ApiErrorBanner,
  DataTable,
  EmptyState,
  StatusPill,
  ToastBanner,
} from '../../components/admin/AdminPrimitives';

const TELEMETRY_TYPE_FILTERS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'success', label: 'Thành công' },
  { id: 'error', label: 'Lỗi' },
];

export const AiMonitoringScreen = () => {
  const { isSuperAdmin } = useAuth();
  const [models, setModels] = useState([]);
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshingLogs, setRefreshingLogs] = useState(false);
  const [updatingModelId, setUpdatingModelId] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Telemetry filters
  const [filterType, setFilterType] = useState('all');
  const [filterTag, setFilterTag] = useState('ALL');
  const [logSearch, setLogSearch] = useState('');

  // Macro Parser Sandbox
  const [recipeInput, setRecipeInput] = useState(
    ''
  );
  const [isCalculating, setIsCalculating] = useState(false);
  const [analysisOutput, setAnalysisOutput] = useState(null);
  const [analysisError, setAnalysisError] = useState('');

  const [pendingStatus, setPendingStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const refreshId = useRef(0);
  const fetchAiData = useCallback(async ({ silent = false } = {}) => {
    const id = ++refreshId.current;
    try {
      if (!silent) setLoading(true);
      setError('');
      const [modelsRes, telemetryRes, healthRes, summaryRes] = await Promise.allSettled([
        aiApi.getModels(),
        aiApi.getTelemetry(80),
        aiApi.getHealth(),
        aiApi.getSummary(),
      ]);

      if (id !== refreshId.current) return;
      const unavailable = [];
      if (modelsRes.status === 'rejected') unavailable.push('mô hình');
      if (telemetryRes.status === 'rejected') unavailable.push('lịch sử yêu cầu');
      if (healthRes.status === 'rejected') unavailable.push('trạng thái dịch vụ');
      if (summaryRes.status === 'rejected') unavailable.push('thống kê');
      setModels(Array.isArray(modelsRes.value) ? modelsRes.value : []);
      setLogs(Array.isArray(telemetryRes.value) ? telemetryRes.value : []);
      setSummary(summaryRes.value || null);
      setHealth(healthRes.value || null);
      setError(unavailable.length ? 'Chưa tải được ' + unavailable.join(', ') + '. Hãy thử tải lại.' : '');
    } catch (err) {
      setError(err.message || 'Lỗi tải dữ liệu giám sát AI.');
    } finally {
      if (!silent && id === refreshId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAiData();
  }, [fetchAiData]);

  useEffect(() => {
    if (!autoRefresh || pendingStatus) return;
    const timer = setInterval(() => {
      if (!document.hidden && !loading && !updatingModelId && !refreshingLogs) fetchAiData({ silent: true });
    }, 10000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchAiData, loading, updatingModelId, refreshingLogs, pendingStatus]);

  const handleRefreshTelemetry = async () => {
    try {
      setRefreshingLogs(true);
      const data = await aiApi.getTelemetry(80);
      setLogs(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message || 'Chưa tải được lịch sử yêu cầu.');
    } finally {
      setRefreshingLogs(false);
    }
  };

  const handleStatusChange = useCallback(
    async (modelId, newStatus) => {
      if (!isSuperAdmin) return;
      try {
        setUpdatingModelId(modelId);
        setStatusError('');
        const updated = await aiApi.updateModelStatus(modelId, newStatus);
        if (updated) {
          setModels((prev) => prev.map((m) => (m.id === modelId ? updated : m)));
          setToast(`Đã cập nhật trạng thái mô hình "${updated.name}".`);
          setPendingStatus(null);
        } else {
          setStatusError('Không tìm thấy mô hình. Hãy tải lại danh sách.');
        }
      } catch {
        setStatusError('Chưa cập nhật được trạng thái. Vui lòng thử lại.');
      } finally {
        setUpdatingModelId(null);
      }
    },
    [isSuperAdmin]
  );

  const handleRunPlayground = async (e) => {
    if (e) e.preventDefault();
    if (!recipeInput.trim()) {
      setAnalysisError('Vui lòng nhập danh sách nguyên liệu kèm định lượng.');
      return;
    }
    setIsCalculating(true);
    setAnalysisError('');
    setAnalysisOutput(null);
    try {
      const result = await aiApi.parseNutrition(recipeInput.trim());
      setAnalysisOutput(result);
      try {
        const updatedTelemetry = await aiApi.getTelemetry(80);
        setLogs(Array.isArray(updatedTelemetry) ? updatedTelemetry : []);
      } catch {
        // Ignore telemetry refresh failure after successful parse
      }
    } catch (err) {
      setAnalysisError(
        err.message || 'Chưa phân tích được dinh dưỡng.'
      );
    } finally {
      setIsCalculating(false);
    }
  };

  const uniqueTags = useMemo(
    () => [
      'ALL',
      ...Array.from(new Set(logs.map((l) => l.tag).filter(Boolean))),
    ],
    [logs]
  );

  const filteredLogs = useMemo(() => {
    const match = staffSearch(logSearch);
    return logs.filter((l) => {
      if (filterType !== 'all' && String(l.type || '').toLowerCase() !== filterType) {
        return false;
      }
      if (filterTag !== 'ALL' && l.tag !== filterTag) {
        return false;
      }
      return match(l.id, l.tag, l.featureLabel, l.userName, l.userEmail, l.modelName, l.querySummary, l.message, l.timestamp);
    });
  }, [logs, filterType, filterTag, logSearch]);

  const modelColumns = useMemo(() => {
    const cols = [
      {
        key: 'name',
        label: 'Mô hình AI',
        render: (m) => (
          <div className="space-y-0.5">
            <p className="font-semibold text-on-surface">{m.name}</p>
            {m.provider && (
              <p className="text-[11px] font-mono text-on-surface-variant">
                {m.provider}
              </p>
            )}
          </div>
        ),
      },
      {
        key: 'type',
        label: 'Loại / Phiên bản',
        render: (m) => (
          <span className="font-mono text-xs text-on-surface-variant">
            {m.type} • v{m.version}
          </span>
        ),
      },
      {
        key: 'accuracy',
        label: 'Lượt gọi thành công',
        align: 'right',
        render: (m) => (
          <span className="font-semibold tabular-nums">
            {m.totalCalls > 0 && m.accuracy != null ? `${m.accuracy}%` : '—'}
          </span>
        ),
      },
      {
        key: 'avgLatencyMs',
        label: 'Độ trễ TB',
        align: 'right',
        render: (m) => (
          <span className="font-mono text-on-surface tabular-nums">
            {m.totalCalls > 0 && m.avgLatencyMs != null ? `${formatVnNumber(m.avgLatencyMs)} ms` : '—'}
          </span>
        ),
      },
      {
        key: 'totalCalls',
        label: 'Lượt gọi',
        align: 'right',
        render: (m) => (
          <span className="font-mono text-on-surface tabular-nums">
            {formatVnNumber(m.totalCalls ?? 0)}
          </span>
        ),
      },
      {
        key: 'status',
        label: 'Trạng thái',
        render: (m) => <StatusPill status={m.status} size="xs" />,
      },
    ];

    if (isSuperAdmin) {
      cols.push({
        key: 'actions',
        label: 'Điều khiển',
        align: 'right',
        render: (m) => (
          <select
            value={m.status}
            disabled={updatingModelId === m.id}
            aria-label={`Trạng thái mô hình ${m.name}`}
            onChange={e => {
              setStatusError('');
              setPendingStatus({ id: m.id, name: m.name, status: e.target.value, label: e.target.selectedOptions[0].text });
            }}
            className="h-8 px-2.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-xs font-semibold text-on-surface cursor-pointer focus:outline-none focus:border-primary disabled:opacity-50"
          >
            <option value="active">Hoạt động</option>
            <option value="inactive">Tắt</option>
            <option value="retraining">Huấn luyện lại</option>
          </select>
        ),
      });
    }

    return cols;
  }, [isSuperAdmin, updatingModelId]);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Giám sát AI"
        actions={
          <>
          <button type="button" className="va-button" aria-pressed={autoRefresh}
            onClick={() => setAutoRefresh((active) => !active)}>
            Tự cập nhật mỗi 10 giây
          </button>
          <button
            type="button"
            onClick={fetchAiData}
            disabled={loading}
            className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={cn('w-3.5 h-3.5', loading && 'animate-spin')}
              aria-hidden="true"
            />
            <span>Làm mới</span>
          </button>
          </>
        }
      />

      <ToastBanner message={toast} onClose={() => setToast('')} />
      <ConfirmDialog
        isOpen={Boolean(pendingStatus)}
        title="Đổi trạng thái mô hình"
        description={`Đặt ${pendingStatus?.name} thành “${pendingStatus?.label}”? Thao tác này chỉ cập nhật trạng thái quản lý của mô hình.`}
        confirmLabel="Lưu trạng thái"
        loading={updatingModelId != null}
        onClose={() => updatingModelId == null && setPendingStatus(null)}
        onConfirm={() => handleStatusChange(pendingStatus.id, pendingStatus.status)}
        error={statusError}
      />
      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchAiData} />

      <section className="va-surface space-y-3 p-4 sm:p-5" aria-labelledby="ai-service-status">
        <h2 id="ai-service-status" className="flex items-center gap-2 text-base font-semibold">
          <Activity className="size-4 text-primary" aria-hidden="true" /> Trạng thái dịch vụ
        </h2>
        {health ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-container-low p-3 text-sm">
              <Database className="size-4 text-outline" aria-hidden="true" />
              <span className="flex-1">Cơ sở dữ liệu</span>
              <StatusPill status={health.databaseReachable ? 'active' : 'error'} label={health.databaseReachable ? 'Đã kết nối' : 'Mất kết nối'} />
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-container-low p-3 text-sm">
              <Bot className="size-4 text-outline" aria-hidden="true" />
              <span className="flex-1">Gemini</span>
              <StatusPill status={health.aiConfigured ? 'active' : 'pending'} label={health.aiConfigured ? 'Đã cấu hình' : 'Chưa cấu hình'} />
            </div>
          </div>
        ) : (
          <p role="status" className="text-sm text-on-surface-variant">
            {loading ? 'Đang kiểm tra dịch vụ…' : 'Không lấy được trạng thái dịch vụ.'}
          </p>
        )}
      </section>

      {summary?.modules?.length > 0 && (
        <FeatureUsage summary={summary} />
      )}

      {/* Registered AI Models Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-editorial text-lg font-semibold text-on-surface">
            Mô hình
          </h2>
          {!isSuperAdmin && (
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-surface-container-low border border-outline-variant text-on-surface-variant font-medium">
              Chỉ xem
            </span>
          )}
        </div>

        <DataTable
          columns={modelColumns}
          rows={models}
          keyField="id"
          loading={loading}
          emptyTitle="Chưa có mô hình AI nào"
          emptyDescription=""
        />
      </section>

      {/* Telemetry Terminal + Nutrition Macro Parser Sandbox */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Filterable Telemetry Terminal */}
        <section className="xl:col-span-7 min-w-0 va-surface p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-outline-variant">
            <h2 className="text-base font-semibold">Nhật ký AI</h2>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-on-surface-variant tabular-nums">
                {filteredLogs.length}/{logs.length} dòng
              </span>
              <button
                type="button"
                onClick={handleRefreshTelemetry}
                disabled={refreshingLogs}
                aria-label="Làm mới nhật ký"
                className="h-7 px-2.5 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={cn('w-3 h-3', refreshingLogs && 'animate-spin')}
                  aria-hidden="true"
                />
                <span>Làm mới</span>
              </button>
            </div>
          </div>

          {/* Filter controls: type + search + tags */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div
              className="inline-flex p-1 rounded-xl bg-surface-container-low border border-outline-variant shrink-0"
              role="group"
              aria-label="Lọc trạng thái log"
            >
              {TELEMETRY_TYPE_FILTERS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={filterType === t.id} onClick={() => setFilterType(t.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer',
                    filterType === t.id
                      ? 'bg-primary text-[#203b2c] font-bold'
                      : 'text-on-surface/70 hover:text-on-surface'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="relative flex-1">
              <Search
                className="w-3.5 h-3.5 text-on-surface/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label="Tìm trong nhật ký AI" value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                aria-label="Tìm trong lịch sử yêu cầu"
                placeholder="Tìm theo tác vụ, nội dung hoặc thời gian"
                className="w-full h-8 pl-8 pr-7 rounded-xl bg-surface-container-low border border-outline-variant text-xs text-on-surface placeholder:text-on-surface/40 focus:outline-none focus:border-[#b9d899]"
              />
              {logSearch && (
                <button
                  type="button"
                  onClick={() => setLogSearch('')}
                  aria-label="Xóa tìm kiếm nhật ký"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {uniqueTags.length > 1 && (
            <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
              {uniqueTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={filterTag === tag} onClick={() => setFilterTag(tag)}
                  className={cn(
                    'px-2 py-0.5 rounded-md border transition-colors cursor-pointer',
                    filterTag === tag
                      ? 'bg-[#b9d899] text-[#111a15] border-[#b9d899] font-bold'
                      : 'bg-surface-container-low text-on-surface/70 border-outline-variant hover:bg-surface-container-low'
                  )}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5 font-mono text-xs max-h-[380px] overflow-y-auto pr-1">
            {filteredLogs.length === 0 ? (
              <div className="py-12 text-center text-on-surface-variant text-xs">
                Không có yêu cầu nào phù hợp bộ lọc.
              </div>
            ) : (
              filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-2.5 rounded-xl bg-surface-container-low border border-outline-variant flex items-baseline justify-between gap-2.5"
                >
                  <div className="flex flex-wrap items-baseline gap-2 min-w-0">
                    <span className="text-on-surface/45 text-[11px] shrink-0 tabular-nums">
                      [{log.timestamp}]
                    </span>
                    <span
                      className={cn(
                        'text-[11px] font-bold shrink-0',
                        log.type === 'error' ? 'text-[#efab88]' : 'text-primary'
                      )}
                    >
                      {log.tag}:
                    </span>
                    <span className="text-on-surface text-xs [overflow-wrap:anywhere] min-w-0">
                      {log.type === 'error' ? 'Yêu cầu không thành công' : log.querySummary || log.featureLabel || 'Đã xử lý'}
                    </span>
                  </div>
                  <span className="text-[10px] text-on-surface-variant shrink-0 tabular-nums">
                    {log.latencyMs}ms
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Nutrition Macro Parser Sandbox */}
        <section className="xl:col-span-5 min-w-0 va-surface p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex items-start gap-2.5 pb-3 border-b border-outline-variant">
            <div className="w-9 h-9 rounded-xl bg-surface-container-low border border-outline-variant flex items-center justify-center text-primary shrink-0">
              <FlaskConical className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-editorial text-base font-semibold text-on-surface">
                Kiểm thử tính dinh dưỡng
              </h2>
              <p className="text-xs text-on-surface-variant">
                Đối chiếu nguyên liệu và định lượng trước khi duyệt công thức.
              </p>
            </div>
          </div>

          <form onSubmit={handleRunPlayground} className="space-y-3">
            <div className="space-y-1.5">
              <label
                htmlFor="ai-macro-input"
                className="block text-xs font-semibold text-on-surface"
              >
                Văn bản nguyên liệu kèm định lượng
              </label>
              <textarea
                id="ai-macro-input"
                rows={3}
                value={recipeInput}
                onChange={(e) => setRecipeInput(e.target.value)}
                placeholder="VD: 200g đậu hũ non, 100g nấm bào ngư, 50g hạt điều"
                className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs text-on-surface font-mono focus:outline-none focus:border-primary"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setRecipeInput('150g đậu phụ, 120g bông cải xanh, 80g gạo lứt');
                  setAnalysisError('');
                }}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Điền mẫu thử
              </button>
              <button
                type="submit"
                disabled={isCalculating}
                className="h-9 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isCalculating && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>{isCalculating ? 'Đang phân tích...' : 'Phân tích Macro'}</span>
              </button>
            </div>
          </form>

          {analysisError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-error-container border border-error/25 text-on-error-container text-xs font-medium"
            >
              {analysisError}
            </div>
          )}

          {analysisOutput ? (
            <div className="p-4 rounded-2xl bg-surface-container-low/60 border border-outline-variant space-y-3 text-xs">
              {!analysisOutput.analyzed ? (
                <EmptyState
                  title="Không khớp được nguyên liệu"
                  description="Không tìm thấy nguyên liệu tương ứng trong CSDL hoặc dịch vụ LLM chưa phản hồi."
                />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-outline-variant">
                    <StatusPill
                      status="active"
                      label={
                        analysisOutput.source === 'gemini'
                          ? 'Nguồn: Gemini AI + DB'
                          : 'Nguồn: PostgreSQL Ingredients'
                      }
                      size="xs"
                    />
                    <span className="font-mono text-base font-bold text-primary tabular-nums">
                      {formatVnNumber(analysisOutput.calories)} kcal
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                    <div className="p-2 rounded-xl bg-surface border border-outline-variant">
                      <span className="text-[10px] text-on-surface-variant font-sans block">
                        Đạm
                      </span>
                      <strong className="text-xs text-on-surface">
                        {analysisOutput.protein}
                      </strong>
                    </div>
                    <div className="p-2 rounded-xl bg-surface border border-outline-variant">
                      <span className="text-[10px] text-on-surface-variant font-sans block">
                        Carbs
                      </span>
                      <strong className="text-xs text-on-surface">
                        {analysisOutput.carbs}
                      </strong>
                    </div>
                    <div className="p-2 rounded-xl bg-surface border border-outline-variant">
                      <span className="text-[10px] text-on-surface-variant font-sans block">
                        Chất béo
                      </span>
                      <strong className="text-xs text-on-surface">
                        {analysisOutput.fat}
                      </strong>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <span className="text-on-surface-variant">Vitamin B12:</span>
                      <strong className="font-mono text-on-surface text-right">
                        {analysisOutput.b12Percent}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-on-surface-variant">Sắt (Iron):</span>
                      <strong className="font-mono text-on-surface text-right">
                        {analysisOutput.ironPercent}
                      </strong>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-on-surface-variant">Đánh giá hấp thu:</span>
                      <span className="font-medium text-on-surface text-right">
                        {analysisOutput.absorptionRating}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-on-surface-variant">Độ thuần chay:</span>
                      <strong className="text-primary text-right">
                        {analysisOutput.veganPurity}
                      </strong>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-surface border border-outline-variant text-[11px] text-on-surface-variant">
                    <strong className="text-on-surface">Cảnh báo dị ứng:</strong>{' '}
                    {analysisOutput.allergenAlert}
                  </div>

                  {Array.isArray(analysisOutput.matchedIngredients) &&
                    analysisOutput.matchedIngredients.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-semibold text-on-surface-variant block">
                          Nguyên liệu đã khớp ({analysisOutput.matchedIngredients.length}):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {analysisOutput.matchedIngredients.map((ing, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-medium"
                            >
                              {ing}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                </>
              )}
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-surface-container-low/40 border border-dashed border-outline-variant text-xs text-on-surface-variant text-center">
              Nhập danh sách nguyên liệu rồi nhấn <b>Phân tích Macro</b> để kiểm tra bộ phân giải dinh dưỡng.
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
