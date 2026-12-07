import React, { useState, useEffect, useCallback } from 'react';
import { aiApi } from '../../api';
import { useAuth } from '../../context/AuthContext';

export const AiMonitoringScreen = () => {
  const { isSuperAdmin } = useAuth();
  const [models, setModels] = useState([]);
  const [summary, setSummary] = useState(null);
  const [logs, setLogs] = useState([]);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterTag, setFilterTag] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [recipeInput, setRecipeInput] = useState(
    '200g đậu hũ non, 100g nấm bào ngư, 50g hạt điều'
  );
  const [isCalculating, setIsCalculating] = useState(false);
  const [analysisOutput, setAnalysisOutput] = useState(null);
  const [analysisError, setAnalysisError] = useState('');

  const fetchAiData = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setLoading(true);
      setError('');
      const [modelsRes, telemetryRes, summaryRes, healthRes] = await Promise.allSettled([
        aiApi.getModels(),
        aiApi.getTelemetry(80),
        aiApi.getSummary(),
        aiApi.getHealth(),
      ]);

      if (modelsRes.status === 'fulfilled') setModels(modelsRes.value || []);
      if (telemetryRes.status === 'fulfilled') setLogs(telemetryRes.value || []);
      if (summaryRes.status === 'fulfilled') setSummary(summaryRes.value || null);
      if (healthRes.status === 'fulfilled') setHealth(healthRes.value || null);
      if (
        modelsRes.status === 'rejected' &&
        telemetryRes.status === 'rejected' &&
        summaryRes.status === 'rejected'
      ) {
        setError(modelsRes.reason?.message || 'Không thể tải dữ liệu giám sát AI từ Backend.');
      }
    } catch (err) {
      setError(err.message || 'Lỗi tải dữ liệu giám sát AI.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAiData();
  }, [fetchAiData]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => {
      fetchAiData({ silent: true });
    }, 10000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchAiData]);

  const handleStatusChange = async (modelId, newStatus) => {
    if (!isSuperAdmin) return;
    try {
      setError('');
      const updated = await aiApi.updateModelStatus(modelId, newStatus);
      if (updated) {
        setModels((prev) => prev.map((m) => (m.id === modelId ? updated : m)));
      }
    } catch (err) {
      setError(err.message || 'Cập nhật trạng thái mô hình AI thất bại.');
    }
  };

  const handleRunPlayground = async () => {
    if (!recipeInput.trim()) {
      setAnalysisError('Vui lòng nhập danh sách nguyên liệu cần phân tích.');
      return;
    }
    setIsCalculating(true);
    setAnalysisError('');
    setAnalysisOutput(null);
    try {
      const result = await aiApi.parseNutrition(recipeInput.trim());
      setAnalysisOutput(result);
      await fetchAiData({ silent: true });
    } catch (err) {
      setAnalysisError(err.message || 'Không thể phân tích dinh dưỡng từ Backend.');
    } finally {
      setIsCalculating(false);
    }
  };

  const totalCalls = summary?.totalCalls ?? models.reduce((sum, m) => sum + (m.totalCalls || 0), 0);
  const avgLatency =
    summary?.avgLatencyMs ??
    (models.length > 0
      ? Math.round(models.reduce((sum, m) => sum + (m.avgLatencyMs || 0), 0) / models.length)
      : 0);
  const successRate =
    summary && summary.totalCalls > 0
      ? ((summary.successCalls / summary.totalCalls) * 100).toFixed(1)
      : models.length > 0
        ? (models.reduce((sum, m) => sum + Number(m.accuracy || 0), 0) / models.length).toFixed(1)
        : '0.0';
  const totalTokens = summary?.totalTokens ?? 0;

  const uniqueTags = ['ALL', ...Array.from(new Set(logs.map((l) => l.tag).filter(Boolean)))];
  const q = searchQuery.trim().toLowerCase();
  const filteredLogs = logs.filter((l) => {
    if (filterTag !== 'ALL' && l.tag !== filterTag) return false;
    if (statusFilter !== 'ALL' && l.type !== statusFilter) return false;
    if (q) {
      const hay = `${l.featureLabel || ''} ${l.userName || ''} ${l.userEmail || ''} ${l.modelName || ''} ${l.querySummary || ''} ${l.message || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const modules = Array.isArray(summary?.modules) ? summary.modules : [];

  return (
    <div className="flex flex-col w-full gap-space-lg">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-secondary text-xs font-bold uppercase tracking-wider">
            <span className="w-2 h-2 rounded-full bg-secondary animate-pulse"></span>
            <span>
              {isSuperAdmin ? 'Giám sát Hệ thống AI (SuperAdmin)' : 'Theo dõi Vận hành AI (Mod)'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight mt-1">
            {isSuperAdmin ? 'Giám sát AI Toàn Dự Án' : 'Theo dõi Vận hành & Phân tích AI'}
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant font-medium">
            Theo dõi đồng bộ toàn bộ truy vấn AI trên VeggieAI: Chatbot, Lập thực đơn, Vision Scan, Video YouTube, Trích xuất công thức & Phân tích dinh dưỡng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              autoRefresh
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-container-lowest text-on-surface-variant border-surface-container-high'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">
              {autoRefresh ? 'sync' : 'sync_disabled'}
            </span>
            <span>{autoRefresh ? 'Tự cập nhật (10s)' : 'Tự cập nhật: Tắt'}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchAiData()}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-bold cursor-pointer"
          >
            <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>
              refresh
            </span>
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-error-container/40 border border-error/30 text-error text-xs font-semibold">
          {error}
        </div>
      )}

      {/* Provider & Runtime Infrastructure Strip */}
      <div className="p-4 rounded-2xl bg-surface-container-lowest border border-surface-container-high/50 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-container text-on-primary-container font-bold">
            <span className="material-symbols-outlined text-[15px]">neurology</span>
            <span>Provider: {summary?.provider || 'Google Gemini'}</span>
          </span>
          <span className="font-mono font-semibold text-on-surface">
            Model: {summary?.primaryModel || 'gemini-2.0-flash'}
          </span>
          <span
            className={`px-2.5 py-1 rounded-full font-bold ${
              (summary?.providerConfigured ?? health?.aiConfigured)
                ? 'bg-secondary-container text-on-secondary-container'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {(summary?.providerConfigured ?? health?.aiConfigured)
              ? 'API Key AI đã cấu hình'
              : 'Chưa cấu hình API Key (đang chạy Rule/DB fallback)'}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px] text-outline">
          <span>DB: {health?.database || 'postgresql'}</span>
          <span>•</span>
          <span>Status: {health?.status || 'healthy'}</span>
        </div>
      </div>

      {!isSuperAdmin && (
        <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-300/70 text-sky-900 text-xs flex items-center gap-2.5">
          <span className="material-symbols-outlined text-[20px] text-sky-600 shrink-0">
            visibility
          </span>
          <div>
            <span className="font-bold">Chế độ Theo dõi Vận hành AI (Mod - Chỉ xem cấu hình mô hình):</span>{' '}
            <span>
              Bạn được phép theo dõi thông số thực thi AI và kiểm tra công cụ phân tích dinh dưỡng phục vụ duyệt bài. Quyền bật/tắt hoặc cấu hình trạng thái mô hình AI chỉ dành riêng cho <b>SuperAdmin</b>.
            </span>
          </div>
        </div>
      )}

      {/* Real DB Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        <div className="p-5 rounded-2xl bg-surface-container-lowest border border-surface-container-high/40 shadow-xs">
          <span className="text-xs text-outline font-semibold uppercase">Tổng lượt thực thi AI</span>
          <p className="text-2xl font-bold font-mono text-secondary mt-2">
            {totalCalls.toLocaleString('vi-VN')}
          </p>
          <span className="text-[11px] text-outline block mt-1">
            {summary ? `${summary.successCalls} thành công • ${summary.failedCalls} lỗi` : `${models.length} mô hình`}
          </span>
        </div>

        <div className="p-5 rounded-2xl bg-surface-container-lowest border border-surface-container-high/40 shadow-xs">
          <span className="text-xs text-outline font-semibold uppercase">Tỉ lệ thành công</span>
          <p className="text-2xl font-bold font-mono text-primary mt-2">{successRate}%</p>
          <span className="text-[11px] text-outline block mt-1">Trên toàn bộ module AI</span>
        </div>

        <div className="p-5 rounded-2xl bg-surface-container-lowest border border-surface-container-high/40 shadow-xs">
          <span className="text-xs text-outline font-semibold uppercase">Độ trễ trung bình</span>
          <p className="text-2xl font-bold font-mono text-tertiary mt-2">{avgLatency} ms</p>
          <span className="text-[11px] text-outline block mt-1">Đo trực tiếp trên từng request</span>
        </div>

        <div className="p-5 rounded-2xl bg-surface-container-lowest border border-surface-container-high/40 shadow-xs">
          <span className="text-xs text-outline font-semibold uppercase">Tổng Token đã dùng</span>
          <p className="text-2xl font-bold font-mono text-on-surface mt-2">
            {totalTokens.toLocaleString('vi-VN')}
          </p>
          <span className="text-[11px] text-outline block mt-1">
            {models.filter((m) => m.status === 'active').length}/{models.length} model đang bật
          </span>
        </div>
      </div>

      {/* Project-wide AI Module Breakdown */}
      {modules.length > 0 && (
        <div className="rounded-2xl bg-surface-container-lowest border border-surface-container-high/40 shadow-xs p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-on-surface">
              Lưu lượng theo Module AI Toàn Dự Án
            </h2>
            {filterTag !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilterTag('ALL')}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                Hiện tất cả module
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {modules.map((mod) => {
              const tag = (mod.feature || '').toUpperCase();
              const selected = filterTag === tag;
              return (
                <button
                  key={mod.feature}
                  type="button"
                  onClick={() => setFilterTag(selected ? 'ALL' : tag)}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-primary bg-primary-container/30 shadow-xs'
                      : 'border-surface-container-high/60 bg-surface-container-low/40 hover:bg-surface-container-low'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-on-surface truncate">{mod.label}</span>
                    <span className="px-2 py-0.5 rounded-full bg-surface-container font-mono text-[11px] font-bold text-primary shrink-0">
                      {mod.totalCalls}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-outline">
                    <span>TB: {mod.avgLatencyMs}ms</span>
                    <span>{mod.totalTokens > 0 ? `${mod.totalTokens.toLocaleString('vi-VN')} tok` : 'DB / Rule'}</span>
                  </div>
                  {mod.failedCalls > 0 && (
                    <span className="mt-1 inline-block text-[10px] font-bold text-error">
                      {mod.failedCalls} lỗi
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Registered AI Models Table */}
      <div className="rounded-2xl bg-surface-container-lowest border border-surface-container-high/40 shadow-xs p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-on-surface">Danh sách Mô hình AI</h2>
          {!isSuperAdmin && (
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-surface-container text-outline font-semibold">
              Chế độ theo dõi vận hành (Chỉ SuperAdmin thay đổi trạng thái mô hình)
            </span>
          )}
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-outline">Đang tải danh sách mô hình...</div>
        ) : models.length === 0 ? (
          <div className="py-8 text-center text-xs text-outline">
            Chưa có mô hình AI nào trong cơ sở dữ liệu.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-surface-container-low/60 text-outline uppercase font-semibold">
                  <th className="py-2.5 px-3">Tên mô hình</th>
                  <th className="py-2.5 px-3">Loại / Phiên bản</th>
                  <th className="py-2.5 px-3">Nhà cung cấp</th>
                  <th className="py-2.5 px-3">Tỉ lệ thành công</th>
                  <th className="py-2.5 px-3">Độ trễ TB</th>
                  <th className="py-2.5 px-3">Lượt gọi</th>
                  <th className="py-2.5 px-3">Trạng thái</th>
                  {isSuperAdmin && <th className="py-2.5 px-3 text-right">Điều khiển</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-container-high/30">
                {models.map((m) => (
                  <tr key={m.id} className="hover:bg-surface-container-low/40">
                    <td className="py-3 px-3 font-bold text-on-surface">{m.name}</td>
                    <td className="py-3 px-3 font-mono text-outline">
                      {m.type} • {m.version}
                    </td>
                    <td className="py-3 px-3 font-medium text-on-surface-variant">{m.provider || 'VeggieAI'}</td>
                    <td className="py-3 px-3 font-mono font-bold text-primary">{m.accuracy}%</td>
                    <td className="py-3 px-3 font-mono">{m.avgLatencyMs} ms</td>
                    <td className="py-3 px-3 font-mono">{(m.totalCalls || 0).toLocaleString('vi-VN')}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono ${
                          m.status === 'active'
                            ? 'bg-secondary-container text-on-secondary-container'
                            : m.status === 'retraining'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-surface-container-high text-outline'
                        }`}
                      >
                        {m.status}
                      </span>
                    </td>
                    {isSuperAdmin && (
                      <td className="py-3 px-3 text-right">
                        <select
                          value={m.status}
                          onChange={(e) => handleStatusChange(m.id, e.target.value)}
                          className="h-8 px-2.5 rounded-lg bg-surface-container-low border border-surface-container-high/60 text-xs font-semibold cursor-pointer"
                        >
                          <option value="active">active</option>
                          <option value="inactive">inactive</option>
                          <option value="retraining">retraining</option>
                        </select>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Telemetry Logs + Real Backend Nutrition Sandbox */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-space-lg">
        <div className="xl:col-span-8 rounded-2xl bg-surface-container-lowest p-5 sm:p-6 border border-surface-container-high/50 shadow-xs flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-container-high/50 pb-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-primary text-[22px]">terminal</span>
              <div>
                <h2 className="font-bold text-base text-on-surface">
                  Nhật ký Truy vấn AI Toàn Hệ Thống
                </h2>
                <p className="text-xs text-outline">
                  Ghi nhận thời gian thực mọi truy vấn AI (người dùng, module, nội dung tóm tắt, token và độ trễ)
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-full bg-surface-container text-on-surface">
              {filteredLogs.length} bản ghi
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo người dùng, nội dung truy vấn hoặc model..."
              className="flex-1 min-w-[200px] h-9 px-3 rounded-xl bg-surface-container-low border border-surface-container-high/60 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-xl bg-surface-container-low border border-surface-container-high/60 text-xs font-semibold text-on-surface cursor-pointer"
            >
              <option value="ALL">Mọi trạng thái</option>
              <option value="success">Thành công</option>
              <option value="error">Lỗi</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
            {uniqueTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setFilterTag(tag)}
                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                  filterTag === tag
                    ? 'bg-primary text-on-primary font-bold'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto max-h-[430px] overflow-y-auto border border-surface-container-high/40 rounded-xl">
            {filteredLogs.length === 0 ? (
              <div className="py-12 text-center text-outline text-xs">
                Chưa có bản ghi truy vấn AI nào khớp bộ lọc hiện tại.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-surface-container-low text-outline uppercase font-semibold z-10">
                  <tr>
                    <th className="py-2.5 px-3">Thời gian</th>
                    <th className="py-2.5 px-3">Module</th>
                    <th className="py-2.5 px-3">Người dùng</th>
                    <th className="py-2.5 px-3">Nội dung truy vấn / Kết quả</th>
                    <th className="py-2.5 px-3 text-right">Tokens</th>
                    <th className="py-2.5 px-3 text-right">Độ trễ</th>
                    <th className="py-2.5 px-3 text-center">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container-high/30">
                  {filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-surface-container-low/40 align-top">
                      <td className="py-2.5 px-3 font-mono text-[11px] text-outline whitespace-nowrap">
                        {log.timestamp}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded bg-primary-container/60 text-on-primary-container font-semibold text-[11px]">
                          {log.featureLabel || log.tag}
                        </span>
                        <span className="block text-[10px] font-mono text-outline mt-0.5">
                          {log.modelName}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-semibold text-on-surface block">{log.userName || 'Hệ thống'}</span>
                        {log.userEmail && (
                          <span className="text-[10px] text-outline block">{log.userEmail}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-[320px]">
                        <p className="text-xs text-on-surface line-clamp-2 break-words">
                          {log.querySummary || log.message}
                        </p>
                        {log.type === 'error' && log.message && log.message !== log.querySummary && (
                          <p className="text-[11px] text-error mt-0.5 line-clamp-2">{log.message}</p>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11px] whitespace-nowrap">
                        {log.tokensUsed > 0 ? log.tokensUsed.toLocaleString('vi-VN') : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11px] whitespace-nowrap">
                        {log.latencyMs > 0 ? `${log.latencyMs}ms` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            log.type === 'error'
                              ? 'bg-error-container text-on-error-container'
                              : 'bg-secondary-container text-on-secondary-container'
                          }`}
                        >
                          {log.type === 'error' ? 'Lỗi' : 'OK'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 rounded-2xl bg-surface-container-lowest p-5 sm:p-6 border border-surface-container-high/50 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 border-b border-surface-container-high/50 pb-3">
              <span className="material-symbols-outlined text-primary text-[22px]">science</span>
              <div>
                <h3 className="font-bold text-base text-on-surface">
                  Kiểm thử Phân tích Dinh dưỡng AI
                </h3>
                <p className="text-xs text-outline">
                  Gọi POST /api/ai/recipe/parse-macros và ghi trực tiếp vào Nhật ký AI
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface mb-1">
                  Nhập danh sách nguyên liệu kèm định lượng:
                </label>
                <textarea
                  rows={3}
                  value={recipeInput}
                  onChange={(e) => setRecipeInput(e.target.value)}
                  className="w-full p-3 rounded-xl bg-surface-container-low border border-surface-container-high/60 text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary font-mono"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isCalculating}
                  onClick={handleRunPlayground}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary font-bold text-xs hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                >
                  {isCalculating && (
                    <span className="material-symbols-outlined text-[16px] animate-spin">
                      progress_activity
                    </span>
                  )}
                  <span>{isCalculating ? 'Đang phân tích...' : 'Chạy phân tích & ghi log'}</span>
                </button>
              </div>

              {analysisError && (
                <div className="p-3 rounded-xl bg-error-container/40 border border-error/20 text-error text-xs font-medium">
                  {analysisError}
                </div>
              )}

              {analysisOutput && (
                <div className="p-4 rounded-xl bg-surface-container-low border border-surface-container-high/50 space-y-2 text-xs">
                  {!analysisOutput.analyzed ? (
                    <div className="text-amber-700 font-medium space-y-1">
                      <p className="font-bold">Không thể phân tích tự động nguyên liệu này</p>
                      <p className="text-[11px]">
                        Không tìm thấy nguyên liệu tương ứng trong CSDL và khóa Gemini chưa được bật trên Backend.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between pb-1 border-b border-surface-container-high/40">
                        <span className="font-bold text-primary uppercase">
                          Nguồn: {analysisOutput.source === 'gemini' ? 'Gemini AI' : 'PostgreSQL Ingredients'}
                        </span>
                        <span className="font-mono text-xs font-bold text-on-surface">
                          {analysisOutput.calories} kcal
                        </span>
                      </div>
                      <div className="space-y-1.5 pt-1 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-outline">Đạm thực vật:</span>
                          <span className="font-semibold text-on-surface">{analysisOutput.protein}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-outline">Carbs / Chất béo:</span>
                          <span className="font-semibold text-on-surface">
                            {analysisOutput.carbs} / {analysisOutput.fat}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-outline">Vitamin B12 / Sắt:</span>
                          <span className="font-semibold text-secondary">
                            {analysisOutput.b12Percent} • {analysisOutput.ironPercent}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-outline">Độ thuần chay:</span>
                          <span className="font-bold text-primary">{analysisOutput.veganPurity}</span>
                        </div>
                        <div className="p-2 rounded bg-surface-container text-outline font-medium mt-1">
                          Dị ứng: {analysisOutput.allergenAlert}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
