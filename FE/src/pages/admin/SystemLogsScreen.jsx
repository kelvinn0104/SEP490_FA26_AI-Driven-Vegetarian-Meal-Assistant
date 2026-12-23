import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Download, Eye, RefreshCw } from 'lucide-react';
import { logsApi } from '../../api';
import { exportToCsv } from '../../utils/exportUtils';
import { cn } from '../../utils/adminHelpers';
import {
  AdminPageHeader,
  ApiErrorBanner,
  AvatarBadge,
  DataTable,
  Drawer,
  FilterToolbar,
  PaginationBar,
  SectionSwitch,
  StatusPill,
  ActionIcon,
} from '../../components/admin/AdminPrimitives';

const PAGE_SIZE = 15;

const BASE_LOG_CHIPS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'auth', label: 'Xác thực' },
  { id: 'user_management', label: 'Tài khoản' },
  { id: 'role_management', label: 'Phân quyền' },
  { id: 'moderation', label: 'Kiểm duyệt' },
  { id: 'system', label: 'Hệ thống' },
  { id: 'ai', label: 'AI' },
];

const LOG_TYPE_LABELS = {
  auth: 'Xác thực',
  user_management: 'Tài khoản',
  role_management: 'Phân quyền',
  moderation: 'Kiểm duyệt',
  system: 'Hệ thống',
  ai: 'AI',
  error: 'Lỗi hệ thống',
};

const LOG_TYPE_TONE = {
  auth: 'active',
  user_management: 'pending',
  role_management: 'retraining',
  moderation: 'pending_review',
  ai: 'published',
  error: 'error',
  system: 'draft',
};

