import { SearchSelect } from './SearchSelect';
import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowUpDown,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Inbox,
  Loader2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { recipeImageUrl } from '../../api/client';
import {
  cn,
  getAvatarInitials,
  isCustomAvatarUrl,
  ICON_MAP,
  getIconComponent,
  renderIcon,
} from '../../utils/adminHelpers';

export { ICON_MAP, getIconComponent, renderIcon };

export function resolveIconElement(icon, defaultClassName = 'w-4 h-4') {
  if (!icon) return null;
  if (typeof icon === 'string') {
    return renderIcon(icon, { className: defaultClassName });
  }
  if (React.isValidElement(icon)) {
    return icon;
  }
  if (typeof icon === 'function' || (typeof icon === 'object' && icon.$$typeof)) {
    return React.createElement(icon, {
      className: defaultClassName,
      'aria-hidden': 'true',
    });
  }
  return null;
}

// ---------------------------------------------------------------------------
// AvatarBadge — Botanical initials circle by default; real <img> only when custom
// ---------------------------------------------------------------------------
const AVATAR_SIZES = {
  xs: 'w-6 h-6 text-[10px]',
  sm: 'w-7 h-7 text-[11px]',
  md: 'w-8 h-8 text-xs',
  lg: 'w-10 h-10 text-sm',
  xl: 'w-14 h-14 text-base',
};

export const AvatarBadge = ({
  name = '',
  src = '',
  hasCustomAvatar = false,
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedSrc = src ? recipeImageUrl(src) : '';

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  const initials = getAvatarInitials(name);
  const showImage =
    !imgFailed && isCustomAvatarUrl({ avatar: resolvedSrc, hasCustomAvatar });

  if (showImage && resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={name || 'Avatar'}
        onError={() => setImgFailed(true)}
        className={cn(
          'rounded-full object-cover shrink-0 border border-outline-variant bg-surface-container-low',
          AVATAR_SIZES[size] || AVATAR_SIZES.md,
          className
        )}
      />
    );
  }

  return (
    <span
      aria-label={name || 'Avatar'}
      className={cn(
        'inline-flex items-center justify-center rounded-full shrink-0 font-bold tracking-tight select-none bg-secondary-container text-on-secondary-container border border-outline-variant',
        AVATAR_SIZES[size] || AVATAR_SIZES.md,
        className
      )}
    >
      {initials}
    </span>
  );
};

export const SectionSwitch = ({ label, items, selected, onSelect }) => (
  <div className="va-tabs" role="group" aria-label={label}>
    {items.map(({ id, label: title, count }) => (
      <button
        key={id}
        type="button"
        aria-pressed={selected === id}
        onClick={() => onSelect(id)}
      >
        {title}
        {count != null && <span>{count}</span>}
      </button>
    ))}
  </div>
);

// ---------------------------------------------------------------------------
// AdminPageHeader
// ---------------------------------------------------------------------------
export const AdminPageHeader = ({
  title,
  subtitle,
  badge,
  actions,
  className = '',
}) => (
  <div
    className={cn(
      'flex flex-wrap items-start justify-between gap-x-3 gap-y-3 pb-4 border-b border-outline-variant',
      className
    )}
  >
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <h1 className="text-[24px] sm:text-[29px] font-semibold text-on-surface tracking-tight leading-tight text-balance">
          {title}
        </h1>
        {badge}
      </div>
      {subtitle && (
        <p className="text-sm text-on-surface-variant max-w-3xl leading-relaxed">
          {subtitle}
        </p>
      )}
    </div>
    {actions && (
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>
    )}
  </div>
);

// ---------------------------------------------------------------------------
// MetricCard
// ---------------------------------------------------------------------------
const METRIC_TONES = {
  default: 'text-on-surface-variant',
  ok: 'text-[var(--va-ok)]',
  warn: 'text-[var(--va-warn)]',
  danger: 'text-error',
};

