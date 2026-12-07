import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Download,
  Flame,
  Info,
  Leaf,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { analyticsApi } from '../api';
import { useAuth } from '../context/AuthContext';
import { exportToCsv } from '../utils/exportUtils';
import { cn, formatVnNumber } from '../utils/adminHelpers';
import {
  AdminPageHeader,
  ApiErrorBanner,
  EmptyState,
  LoadingSkeleton,
  MetricCard,
  StatusPill,
  SuperAdminReadOnlyBanner,
} from '../components/admin/AdminPrimitives';
import { DistributionBars, WeeklyTrendChart } from '../components/admin/AdminCharts';

const SEVERITY_TABS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'high', label: 'Ưu tiên cao' },
  { id: 'medium', label: 'Trung bình' },
  { id: 'low', label: 'Thấp' },
  { id: 'unknown', label: 'Chưa đủ chuẩn' },
];

export const NutritionAnalyticsScreen = ({ readOnly = false }) => {
  const { isSuperAdmin } = useAuth();
  const isReadOnly = readOnly || isSuperAdmin;

  const [periodDays, setPeriodDays] = useState(30);
  const [averagingMode, setAveragingMode] = useState('per_logged_day');
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedNutrientTab, setSelectedNutrientTab] = useState('all');
  const [trendMode, setTrendMode] = useState('calories');

  const fetchAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await analyticsApi.getOverview({ periodDays, averagingMode });
      setOverview(data);
    } catch (err) {
      setError(
        err.message ||
          'Không thể tải báo cáo phân tích dinh dưỡng từ cơ sở dữ liệu.'
      );
    } finally {
      setLoading(false);
    }
  }, [periodDays, averagingMode]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const filteredDeficits = useMemo(() => {
    if (!overview?.micronutrientDeficits) return [];
    return overview.micronutrientDeficits.filter((item) => {
      if (selectedNutrientTab === 'all') return true;
      return item.severity === selectedNutrientTab;
    });
  }, [overview, selectedNutrientTab]);

  // Macro energy split
  const carbCal = Number(overview?.avgDailyCarb ?? 0) * 4;
  const protCal = Number(overview?.avgDailyProtein ?? 0) * 4;
  const fatCal = Number(overview?.avgDailyFat ?? 0) * 9;
  const totalMacroCal = carbCal + protCal + fatCal;
  const carbPct = totalMacroCal > 0 ? Math.round((carbCal / totalMacroCal) * 100) : 0;
  const protPct = totalMacroCal > 0 ? Math.round((protCal / totalMacroCal) * 100) : 0;
  const fatPct = totalMacroCal > 0 ? Math.max(0, 100 - carbPct - protPct) : 0;

  // Normalize weekly trend rows preserving explicit `null` when missing data
  const weeklyChartRows = useMemo(() => {
    const raw = overview?.weeklyIntakeTrends;
    if (!Array.isArray(raw)) return [];
    return raw.map((d) => {
      const hasData = Boolean(d.hasData) && d.calories !== null && d.calories !== undefined;
      return {
        ...d,
        day: d.dayLabel || d.date,
        calories: hasData ? Number(d.calories) : null,
        protein:
          hasData && d.proteinGrams !== null && d.proteinGrams !== undefined
            ? Number(d.proteinGrams)
            : null,
        fiber:
          hasData && d.fiberGrams !== null && d.fiberGrams !== undefined
            ? Number(d.fiberGrams)
            : null,
        carbs:
          hasData && d.carbGrams !== null && d.carbGrams !== undefined
            ? Number(d.carbGrams)
            : null,
        fat:
          hasData && d.fatGrams !== null && d.fatGrams !== undefined
            ? Number(d.fatGrams)
            : null,
      };
    });
  }, [overview]);

  const weeklySeries = useMemo(() => {
    if (trendMode === 'macros') {
      const list = [
        { key: 'protein', label: 'Đạm thực vật (g)', color: 'var(--va-green, #2b543c)' },
        { key: 'fiber', label: 'Chất xơ (g)', color: '#6b9461' },
      ];
      if (weeklyChartRows.some((r) => r.carbs !== null)) {
        list.push({ key: 'carbs', label: 'Carbs (g)', color: 'var(--va-accent, #984a31)' });
      }
      if (weeklyChartRows.some((r) => r.fat !== null)) {
        list.push({ key: 'fat', label: 'Chất béo (g)', color: '#a3823d' });
      }
      return list;
    }
    return [
      { key: 'calories', label: 'Năng lượng TB (kcal)', color: 'var(--va-green, #2b543c)' },
    ];
  }, [trendMode, weeklyChartRows]);

  const handleExportCsv = () => {
    if (!overview?.micronutrientDeficits?.length) return;
    exportToCsv(
      'veggieai-nutrition-deficits',
      [
        { key: 'nutrientName', label: 'Vi chất' },
        { key: 'standardRdi', label: 'Chuẩn RDI cá nhân' },
        { key: 'avgCommunityIntake', label: 'Mức hấp thu TB' },
        { key: 'usersEvaluated', label: 'User đủ chuẩn đánh giá' },
        { key: 'deficientUsers', label: 'User thiếu hụt' },
        { key: 'deficitPercent', label: 'Tỷ lệ thiếu nhóm đủ DL (%)' },
        { key: 'usersWithoutData', label: 'User chưa có dữ liệu' },
        { key: 'dataCoveragePercent', label: 'Độ bao phủ dữ liệu (%)' },
        { key: 'severity', label: 'Mức cảnh báo' },
      ],
      overview.micronutrientDeficits
    );
  };

  const goalBars = useMemo(() => {
    if (!Array.isArray(overview?.dietaryGoals)) return [];
    return overview.dietaryGoals.map((g) => ({
      type: g.goalName,
      name: g.goalName,
      count: g.memberCount,
      percent: g.percentage,
      color: g.colorHex || 'var(--va-green, #2b543c)',
    }));
  }, [overview]);

  const calorieBars = useMemo(() => {
    if (!Array.isArray(overview?.calorieDistribution)) return [];
    return overview.calorieDistribution.map((r) => ({
      type: r.rangeLabel,
      name: r.rangeLabel,
      count: r.userCount,
      percent: r.percentage,
      color: '#4d7c5c',
    }));
  }, [overview]);

  return (
    <div className="space-y-6">
      <SuperAdminReadOnlyBanner readOnly={isReadOnly} />
      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchAnalytics} />

      <AdminPageHeader
        title="Thống kê dinh dưỡng"
        subtitle={
          overview
            ? `${overview.periodStart} – ${overview.periodEnd} · ${formatVnNumber(overview.totalMealLogs)} bữa được ghi`
            : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={periodDays}
              onChange={(e) => setPeriodDays(Number(e.target.value))}
              aria-label="Kỳ thống kê"
              className="h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs font-semibold text-on-surface cursor-pointer focus:outline-none focus:border-primary"
            >
              <option value={7}>Kỳ: 7 ngày qua</option>
              <option value={14}>Kỳ: 14 ngày qua</option>
              <option value={30}>Kỳ: 30 ngày qua</option>
              <option value={90}>Kỳ: 90 ngày qua</option>
            </select>

            <select
              value={averagingMode}
              onChange={(e) => setAveragingMode(e.target.value)}
              aria-label="Cách tính trung bình"
              className="h-9 px-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs font-semibold text-on-surface cursor-pointer focus:outline-none focus:border-primary"
            >
              <option value="per_logged_day">Ngày có ghi bữa</option>
              <option value="per_active_user_period">Theo người có ghi bữa trong kỳ</option>
              <option value="per_all_users_period">Theo toàn bộ người dùng trong kỳ</option>
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!overview?.micronutrientDeficits?.length}
              className="h-9 px-3.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Xuất CSV</span>
            </button>

            <button
              type="button"
              onClick={fetchAnalytics}
              disabled={loading}
              className="h-9 px-3 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={cn('w-3.5 h-3.5', loading && 'animate-spin')}
                aria-hidden="true"
              />
              <span>Làm mới</span>
            </button>
          </div>
        }
      />

      {overview && !loading && (
        <details className="va-surface p-4 text-sm">
          <summary className="cursor-pointer font-medium">
            Phạm vi dữ liệu · {formatVnNumber(overview.activeLoggedUsersCount)} / {formatVnNumber(overview.totalUsersTracked)} người đã ghi bữa
          </summary>
          <div className="mt-3 space-y-2 text-on-surface-variant">
            <p>{overview.calculationNote}</p>
            <p>Số ngày có đủ dữ liệu chất xơ · {overview.fiberCompleteUserDays} / {overview.loggedUserDaysCount}</p>
          </div>
        </details>
      )}

      {loading ? (
        <div className="space-y-4">
          <LoadingSkeleton rows={4} variant="cards" />
          <LoadingSkeleton rows={5} variant="table" />
        </div>
      ) : !overview ? (
        <EmptyState
          icon="insights"
          title="Chưa có dữ liệu phản hồi"
          description="Máy chủ chưa trả về dữ liệu phân tích dinh dưỡng cho kỳ đã chọn."
        />
      ) : (
        <>
          {!overview.hasMealLogData ? (
            <div className="rounded-2xl bg-surface border border-dashed border-outline-variant p-6">
              <EmptyState
                icon="insights"
                title={`Chưa có nhật ký bữa ăn trong kỳ ${overview.periodDays} ngày qua`}
                description={`Toàn bộ ${overview.totalUsersTracked} User hoạt động chưa ghi MealLog trong kỳ này. Hệ thống giữ trạng thái chưa có dữ liệu (null) thay vì hiển thị 0 kcal giả.`}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <MetricCard
                label="Năng lượng TB"
                value={
                  overview.avgDailyCalories !== null && overview.avgDailyCalories !== undefined
                    ? `${formatVnNumber(overview.avgDailyCalories)} kcal`
                    : '—'
                }
                subtext={`Mẫu số chung: ${overview.calculationDenominator} ngày-người`}
                icon={<Flame className="w-4 h-4" aria-hidden="true" />}
                tone="warn"
              />
              <MetricCard
                label="Đạm thực vật TB"
                value={
                  overview.avgDailyProtein !== null && overview.avgDailyProtein !== undefined
                    ? `${overview.avgDailyProtein} g`
                    : '—'
                }
                subtext={`Cùng mẫu số ${overview.calculationDenominator} ngày-người`}
                icon={<Leaf className="w-4 h-4" aria-hidden="true" />}
                tone="ok"
              />
              <MetricCard
                label="Chất xơ thực tế (Fiber)"
                value={
                  overview.hasFiberData && overview.avgDailyFiber !== null
                    ? `${overview.avgDailyFiber} g`
                    : 'Chưa đủ DL'
                }
                subtext={
                  overview.fiberCalculationNote ||
                  'Không cộng thiếu nguyên liệu thành 0 g.'
                }
                icon="eco"
                tone={overview.hasFiberData && overview.avgDailyFiber !== null ? 'ok' : 'default'}
              />
              <div className="rounded-2xl bg-surface border border-outline-variant p-4 sm:p-5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-on-surface-variant whitespace-nowrap">
                    Tỷ lệ P / C / F
                  </span>
                  <span className="text-[11px] font-mono font-bold text-on-surface tabular-nums whitespace-nowrap">
                    {protPct}% / {carbPct}% / {fatPct}%
                  </span>
                </div>
                <div
                  className="h-3 rounded-full overflow-hidden flex bg-surface-container-low border border-outline-variant"
                  role="img"
                  aria-label={`Đạm ${protPct}%, Tinh bột ${carbPct}%, Chất béo ${fatPct}%`}
                >
                  <div
                    className="h-full bg-[var(--va-green)]"
                    style={{ width: `${protPct}%` }}
                    title={`Đạm: ${protPct}%`}
                  />
                  <div
                    className="h-full bg-[#7aa36e]"
                    style={{ width: `${carbPct}%` }}
                    title={`Carbs: ${carbPct}%`}
                  />
                  <div
                    className="h-full bg-[var(--va-accent)]"
                    style={{ width: `${fatPct}%` }}
                    title={`Chất béo: ${fatPct}%`}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-on-surface-variant tabular-nums">
                  <span>P: {overview.avgDailyProtein ?? 0}g</span>
                  <span>C: {overview.avgDailyCarb ?? 0}g</span>
                  <span>F: {overview.avgDailyFat ?? 0}g</span>
                </div>
              </div>
            </div>
          )}

          {/* 7-Day Weekly Intake Trends (WeeklyTrendChart + Daily Null-Safe Cards) */}
          {overview.weeklyIntakeTrends?.length > 0 && (
            <section className="rounded-2xl bg-surface border border-outline-variant p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-outline-variant">
                <div>
                  <h2 className="font-editorial text-lg font-semibold text-on-surface">
                    Xu hướng 7 ngày
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Ngày chưa ghi bữa để trống.
                  </p>
                </div>

                <div className="inline-flex p-1 rounded-xl bg-surface-container-low border border-outline-variant shrink-0">
                  <button
                    type="button"
                    onClick={() => setTrendMode('calories')}
                    className={cn(
                      'px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer',
                      trendMode === 'calories'
                        ? 'bg-surface text-primary shadow-xs font-bold'
                        : 'text-on-surface-variant'
                    )}
                  >
                    Năng lượng (kcal)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendMode('macros')}
                    className={cn(
                      'px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer',
                      trendMode === 'macros'
                        ? 'bg-surface text-primary shadow-xs font-bold'
                        : 'text-on-surface-variant'
                    )}
                  >
                    Đạm & Chất xơ (g)
                  </button>
                </div>
              </div>

              <WeeklyTrendChart
                data={weeklyChartRows}
                series={weeklySeries}
                xKey="day"
                height={220}
                emptyMessage="Chưa có dữ liệu xu hướng 7 ngày."
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-2">
                {weeklyChartRows.map((day, idx) => {
                  const hasDayData =
                    day.hasData && day.calories !== null && day.calories !== undefined;
                  return (
                    <div
                      key={day.date || idx}
                      className={cn(
                        'p-3 rounded-xl border text-xs space-y-1.5',
                        hasDayData
                          ? 'bg-surface-container-low/60 border-outline-variant'
                          : 'bg-surface border-dashed border-outline-variant/80'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-on-surface">
                          {day.dayLabel || day.day}
                        </span>
                        <span className="text-[10px] font-mono text-on-surface-variant tabular-nums">
                          {hasDayData ? `${day.loggedUsersCount} người` : ''}
                        </span>
                      </div>
                      {hasDayData ? (
                        <div className="space-y-0.5 font-mono tabular-nums">
                          <p className="text-sm font-bold text-primary">
                            {formatVnNumber(day.calories)} kcal
                          </p>
                          <p className="text-[11px] text-on-surface-variant">
                            {day.proteinGrams == null ? '—' : `${day.proteinGrams} g đạm`} •{' '}
                            {day.fiberGrams !== null && day.fiberGrams !== undefined
                              ? `${day.fiberGrams}g Xơ`
                              : 'Thiếu Xơ'}
                          </p>
                        </div>
                      ) : (
                        <p className="text-[11px] text-on-surface-variant italic">
                          Chưa ghi bữa
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Micronutrient Deficits Grid */}
          {overview.micronutrientDeficits?.length > 0 && (
            <section className="rounded-2xl bg-surface border border-outline-variant p-5 sm:p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-outline-variant">
                <div>
                  <h2 className="font-editorial text-lg font-semibold text-on-surface">
                    Đối chiếu Thiếu hụt Vi chất theo Chuẩn RDI Cá nhân
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Đối chiếu từng User có nhật ký với bảng NutrientStandards theo giới tính & tuổi; không gộp User chưa ghi log vào nhóm thiếu chất.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {SEVERITY_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSelectedNutrientTab(tab.id)}
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer',
                        selectedNutrientTab === tab.id
                          ? 'bg-primary text-on-primary border-primary'
                          : 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:bg-surface-container'
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredDeficits.length === 0 ? (
                <EmptyState
                  icon={<Info className="w-5 h-5 text-primary" aria-hidden="true" />}
                  title="Không có vi chất ở mức cảnh báo này"
                  description="Thử chuyển sang thẻ Tất cả để xem toàn bộ danh sách vi chất."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  {filteredDeficits.map((item, idx) => (
                    <article
                      key={item.nutrientName || idx}
                      className="rounded-2xl border border-outline-variant bg-surface-container-low/35 p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-on-surface">
                            {item.nutrientName}
                          </h3>
                          <StatusPill
                            status={item.severity || 'unknown'}
                            label={
                              item.deficitPercent !== null &&
                              item.deficitPercent !== undefined
                                ? `${item.deficitPercent}% thiếu`
                                : 'Chưa đủ chuẩn'
                            }
                            size="xs"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-surface border border-outline-variant text-xs">
                          <div>
                            <span className="text-[10px] text-on-surface-variant block">
                              Chuẩn RDI
                            </span>
                            <strong className="font-mono text-[11px] tabular-nums text-on-surface">
                              {item.standardRdi}
                            </strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-on-surface-variant block">
                              TB hấp thu
                            </span>
                            <strong className="font-mono text-[11px] tabular-nums text-primary">
                              {item.avgCommunityIntake}
                            </strong>
                          </div>
                        </div>

                        <div className="p-2.5 rounded-xl bg-surface border border-outline-variant text-[11px] space-y-1 font-mono tabular-nums">
                          <div className="flex justify-between">
                            <span className="text-on-surface-variant font-sans">
                              Có log / Chưa log:
                            </span>
                            <span className="font-semibold text-on-surface">
                              {item.usersWithData} /{' '}
                              {item.totalUsersWithoutData ?? item.usersWithoutData} (
                              {item.dataCoveragePercent}%)
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-on-surface-variant font-sans">
                              Thiếu / Đủ chuẩn:
                            </span>
                            <span className="font-semibold text-error">
                              {item.deficientUsers}/{item.usersEvaluated} User
                            </span>
                          </div>
                          {item.usersWithoutStandard > 0 && (
                            <p className="text-[10px] text-[var(--va-warn)] font-sans flex items-center gap-1 pt-0.5">
                              <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{item.usersWithoutStandard} User thiếu HealthProfile/RDI</span>
                            </p>
                          )}
                        </div>

                        {item.statusText && (
                          <p className="text-[11px] text-on-surface-variant leading-relaxed">
                            {item.statusText}
                          </p>
                        )}

                        {item.recommendedSources?.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {item.recommendedSources.map((s, sIdx) => (
                              <span
                                key={sIdx}
                                className="text-[10px] px-2 py-0.5 rounded-full bg-surface-container border border-outline-variant text-on-surface font-medium"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {item.nutritionistAdvice && (
                        <p className="text-[11px] text-on-surface-variant border-t border-outline-variant pt-2.5 leading-relaxed">
                          {item.nutritionistAdvice}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Bottom 3-Column Breakdown: Goals, Calorie Ranges, Top Ingredients */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="rounded-2xl bg-surface border border-outline-variant p-5 sm:p-6 space-y-4">
              <h2 className="font-editorial text-base font-semibold text-on-surface pb-2.5 border-b border-outline-variant">
                Mục tiêu Sức khỏe Cộng đồng
              </h2>
              <DistributionBars items={goalBars} />
            </section>

            <section className="rounded-2xl bg-surface border border-outline-variant p-5 sm:p-6 space-y-4">
              <h2 className="font-editorial text-base font-semibold text-on-surface pb-2.5 border-b border-outline-variant">
                Phân bố Mục tiêu Năng lượng (Kcal)
              </h2>
              <DistributionBars items={calorieBars} />
            </section>

            <section className="rounded-2xl bg-surface border border-outline-variant p-5 sm:p-6 space-y-4">
              <div className="pb-2.5 border-b border-outline-variant">
                <h2 className="font-editorial text-base font-semibold text-on-surface">
                  Xu hướng Nguyên liệu ({overview.periodDays} ngày)
                </h2>
                {overview.topIngredientsNote && (
                  <p className="text-[11px] text-on-surface-variant mt-0.5">
                    {overview.topIngredientsNote}
                  </p>
                )}
              </div>

              {overview.topIngredients?.length > 0 ? (
                <div className="space-y-2">
                  {overview.topIngredients.map((item, idx) => {
                    const hasGrowth =
                      item.growthRate !== null && item.growthRate !== undefined;
                    const positive = hasGrowth && Number(item.growthRate) >= 0;
                    return (
                      <div
                        key={item.ingredientId || idx}
                        className="p-3 rounded-xl bg-surface-container-low/50 border border-outline-variant flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-on-surface truncate">
                            #{idx + 1} {item.name}
                          </p>
                          <p className="text-[11px] text-on-surface-variant truncate">
                            {item.statusTag}
                            {item.growthNote ? ` • ${item.growthNote}` : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0 space-y-0.5">
                          <span className="block text-xs font-mono font-bold text-primary tabular-nums">
                            {item.currentPeriodUses ?? item.mentionsCount} bữa
                          </span>
                          {hasGrowth ? (
                            <span
                              className={cn(
                                'inline-flex items-center gap-0.5 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full tabular-nums',
                                positive
                                  ? 'bg-[var(--va-ok-bg)] text-[var(--va-ok)]'
                                  : 'bg-[var(--va-danger-bg)] text-[var(--va-danger)]'
                              )}
                            >
                              {positive ? (
                                <TrendingUp className="w-2.5 h-2.5" aria-hidden="true" />
                              ) : (
                                <TrendingDown className="w-2.5 h-2.5" aria-hidden="true" />
                              )}
                              <span>
                                {positive ? `+${item.growthRate}%` : `${item.growthRate}%`}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-block text-[10px] font-mono text-on-surface-variant">
                              Kỳ trước: 0
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title="Chưa có nguyên liệu nổi bật"
                  description="Chưa có dữ liệu sử dụng nguyên liệu từ công thức đã xuất bản."
                />
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};
