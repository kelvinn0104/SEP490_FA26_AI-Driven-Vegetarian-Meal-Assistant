
import { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, ScanBarcode, Trophy, ChevronRight, ClipboardCheck, Download, Flag, RefreshCw, Users, Utensils } from 'lucide-react';
import { dashboardApi, moderationApi, usersApi } from '../api';
import { useAuth } from '../context/AuthContext';
import { exportToCsv, exportToHtmlReport } from '../utils/exportUtils';
import { buildFallbackChartSeries, formatVnNumber, normalizeModerationItem, toVnDateKey } from '../utils/adminHelpers';
import {
  AdminPageHeader,
  ApiErrorBanner,
  Drawer,
  EmptyState,
  LoadingSkeleton,
  MetricCard,
} from '../components/admin/AdminPrimitives';
import { GroupedBarChart } from '../components/admin/AdminCharts';

const CHART_WINDOWS = [7, 14, 30];
const SIGNUP_SERIES = [{ key: 'newUsers', label: 'Tài khoản mới', color: 'var(--va-green)' }];

export const DashboardScreen = ({ onNavigate, onPendingChange }) => {
  const { isSuperAdmin, hasPermission } = useAuth();
  const canModerate = !isSuperAdmin && (hasPermission('content_approve') || hasPermission('content_delete'));
  const canReadRecipes = !isSuperAdmin && hasPermission('nutri_read');

  const canOperate = !isSuperAdmin && hasPermission('ops_manage');
  const revision = useRef(0);
  const [stats, setStats] = useState(null);
  const [activities, setActivities] = useState(null);
  const [queue, setQueue] = useState(null);
  const [queueError, setQueueError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activityError, setActivityError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [chartDays, setChartDays] = useState(7);
  const [chartRows, setChartRows] = useState(null);
  const [chartError, setChartError] = useState('');
  const [chartRevision, setChartRevision] = useState(0);

  const fetchOverview = useCallback(async () => {
    const request = ++revision.current;
    setLoading(true);
    setError('');
    setActivityError('');
    setQueueError(false);
    const [summary, recent, pending] = await Promise.allSettled([
      dashboardApi.getStats(),
      isSuperAdmin ? dashboardApi.getActivities() : Promise.resolve([]),
      !isSuperAdmin && canModerate ? moderationApi.getPending() : Promise.resolve([]),
    ]);
    if (request !== revision.current) return;
    if (summary.status === 'fulfilled' && summary.value) {
      setStats(summary.value);
      setLastUpdated(new Date());
    } else {
      setStats(null);
      setLastUpdated(null);
      setError('Không tải được số liệu tổng quan.');
    }
    if (recent.status === 'fulfilled') {
      setActivities(recent.value);
    } else {
      setActivityError('Không tải được hoạt động gần đây.');
    }
    if (pending.status === 'fulfilled') {
      const communityQueue = (Array.isArray(pending.value) ? pending.value : [])
        .map(normalizeModerationItem)
        .filter((item) => !item.isUnlinkedRecipe);
      setQueue(communityQueue);
      if (canModerate) onPendingChange?.(communityQueue.length);
    } else {
      setQueue(null);
      setQueueError(true);
    }
    setLoading(false);
  }, [canModerate, isSuperAdmin, onPendingChange]);

  useEffect(() => {
    fetchOverview();
    return () => { revision.current++; };
  }, [fetchOverview]);

  useEffect(() => {
    if (!isSuperAdmin && !canReadRecipes) return;
    let ignore = false;

    setChartRows(null);
    setChartError('');
    const loadHistory = async () => {
      if (canReadRecipes) {
        const rows = await dashboardApi.getCharts(chartDays);
        if (rows.length !== chartDays || rows.some(r => !Number.isInteger(r.recipes) || r.recipes < 0)) {
          throw new Error('Thiếu số liệu theo ngày.');
        }
        return rows;
      }
      try {
        return (await dashboardApi.getCharts(chartDays)).filter((row) => row.newUsers != null);
      } catch {
        const users = await usersApi.getUsers();
        if (users.some((user) => !toVnDateKey(user.joinedDate || user.createdAt))) {
          throw new Error('Thiếu ngày đăng ký.');
        }
        return buildFallbackChartSeries(chartDays, { users });
      }
    };
    loadHistory().then(
      (rows) => {
        if (!ignore) setChartRows(rows);
      },
      () => {
        if (!ignore) setChartError(canReadRecipes ? 'Chưa đủ dữ liệu công thức theo ngày.' : 'Không tải được số liệu đăng ký theo ngày.');
      }
    );

    return () => { ignore = true; };
  }, [chartDays, chartRevision, isSuperAdmin, canReadRecipes]);

  const summary = [
    ...(isSuperAdmin ? [
      { label: 'Tài khoản', value: stats?.totalUsers, icon: Users, route: 'user-management' },
      { label: 'Moderator', value: stats?.totalMods, icon: Users, route: 'mod-management' },
      { label: 'Lượt gọi AI lỗi', value: stats?.systemErrorsCount, icon: Activity, route: 'ai-model-monitoring' },
    ] : []),
    ...(canModerate ? [
      { label: 'Mục chờ duyệt', value: queue?.length, icon: ClipboardCheck, route: 'content-moderation' },
      { label: 'Báo cáo đang mở', value: stats?.openFeedbacks, icon: Flag, route: 'feedback-management', filter: 'open' },
    ] : []),
    ...(canOperate ? [
      { label: 'Sản phẩm chờ xét', value: stats?.pendingProductScans, icon: ScanBarcode, route: 'product-scanner', filter: 'queue' },
      { label: 'Thử thách hiện tại', value: stats?.activeChallenges, icon: Trophy, route: 'challenge-management', filter: 'active' },
    ] : []),
    ...(canReadRecipes ? [{ label: 'Công thức', value: stats?.totalRecipes, icon: Utensils, route: 'recipe-management' }] : []),
  ];

  const totalCreated = canReadRecipes && chartRows?.reduce((sum, r) => sum + r.recipes, 0);
  const peak = canReadRecipes && chartRows?.reduce((best, r) => r.recipes > best.recipes ? r : best, chartRows[0]);

  const handleExport = (format) => {
    if (format === 'csv') {
      exportToCsv('veggieai-tong-quan', [
        { key: 'label', label: 'Chỉ số' },
        { key: 'value', label: 'Giá trị' },
      ], summary.filter(({ value }) => value != null));
      return;
    }

    exportToHtmlReport({
      filenamePrefix: 'veggieai-tong-quan',
      title: 'Tổng quan VeggieAI',
      summaryMetrics: summary.filter(({ value }) => value != null),
      columns: [
        { key: 'time', label: 'Thời gian' },
        { key: 'action', label: 'Hoạt động' },
        { key: 'target', label: 'Đối tượng' },
        { key: 'user', label: 'Người thực hiện' },
      ],
      rows: activities || [],
    });
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={isSuperAdmin ? 'Tổng quan hệ thống' : 'Tổng quan công việc'}
        subtitle={lastUpdated ? `Số liệu lúc ${lastUpdated.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}` : undefined}
        actions={
          <>
            <button
              type="button"
              className="va-button"
              disabled={loading}
              onClick={() => {
                fetchOverview();
                setChartRevision((value) => value + 1);
              }}
            >
              <RefreshCw className="size-4" aria-hidden="true" /> Làm mới
            </button>
            {isSuperAdmin && (
              <label className="va-button">
                <Download className="size-4" aria-hidden="true" />
                <select
                  className="cursor-pointer bg-surface"
                  aria-label="Xuất báo cáo tổng quan"
                  value=""
                  disabled={loading || !stats}
                  onChange={(event) => handleExport(event.target.value)}
                >
                  <option value="" disabled>Xuất báo cáo</option>
                  <option value="csv">Tải CSV</option>
                  <option value="html">Tải HTML</option>
                </select>
              </label>
            )}
          </>
        }
      />
      <ApiErrorBanner error={error} onDismiss={() => setError('')} onRetry={fetchOverview} />

      {summary.length > 0 ? (
        <div className={isSuperAdmin ? 'grid grid-cols-2 gap-3 sm:grid-cols-3' : 'mod-metrics'}>
          {summary.map(({ label, route, itemId, filter, value, icon }, index) => (
            <MetricCard
              key={itemId || route}
              label={label}
              value={value == null ? '—' : formatVnNumber(value)}
              loading={loading && value == null}
              icon={icon}
              onClick={() => onNavigate(route, { itemId, filter })}
              className={isSuperAdmin ? (index === 2 ? 'col-span-2 sm:col-span-1' : '') : (index === 0 ? 'mod-primary' : '')}
            />
          ))}
        </div>
      ) : (
        <div className="va-surface p-4 text-sm text-on-surface-variant">
          Chọn một mục trong điều hướng để bắt đầu.
        </div>
      )}

      {!isSuperAdmin && (canModerate || canReadRecipes) && (
        <div className="mod-overview">
          {canReadRecipes && (
            <section className="va-surface min-w-0 space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">Công thức mới tạo</h2>
                <div className="va-tabs" role="group" aria-label="Số ngày thống kê">
                  {CHART_WINDOWS.map(days => (
                    <button key={days} type="button" aria-pressed={days === chartDays}
                      onClick={() => setChartDays(days)}>{days} ngày</button>
                  ))}
                </div>
              </div>
              {chartError ? <ApiErrorBanner error={chartError} onRetry={() => setChartRevision(n => n + 1)} />
                : !chartRows ? <LoadingSkeleton rows={5} variant="table" />
                : !totalCreated ? <EmptyState title={'Chưa có công thức mới trong ' + chartDays + ' ngày'} />
                : <>
                  <div className="flex flex-wrap items-baseline gap-x-3 text-sm text-on-surface-variant">
                    <strong className="text-3xl text-on-surface">{formatVnNumber(totalCreated)}</strong>
                    <span>Gồm cả bản nháp</span>
                    <span className="ml-auto">Cao nhất · {peak.day} ({peak.recipes})</span>
                  </div>
                  <GroupedBarChart data={chartRows.map(({ recipes, day, date }) => ({ recipes, day, date, isPeak: recipes === peak.recipes }))} series={[{key: 'recipes', label: 'Công thức tạo mới', color: 'var(--va-green)'}]} height={206} />
                </>}
            </section>
          )}
      {canModerate && (
        <section className="va-surface" aria-labelledby="mod-queue-heading">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant px-4 py-3.5">
            <h2 id="mod-queue-heading" className="text-base font-semibold">Cần duyệt</h2>
            <button type="button" onClick={() => onNavigate('content-moderation')} className="text-sm font-medium text-primary hover:underline">
              Mở hàng đợi
            </button>
          </div>
          {queueError ? (
            <div className="p-3"><ApiErrorBanner error="Không tải được hàng đợi." onRetry={fetchOverview} /></div>
          ) : queue === null && loading ? (
            <div className="p-3"><LoadingSkeleton rows={3} variant="table" /></div>
          ) : queue?.length ? (
            <ul className="divide-y divide-outline-variant">
              {queue.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => onNavigate('content-moderation', { itemId: item.id })}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-container-low">
                    <span className="min-w-0">
                      <span className="line-clamp-2 break-words text-sm font-semibold">{item.title}</span>
                      <span className="block truncate text-xs text-on-surface-variant">{item.author}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-outline" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="Không có nội dung chờ duyệt" description="" />
          )}
        </section>
      )}

        </div>
      )}

      {isSuperAdmin && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section className="va-surface min-w-0 space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Đăng ký theo ngày</h2>
              <select
                className="va-button bg-surface text-sm"
                aria-label="Khoảng thời gian đăng ký"
                value={chartDays}
                onChange={(event) => setChartDays(Number(event.target.value))}
              >
                {CHART_WINDOWS.map((days) => <option key={days} value={days}>{days} ngày</option>)}
              </select>
            </div>
            {chartError ? (
              <ApiErrorBanner error={chartError} onRetry={() => setChartRevision((value) => value + 1)} />
            ) : chartRows === null ? (
              <LoadingSkeleton rows={5} variant="table" />
            ) : chartRows.length && chartRows.every(row => Number(row.newUsers) === 0) ? (
              <p role="status" className="py-8 text-center text-sm text-on-surface-variant">Không có tài khoản mới trong {chartDays} ngày qua.</p>
            ) : (
              <GroupedBarChart data={chartRows.map(({ day, newUsers }) => ({ day, newUsers }))} series={SIGNUP_SERIES} height={220} />
            )}
          </section>

          <section className="va-surface min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant px-4 py-3.5">
              <h2 className="text-base font-semibold">Hoạt động gần đây</h2>
              <button type="button" className="text-sm font-medium text-primary hover:underline" onClick={() => onNavigate('system-logs')}>
                Mở nhật ký
              </button>
            </div>
            {activityError ? (
              <div className="p-4"><ApiErrorBanner error={activityError} onRetry={fetchOverview} /></div>
            ) : activities === null && loading ? (
              <div className="p-4"><LoadingSkeleton rows={4} variant="table" /></div>
            ) : activities?.length ? (
              <ul className="divide-y divide-outline-variant">
                {activities.slice(0, 5).map((activity) => (
                  <li key={activity.id}>
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-container-low"
                      onClick={() => setSelectedActivity(activity)}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{activity.action}</span>
                        <span className="block truncate text-xs text-on-surface-variant">
                          {[activity.user, activity.time].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-outline" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="Chưa có hoạt động" />
            )}
          </section>
        </div>
      )}

      <Drawer
        isOpen={Boolean(selectedActivity)}
        onClose={() => setSelectedActivity(null)}
        title={selectedActivity?.action || 'Chi tiết hoạt động'}
        subtitle={selectedActivity && [selectedActivity.type, selectedActivity.time].filter(Boolean).join(' · ')}
      >
        {selectedActivity && (
          <dl className="va-surface divide-y divide-outline-variant text-sm">
            {[
              { label: 'Người thực hiện', value: selectedActivity.user },
              { label: 'Đối tượng', value: selectedActivity.target },
              { label: 'Chi tiết', value: selectedActivity.details },
              { label: 'Mã sự kiện', value: selectedActivity.id, monospace: true },
            ].filter(({ value }) => value).map(({ label, value, monospace }) => (
              <div key={label} className="space-y-1 p-3">
                <dt className="text-on-surface-variant">{label}</dt>
                <dd className={`whitespace-pre-wrap break-words ${monospace ? 'font-mono text-xs' : ''}`}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Drawer>
    </div>
  );
};