export const MetricCard = ({
  label,
  value,
  subtext,
  delta,
  icon,
  tone = 'default',
  onClick,
  active = false,
  loading = false,
  className = '',
}) => {
  const Wrapper = onClick ? 'button' : 'div';
  const iconNode = resolveIconElement(icon, 'w-4 h-4');

  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'va-surface w-full text-left p-4 transition-colors flex flex-col gap-2',
        active
          ? 'ring-1 ring-primary'
          : '',
        onClick && 'hover:border-primary/60 hover:bg-surface-container-low/40 cursor-pointer',
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-[13px] font-medium leading-5 text-on-surface-variant">
          {label}
        </span>
        {iconNode && (
          <span
            className={cn(
              'grid size-5 place-items-center shrink-0',
              METRIC_TONES[tone] || METRIC_TONES.default
            )}
          >
            {iconNode}
          </span>
        )}
      </div>

      {loading ? (
        <div className="h-8 w-24 rounded-lg bg-surface-container animate-pulse" />
      ) : (
        <div className="flex items-baseline justify-between gap-2 flex-wrap">
          <span className="text-[25px] font-semibold text-on-surface tabular-nums tracking-tight leading-tight">
            {value}
          </span>
          {delta && (
            <span className="text-xs font-medium text-on-surface-variant tabular-nums">
              {delta}
            </span>
          )}
        </div>
      )}

      {subtext && (
        <p className="text-xs leading-5 text-on-surface-variant">{subtext}</p>
      )}
    </Wrapper>
  );
};