export const SystemLogsScreen = () => {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [logType, setLogType] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const requestSequence = useRef(0);
  const [knownExtraTypes, setKnownExtraTypes] = useState([]);

  const fetchLogs = useCallback(async (type = logType, search = searchQuery, targetPage = page) => {
    const request = ++requestSequence.current;
    try {
      setLoading(true);
      setError('');
      const apiType = !type || type === 'all' ? 'ALL' : type;
      const data = await logsApi.getPagedSystemLogs({
        type: apiType,
        search: search.trim(),
        page: targetPage,
        pageSize: PAGE_SIZE,
      }).catch(async (err) => {
        if (err.status !== 404) throw err;
        const older = await logsApi.getSystemLogs({ type: apiType, search: search.trim(), limit: 100 });
        const entries = Array.isArray(older) ? older : [];
        return {
          items: entries.slice((targetPage - 1) * PAGE_SIZE, targetPage * PAGE_SIZE),
          totalCount: entries.length,
        };
      });
      if (request !== requestSequence.current) return;
      const list = Array.isArray(data?.items) ? data.items : [];
      if (!list.length && targetPage > 1 && data?.totalCount <= (targetPage - 1) * PAGE_SIZE) {
        setPage(Math.max(1, Math.ceil(data.totalCount / PAGE_SIZE)));
        return;
      }
      setLogs(list);
      setTotalCount(data?.totalCount ?? list.length);

      if (apiType === 'ALL') {
        const baseIds = new Set(BASE_LOG_CHIPS.map((c) => c.id));
        const extras = Array.from(
          new Set(
            list
              .map((l) => String(l.logType || '').trim().toLowerCase())
              .filter((t) => t && !baseIds.has(t))
          )
        );
        setKnownExtraTypes((known) => [...new Set([...known, ...extras])]);
      }
    } catch (err) {
      if (request === requestSequence.current) {
        setLogs([]);
        setTotalCount(0);
        setError(err.message || 'Không thể tải nhật ký kiểm toán hệ thống.');
      }
    } finally {
      if (request === requestSequence.current) setLoading(false);
    }
  }, [logType, searchQuery, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchLogs(logType, searchQuery);
    }, 200);
    return () => { clearTimeout(timer); requestSequence.current++; };
  }, [logType, searchQuery, fetchLogs]);

  const filterChips = useMemo(() => {
    if (knownExtraTypes.length === 0) return BASE_LOG_CHIPS;
    return [
      ...BASE_LOG_CHIPS,
      ...knownExtraTypes.map((t) => ({ id: t, label: t })),
    ];
  }, [knownExtraTypes]);

  const handleExportCsv = async () => {
    if (logs.length === 0) return;
    let entries;
    try {
      entries = await logsApi.getSystemLogs({ type: logType === 'all' ? 'ALL' : logType, search: searchQuery.trim(), limit: 500 });
    } catch (err) {
      setError(err.message || 'Không thể xuất nhật ký.');
      return;
    }
    exportToCsv(
      'veggieai-system-logs',
      [
        { key: 'id', label: 'ID' },
        { key: 'createdAt', label: 'Thời gian' },
        { key: 'userName', label: 'Người thực hiện' },
        { key: 'userEmail', label: 'Email' },
        { key: 'logType', label: 'Phân loại' },
        { key: 'action', label: 'Hành động' },
        { key: 'target', label: 'Đối tượng' },
        { key: 'details', label: 'Chi tiết' },
      ],
      entries
    );
  };

  const columns = useMemo(
    () => [
      {
        key: 'createdAt',
        label: 'Thời gian',
        render: (log) => (
          <div className="font-mono whitespace-nowrap tabular-nums">
            <p className="text-xs font-semibold text-on-surface">
              {log.timeAgo || log.createdAt}
            </p>
            <p className="text-[11px] text-on-surface-variant">{log.createdAt}</p>
          </div>
        ),
      },
      {
        key: 'userName',
        label: 'Người thực hiện',
        render: (log) => (
          <div className="flex items-center gap-2.5 min-w-[160px]">
            <AvatarBadge name={log.userName || 'Hệ thống'} size="sm" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-on-surface truncate">
                {log.userName || 'Hệ thống'}
              </p>
              {log.userEmail && (
                <p className="text-[11px] font-mono text-on-surface-variant truncate">
                  {log.userEmail}
                </p>
              )}
            </div>
          </div>
        ),
      },
      {
        key: 'logType',
        label: 'Phân loại',
        render: (log) => {
          const t = String(log.logType || 'system').toLowerCase();
          return (
            <StatusPill
              status={LOG_TYPE_TONE[t] || 'draft'}
              label={LOG_TYPE_LABELS[t] || log.logType || 'Hệ thống'}
              size="xs"
            />
          );
        },
      },
      {
        key: 'action',
        label: 'Hành động',
        render: (log) => (
          <span className="text-xs font-semibold text-on-surface">
            {log.action}
          </span>
        ),
      },
      {
        key: 'target',
        label: 'Đối tượng',
        render: (log) => (
          <span className="text-xs font-mono text-primary">
            {log.target || '—'}
          </span>
        ),
      },
      {
        key: 'details',
        label: 'Chi tiết',
        render: (log) => (
          <span className="text-xs text-on-surface-variant line-clamp-2 max-w-md">
            {log.details || '—'}
          </span>
        ),
      },
      {
        key: 'inspect',
        label: '',
        align: 'right',
        render: (log) => (
          <ActionIcon
            icon={<Eye className="w-4 h-4" aria-hidden="true" />}
            label="Xem chi tiết log"
            tone="primary"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedLog(log);
            }}
          />
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Nhật ký hệ thống"
        actions={
          <>
            <button
              type="button"
              onClick={() => fetchLogs(logType, searchQuery)}
              disabled={loading}
              className="h-9 px-3.5 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container-low text-on-surface text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={cn('w-3.5 h-3.5', loading && 'animate-spin')}
                aria-hidden="true"
              />
              <span>Làm mới</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={logs.length === 0}
              className="h-9 px-3.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{totalCount > 500 ? 'Xuất 500 dòng mới nhất' : 'Xuất CSV'}</span>
            </button>
          </>
        }
      />

      <ApiErrorBanner
        error={error}
        onDismiss={() => setError('')}
        onRetry={() => fetchLogs(logType, searchQuery)}
      />

      <SectionSwitch
        label="Loại nhật ký"
        items={filterChips}
        selected={logType}
        onSelect={(value) => { setLogType(value); setPage(1); }}
      />
      <FilterToolbar
        search={searchQuery}
        onSearchChange={(value) => { setSearchQuery(value); setPage(1); }}
        searchPlaceholder="Tìm hoạt động hoặc đối tượng"
        resultCount={!loading && !error ? totalCount : undefined}
        onReset={() => {
          setSearchQuery('');
          setLogType('all');
          setPage(1);
        }}
      />

      <DataTable
        columns={columns}
        rows={logs}
        keyField="id"
        loading={loading}
        onRowClick={(log) => setSelectedLog(log)}
        emptyTitle={error ? 'Chưa tải được nhật ký' : 'Chưa có bản ghi nhật ký phù hợp'}
        emptyDescription={error ? '' : 'Thử đổi từ khóa hoặc loại nhật ký.'}
      />

      {totalCount > PAGE_SIZE && (
        <PaginationBar page={page} pageSize={PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />
      )}

      {/* Log Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.action || 'Chi tiết Nhật ký'}
        subtitle={
          selectedLog
            ? `ID #${selectedLog.id} • ${selectedLog.createdAt}`
            : ''
        }
        headerBadge={
          selectedLog ? (
            <StatusPill
              status={
                LOG_TYPE_TONE[String(selectedLog.logType || '').toLowerCase()] ||
                'draft'
              }
              label={selectedLog.logType}
              size="xs"
            />
          ) : null
        }
        footer={
          <button
            type="button"
            onClick={() => setSelectedLog(null)}
            className="h-9 px-4 rounded-xl border border-outline-variant bg-surface hover:bg-surface-container text-xs font-semibold text-on-surface cursor-pointer"
          >
            Đóng
          </button>
        }
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-2xl bg-surface-container-low border border-outline-variant flex items-center gap-3">
              <AvatarBadge
                name={selectedLog.userName || 'Hệ thống'}
                size="lg"
              />
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-on-surface-variant">
                  Tài khoản thực hiện
                </p>
                <p className="text-sm font-bold text-on-surface truncate">
                  {selectedLog.userName || 'Hệ thống'}
                </p>
                <p className="text-xs font-mono text-on-surface-variant truncate">
                  {selectedLog.userEmail || 'Không có email liên kết'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-outline-variant divide-y divide-outline-variant/60">
              <div className="p-3.5 flex items-center justify-between gap-3">
                <span className="text-on-surface-variant font-medium">Mã Log</span>
                <span className="font-mono font-bold text-on-surface tabular-nums">
                  #{selectedLog.id}
                </span>
              </div>
              <div className="p-3.5 flex items-center justify-between gap-3">
                <span className="text-on-surface-variant font-medium">Thời điểm (UTC)</span>
                <span className="font-mono text-on-surface tabular-nums">
                  {selectedLog.createdAt} ({selectedLog.timeAgo})
                </span>
              </div>
              <div className="p-3.5 flex items-center justify-between gap-3">
                <span className="text-on-surface-variant font-medium">Phân loại</span>
                <StatusPill
                  status={
                    LOG_TYPE_TONE[String(selectedLog.logType || '').toLowerCase()] ||
                    'draft'
                  }
                  label={selectedLog.logType}
                  size="xs"
                />
              </div>
              <div className="p-3.5 space-y-1">
                <span className="text-on-surface-variant font-medium block">Đối tượng</span>
                <p className="font-mono font-semibold text-primary break-all">
                  {selectedLog.target || '—'}
                </p>
              </div>
              <div className="p-3.5 space-y-1">
                <span className="text-on-surface-variant font-medium block">
                  Nội dung chi tiết
                </span>
                <p className="text-on-surface leading-relaxed whitespace-pre-wrap break-words">
                  {selectedLog.details || 'Không có thông tin bổ sung.'}
                </p>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
};