// ---------------------------------------------------------------------------
// FilterToolbar
// ---------------------------------------------------------------------------
export const FilterToolbar = ({
  search = '',
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm...',
  filters = [],
  resultCount,
  onReset,
  actions,
  children,
  className = '',
}) => {
  const hasActiveFilters =
    Boolean(search?.trim()) ||
    filters.some((f) => f.value && f.value !== (f.defaultValue ?? 'all'));

  return (
    <div role="search"
      className={cn(
        'va-surface p-3 flex flex-col gap-2',
        className
      )}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-0">
          {onSearchChange && (
            <div className="relative flex-[1_1_208px] min-w-0 max-w-md">
              <Search
                className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label={searchPlaceholder}
                enterKeyHint="search"
                onKeyDown={e => {
                  if (e.key === 'Escape' && search) {
                    e.stopPropagation();
                    onSearchChange('');
                  }
                }}
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full h-9 pl-9 pr-8 rounded-md bg-surface border border-outline-variant text-sm text-on-surface placeholder:text-outline"
              />
              {search && (
                <button
                  type="button"
                  onClick={e => { e.currentTarget.previousElementSibling?.focus(); onSearchChange(''); }}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-outline hover:text-on-surface cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {filters.map((filter) => (
            <div
              key={filter.key}
              className="va-filter flex items-center gap-1.5 text-xs text-on-surface-variant"
            >
              {filter.label && (
                <span className="font-semibold shrink-0 hidden sm:inline">
                  {filter.label}
                </span>
              )}
              {filter.options?.length > 9 ? (
                <SearchSelect label={filter.label || filter.key} options={filter.options}
                  value={filter.value} onChange={filter.onChange} />
              ) : <select
                value={filter.value}
                onChange={(e) => filter.onChange(e.target.value)}
                aria-label={filter.label || filter.key}
                className="h-9 max-w-full px-2 rounded-md bg-surface border border-outline-variant text-xs sm:text-sm font-medium text-on-surface cursor-pointer"
              >
                {(filter.options || []).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>}
            </div>
          ))}

          {children}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {resultCount !== undefined && resultCount !== null && (
            <span aria-live="polite" className="px-1.5 py-1 text-xs text-on-surface-variant tabular-nums">
              {resultCount} bản ghi
            </span>
          )}
          {onReset && hasActiveFilters && (
            <button
              type="button"
              onClick={onReset}
              className="h-9 px-3 rounded-xl border border-outline-variant bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Đặt lại</span>
            </button>
          )}
          {actions}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// DataTable
// ---------------------------------------------------------------------------
export function PagedTable({ rows, loading, ...props }) {
  const [page, setPage] = useState(1);
  const top = useRef(null);
  const [sort, setSort] = useState(null);
  const pageSize = 15;
  const sorted = !sort ? rows : [...rows].sort((a, b) => {
    const left = a[sort.field], right = b[sort.field];
    if (left == null || right == null) return (left == null) - (right == null);
    return sort.direction * String(left).localeCompare(String(right), 'vi', { numeric: true });
  });
  const columns = props.columns.map(col => {
    if (!col.sortField) return col;
    const direction = sort?.field === col.sortField ? sort.direction : 0;
    return {
      ...col,
      sortOrder: direction === 1 ? 'ascending' : direction === -1 ? 'descending' : 'none',
      sortButton: <button type="button" className="inline-flex items-center gap-1 hover:text-primary"
        onClick={() => {
          setPage(1);
          setSort(direction === -1 ? null : { field: col.sortField, direction: direction ? -1 : 1 });
        }}>
        {col.label}
        {direction ? <span className="text-primary">{direction === 1 ? '↑' : '↓'}</span> : <ArrowUpDown className="size-3.5" aria-hidden="true" />}
      </button>,
    };
  });
  const current = Math.max(1, Math.min(page, Math.ceil(rows.length / pageSize)));
  return (
    <div ref={top} className="space-y-3 scroll-mt-20">
      <DataTable {...props} columns={columns} loading={loading} rows={sorted.slice((current - 1) * pageSize, current * pageSize)} />
      {!loading && rows.length > pageSize && <PaginationBar page={current} pageSize={pageSize}
        totalCount={rows.length} onPageChange={next => {
          setPage(next);
          top.current.scrollIntoView({ block: 'start' });
          top.current.querySelector('[role=region]')?.focus({ preventScroll: true });
        }} />}
    </div>
  );
}

export const DataTable = ({
  columns = [],
  rows = [],
  keyField = 'id',
  loading = false,
  emptyTitle = 'Không có dữ liệu phù hợp',
  emptyDescription = 'Thử điều chỉnh bộ lọc hoặc tạo mới bản ghi.',
  emptyAction,
  onRowClick,
  stickyHeader = false,
  maxHeightClass = '',
  className = '',
}) => {
  if (loading) {
    return (
      <div
        className={cn(
          'rounded-2xl bg-surface border border-outline-variant p-4',
          className
        )}
      >
        <LoadingSkeleton rows={6} variant="table" />
      </div>
    );
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return (
      <div
        className={cn(
          'rounded-2xl bg-surface border border-outline-variant p-6',
          className
        )}
      >
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          action={emptyAction}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'va-surface overflow-hidden',
        className
      )}
    >
      <div className={cn('overflow-x-auto', maxHeightClass)} tabIndex={0} role="region" aria-label="Bảng dữ liệu">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr
              className={cn(
                'bg-surface-container-low border-b border-outline-variant text-xs font-medium text-on-surface-variant',
                stickyHeader && 'sticky top-0 z-10'
              )}
            >
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col" aria-sort={col.sortOrder}
                  className={cn(
                    'py-3 px-3.5 whitespace-nowrap',
                    col.align === 'right' && 'text-right',
                    col.align === 'center' && 'text-center',
                    col.headerClassName
                  )}
                >
                  {col.sortButton || col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/60 text-sm">
            {rows.map((row, rowIndex) => {
              const rowKey =
                typeof keyField === 'function'
                  ? keyField(row, rowIndex)
                  : row?.[keyField] ?? rowIndex;
              return (
                <tr
                  key={rowKey}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    'motion-safe:transition-colors focus-within:bg-surface-container-low/70',
                    onRowClick
                      ? 'hover:bg-surface-container-low/70 cursor-pointer'
                      : 'hover:bg-surface-container-low/40'
                  )}
                >
                  {columns.map((col) => (
                    <td
                      data-label={typeof col.label === 'string' ? col.label : undefined}
                      key={col.key}
                      className={cn(
                        'py-3 px-3.5 align-middle text-on-surface',
                        col.align === 'right' && 'text-right',
                        col.align === 'center' && 'text-center',
                        col.cellClassName
                      )}
                    >
                      {typeof col.render === 'function'
                        ? col.render(row, rowIndex)
                        : row?.[col.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------
const MODAL_SIZES = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-5xl',
};

export function DialogLayer({ titleId, label, onClose, side = false, className, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    const observer = new MutationObserver(records => {
      if (records.some(r => [...r.addedNodes].some(node => node.matches?.('[role=alert]')))) {
        dialog.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' });
      }
    });
    observer.observe(dialog, { childList: true, subtree: true });
    return () => { observer.disconnect(); dialog.close(); };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-label={titleId ? undefined : label || 'Hộp thoại'}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      onClick={(event) => {
        if (event.currentTarget === event.target) onClose?.();
      }}
      className={cn('va-dialog', side && 'va-dialog-side', className)}
    >
      {children}
    </dialog>
  );
}

export const Modal = ({
  isOpen,
  onClose,
  title,
  subtitle,
  headerIcon,
  size = 'md',
  error,
  footer,
  children,
  className = '',
}) => {
  const titleId = useId();

  if (!isOpen) return null;

  const iconNode = resolveIconElement(headerIcon, 'w-5 h-5');

  return (
    <DialogLayer titleId={title ? titleId : undefined} onClose={onClose}
      className={cn('w-full rounded-xl', MODAL_SIZES[size] || MODAL_SIZES.md, className)}
    >
      <div
        className="w-full min-h-0 bg-surface text-on-surface flex flex-col"
      >
        {(title || onClose) && (
          <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-outline-variant shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {iconNode && (
                <div className="size-8 rounded-md bg-surface-container-low flex items-center justify-center text-on-surface-variant shrink-0">
                  {iconNode}
                </div>
              )}
              <div className="min-w-0">
                {title && (
                  <h2
                    id={titleId}
                    className="font-editorial text-lg font-semibold text-on-surface leading-snug"
                  >
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p className="text-xs text-on-surface-variant mt-0.5">{subtitle}</p>
                )}
              </div>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Đóng hộp thoại"
                className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-error-container border border-error/25 text-on-error-container text-xs font-medium flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-error" aria-hidden="true" />
              <span className="whitespace-pre-line">{error}</span>
            </div>
          )}
          {children}
        </div>

        {footer && (
          <div className="px-5 py-3 border-t border-outline-variant flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </DialogLayer>
  );
};

// ---------------------------------------------------------------------------
// Drawer
// ---------------------------------------------------------------------------
export const Drawer = ({
  isOpen,
  onClose,
  title,
  subtitle,
  headerBadge,
  widthClass = 'max-w-xl',
  error,
  footer,
  children,
}) => {
  const titleId = useId();

  if (!isOpen) return null;

  return (
    <DialogLayer titleId={title ? titleId : undefined} onClose={onClose} side className={widthClass}
    >
      <div
        className="w-full h-full min-h-0 bg-surface text-on-surface flex flex-col"
      >
        <div className="px-5 py-4 border-b border-outline-variant flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {title && (
                <h2
                  id={titleId}
                  className="font-editorial text-lg font-semibold text-on-surface"
                >
                  {title}
                </h2>
              )}
              {headerBadge}
            </div>
            {subtitle && (
              <p className="text-xs text-on-surface-variant">{subtitle}</p>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng ngăn chi tiết"
              className="p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-error-container border border-error/25 text-on-error-container text-xs font-medium flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-error" aria-hidden="true" />
              <span className="whitespace-pre-line">{error}</span>
            </div>
          )}
          {children}
        </div>

        {footer && (
          <div className="px-5 py-3 border-t border-outline-variant flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </DialogLayer>
  );
};

// ---------------------------------------------------------------------------
// ConfirmDialog — Replaces window.confirm and window.prompt
// ---------------------------------------------------------------------------
export const ConfirmDialog = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Xác nhận thao tác',
  description = '',
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  tone = 'danger',
  loading = false,
  requireReason = false,
  reasonLabel = 'Lý do / Ghi chú',
  reasonPlaceholder = 'Nhập lý do chi tiết...',
  reasonRequired = false,
  initialReason = '',
  error = '',
}) => {
  const [reason, setReason] = useState(initialReason);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setReason(initialReason || '');
      setLocalError('');
    }
  }, [isOpen, initialReason]);

  const handleConfirm = () => {
    if (requireReason && reasonRequired && !reason.trim()) {
      setLocalError('Vui lòng nhập lý do trước khi xác nhận.');
      return;
    }
    setLocalError('');
    if (onConfirm) onConfirm(requireReason ? reason.trim() : undefined);
  };

  const confirmToneClass =
    tone === 'danger'
      ? 'bg-error text-on-error hover:opacity-90'
      : tone === 'warn'
      ? 'bg-tertiary text-on-tertiary hover:opacity-90'
      : 'bg-primary text-on-primary hover:bg-primary-container';

  return (
    <Modal
      isOpen={isOpen}
      onClose={loading ? undefined : onClose}
      title={title}
      size="sm"
      error={error || localError}
      footer={
        <>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-outline-variant bg-surface text-xs font-semibold text-on-surface hover:bg-surface-container cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleConfirm}
            className={cn(
              'h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50',
              confirmToneClass
            )}
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
            <span>{confirmLabel}</span>
          </button>
        </>
      }
    >
      {description && (
        <p className="text-sm text-on-surface-variant leading-relaxed">{description}</p>
      )}
      {requireReason && (
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-on-surface">
            {reasonLabel}
            {reasonRequired && <span className="text-error ml-1">*</span>}
          </label>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={reasonPlaceholder}
            className="w-full p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
          />
        </div>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// StatusPill — Consistent Botanical semantic status chips
// ---------------------------------------------------------------------------
const STATUS_STYLE_MAP = {
  // Green / Positive
  published: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  active: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  approved: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  vegan: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  verified: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  resolved: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  sent: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  delivered: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  success: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  healthy: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',
  fulfilled: 'bg-[var(--va-ok-bg)] text-[var(--va-ok)] border-outline-variant',

  // Amber / Pending
  pending: 'bg-[var(--va-warn-bg)] text-[var(--va-warn)] border-outline-variant',
  pending_review: 'bg-[var(--va-warn-bg)] text-[var(--va-warn)] border-outline-variant',
  pending_verification: 'bg-[var(--va-warn-bg)] text-[var(--va-warn)] border-outline-variant',
  scheduled: 'bg-[var(--va-warn-bg)] text-[var(--va-warn)] border-outline-variant',
  revision: 'bg-[var(--va-warn-bg)] text-[var(--va-warn)] border-outline-variant',
  uncertain: 'bg-[var(--va-warn-bg)] text-[var(--va-warn)] border-outline-variant',
  retraining: 'bg-[var(--va-warn-bg)] text-[var(--va-warn)] border-outline-variant',
  open: 'bg-[var(--va-warn-bg)] text-[var(--va-warn)] border-outline-variant',
  medium: 'bg-[var(--va-warn-bg)] text-[var(--va-warn)] border-outline-variant',

  // Terracotta / Danger
  rejected: 'bg-[var(--va-danger-bg)] text-[var(--va-danger)] border-error/20',
  locked: 'bg-[var(--va-danger-bg)] text-[var(--va-danger)] border-error/20',
  non_vegan: 'bg-[var(--va-danger-bg)] text-[var(--va-danger)] border-error/20',
  error: 'bg-[var(--va-danger-bg)] text-[var(--va-danger)] border-error/20',
  failed: 'bg-[var(--va-danger-bg)] text-[var(--va-danger)] border-error/20',
  high: 'bg-[var(--va-danger-bg)] text-[var(--va-danger)] border-error/20',
  flagged: 'bg-[var(--va-danger-bg)] text-[var(--va-danger)] border-error/20',

  // Neutral / Muted
  draft: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
  hidden: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
  dismissed: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
  acknowledged: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
  inactive: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
  paused: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
  ended: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
  low: 'bg-surface-container-low text-on-surface-variant border-outline-variant',
};

const DEFAULT_STATUS_LABELS = {
  published: 'Đã xuất bản',
  active: 'Hoạt động',
  approved: 'Đã duyệt',
  vegan: 'Thuần chay',
  verified: 'Đã xác thực',
  resolved: 'Đã xử lý',
  sent: 'Đã phát sóng',
  delivered: 'Đã giao',
  pending: 'Chờ duyệt',
  pending_review: 'Chờ thẩm định',
  pending_verification: 'Chờ kiểm duyệt',
  scheduled: 'Đã lên lịch',
  revision: 'Yêu cầu chỉnh sửa',
  uncertain: 'Cần xem xét',
  retraining: 'Đang huấn luyện',
  open: 'Đang mở',
  rejected: 'Từ chối',
  locked: 'Đã khóa',
  non_vegan: 'Không thuần chay',
  error: 'Lỗi',
  draft: 'Bản nháp',
  hidden: 'Đã ẩn',
  dismissed: 'Đã bỏ qua',
  acknowledged: 'Đã ghi nhận',
  inactive: 'Tạm dừng',
  paused: 'Tạm ngưng',
  ended: 'Đã kết thúc',
  high: 'Ưu tiên cao',
  medium: 'Trung bình',
  low: 'Thấp',
};

export const StatusPill = ({
  status = '',
  label,
  tone,
  size = 'sm',
  dot = true,
  className = '',
}) => {
  const normalized = String(status || '').trim().toLowerCase();
  const toneKey = tone ? String(tone).toLowerCase() : normalized;
  const pillStyle =
    STATUS_STYLE_MAP[toneKey] ||
    'bg-surface-container-low text-on-surface-variant border-outline-variant';
  const displayLabel = label || DEFAULT_STATUS_LABELS[normalized] || status || '—';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap',
        size === 'xs' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]',
        pillStyle,
        className
      )}
    >
      {dot && <span className="w-1.5 h-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />}
      <span>{displayLabel}</span>
    </span>
  );
};

// ---------------------------------------------------------------------------
// Banners & Feedback
// ---------------------------------------------------------------------------
export const SuperAdminReadOnlyBanner = ({ readOnly, className = '' }) => {
  if (!readOnly) return null;
  return (
    <div
      className={cn(
        'flex items-center gap-2 text-sm text-on-surface-variant',
        className
      )}
    >
      <Eye className="size-4 shrink-0" aria-hidden="true" />
      <p><strong>Chỉ xem</strong> · Moderator thực hiện thao tác vận hành.</p>
    </div>
  );
};

export const ApiErrorBanner = ({ error, onDismiss, onRetry, className = '' }) => {
  if (!error) return null;
  return (
    <div
      role="alert"
      className={cn(
        'p-3.5 rounded-xl bg-error-container border border-error/25 text-on-error-container text-xs font-semibold flex flex-wrap items-center justify-between gap-2',
        className
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        <AlertCircle className="w-4 h-4 text-error shrink-0" aria-hidden="true" />
        <span className="whitespace-pre-line">{error}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="px-2.5 py-1 rounded-lg bg-error text-on-error font-bold cursor-pointer"
          >
            Thử lại
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="underline cursor-pointer"
          >
            Đóng
          </button>
        )}
      </div>
    </div>
  );
};

export const ToastBanner = ({ message, tone = 'success', onClose, className = '' }) => {
  if (!message) return null;
  const isError = tone === 'error';
  return (
    <div
      role="status"
      className={cn(
        'p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3',
        isError
          ? 'bg-error-container border-error/25 text-on-error-container'
          : 'bg-[var(--va-ok-bg)] border-outline-variant text-[var(--va-ok)]',
        className
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        {isError ? (
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span>{message}</span>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng thông báo"
          className="p-1 rounded-md hover:bg-black/5 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export const EmptyState = ({
  icon,
  title = 'Chưa có dữ liệu',
  description = '',
  action,
  className = '',
}) => {
  const iconNode =
    resolveIconElement(icon, 'w-6 h-6 text-primary') || (
      <Inbox className="w-6 h-6 text-primary" aria-hidden="true" />
    );

  return (
    <div
      className={cn(
        'py-10 px-4 flex flex-col items-center justify-center text-center gap-2.5',
        className
      )}
    >
      <div className="w-12 h-12 rounded-2xl bg-surface-container-low border border-outline-variant flex items-center justify-center">
        {iconNode}
      </div>
      <h3 className="text-sm font-semibold text-on-surface">{title}</h3>
      {description && (
        <p className="text-xs text-on-surface-variant max-w-md leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
};

export const LoadingSkeleton = ({ rows = 4, variant = 'table', className = '' }) => {
  if (variant === 'cards') {
    return (
      <div className={cn('grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4', className)}>
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-2xl bg-surface border border-outline-variant p-4 space-y-3"
          >
            <div className="h-3 w-24 rounded bg-surface-container animate-pulse" />
            <div className="h-7 w-16 rounded bg-surface-container animate-pulse" />
            <div className="h-2.5 w-32 rounded bg-surface-container-low animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={cn('space-y-2.5', className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-12 rounded-xl bg-surface-container-low border border-outline-variant/60 animate-pulse"
        />
      ))}
    </div>
  );
};

// ---------------------------------------------------------------------------
// PaginationBar & ActionIcon
// ---------------------------------------------------------------------------
export const PaginationBar = ({
  page = 1,
  pageSize = 20,
  totalCount = 0,
  onPageChange,
  className = '',
}) => {
  const totalPages = Math.max(1, Math.ceil(totalCount / Math.max(1, pageSize)));
  const start = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(totalCount, page * pageSize);

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-surface border border-outline-variant text-xs text-on-surface-variant',
        className
      )}
    >
      <span className="font-mono tabular-nums">
        Hiển thị <b>{start}</b>–<b>{end}</b> / <b>{totalCount}</b>
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange && onPageChange(page - 1)}
          aria-label="Trang trước"
          className="h-8 px-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest hover:bg-surface-container disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Trước</span>
        </button>
        <span className="px-2.5 font-mono font-semibold text-on-surface tabular-nums">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange && onPageChange(page + 1)}
          aria-label="Trang sau"
          className="h-8 px-2.5 rounded-lg border border-outline-variant bg-surface-container-lowest hover:bg-surface-container disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
        >
          <span>Sau</span>
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export const ActionIcon = ({
  icon,
  label,
  onClick,
  disabled = false,
  tone = 'default',
  className = '',
}) => {
  const iconNode = resolveIconElement(icon, 'w-4 h-4');

  const toneClass =
    tone === 'danger'
      ? 'text-error hover:bg-error-container/60 border-transparent hover:border-error/25'
      : tone === 'primary'
      ? 'text-primary hover:bg-surface-container border-transparent hover:border-outline-variant'
      : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface border-transparent hover:border-outline-variant';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={cn(
        'w-8 h-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
        toneClass,
        className
      )}
    >
      {iconNode}
    </button>
  );
};

export function ReviewImage({ src, alt, className, ...props }) {
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) {
    return <span role="img" aria-label={'Ảnh không tải được · ' + alt}
      className={cn(className, 'inline-flex items-center justify-center bg-surface-container-low text-on-surface-variant overflow-hidden')}>
      <span className="truncate text-xs">Ảnh không tải được</span>
    </span>;
  }
  return <img {...props} src={src} alt={alt} className={className} onError={() => setFailed(src)} />;
}
