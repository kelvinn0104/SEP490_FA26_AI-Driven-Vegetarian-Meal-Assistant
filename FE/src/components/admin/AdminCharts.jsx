import React, { useState } from 'react';
import { cn } from '../../utils/adminHelpers';

const DEFAULT_PALETTE = [
  'var(--va-green, #2b543c)',
  'var(--va-accent, #984a31)',
  '#4d7c5c',
  '#7a9e6b',
];

/**
 * GroupedBarChart — Crisp SVG grouped bar chart with Botanical tokens,
 * peak-day marker, responsive SVG scaling, and interactive hover tooltip.
 */
function useChartWidth(hasData) {
  const plot = React.useRef(null);
  const [width, setWidth] = useState(680);
  React.useEffect(() => {
    if (!plot.current || !globalThis.ResizeObserver) return;
    const observer = new globalThis.ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(plot.current);
    return () => observer.disconnect();
  }, [hasData]);

  return { plot, width };
}

function chartNavigation(data, setIndex) {
  return {
    tabIndex: 0,
    onBlur: () => setIndex(null),
    onKeyDown(event) {
      if (!['ArrowLeft', 'ArrowRight', 'Escape'].includes(event.key)) return;
      event.preventDefault();
      const direction = event.key === 'ArrowLeft' ? -1 : 1;
      if (event.key === 'Escape') setIndex(null);
      else setIndex(i => i == null ? (direction === 1 ? 0 : data.length - 1)
        : Math.max(0, Math.min(data.length - 1, i + direction)));
    },
  };
}

export const GroupedBarChart = ({
  data = [],
  series = [
    { key: 'newUsers', label: 'Người dùng mới', color: 'var(--va-green, #2b543c)' },
    { key: 'recipes', label: 'Công thức', color: '#6b9461' },
    { key: 'activityCount', label: 'Hoạt động hệ thống', color: 'var(--va-accent, #984a31)' },
  ],
  xKey = 'day',
  height = 240,
  emptyMessage = 'Chưa có dữ liệu biểu đồ trong khoảng thời gian này.',
  className = '',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const hasData = Array.isArray(data) && data.length > 0;
  const { plot, width } = useChartWidth(hasData);

  if (!hasData) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-xl bg-surface-container-low/50 border border-dashed border-outline-variant text-xs text-on-surface-variant',
          className
        )}
        style={{ height }}
      >
        {emptyMessage}
      </div>
    );
  }

  const activeSeries = series.filter((s) => s && s.key);
  const maxVal = Math.max(
    1,
    ...data.flatMap((row) =>
      activeSeries.map((s) => {
        const v = Number(row?.[s.key]);
        return Number.isFinite(v) ? v : 0;
      })
    )
  );

  // Nice rounded Y ceiling
  const step = maxVal <= 20 ? Math.ceil(maxVal / 4) : Math.ceil(maxVal / 20) * 5;
  const yMax = Math.max(4, step * 4);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const svgWidth = Math.max(260, width);
  const svgHeight = height;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 18;
  const padBottom = 30;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const groupW = plotW / data.length;
  const innerPad = Math.min(10, groupW * 0.22);
  const availGroupW = Math.max(6, groupW - innerPad);
  const barGap = activeSeries.length > 1 ? 2 : 0;
  const barW = Math.max(
    3,
    Math.min(20, (availGroupW - barGap * (activeSeries.length - 1)) / activeSeries.length)
  );
  const barsBlockW =
    barW * activeSeries.length + barGap * Math.max(0, activeSeries.length - 1);

  const labelInterval = Math.max(1, Math.ceil(52 / groupW));
  const hoveredRow = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className={cn('space-y-3', className)}>
      <div ref={plot} className="relative w-full">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto overflow-visible select-none"
          {...chartNavigation(data, setHoveredIdx)}
          role="img"
          aria-label={activeSeries.map(s => s.label).join(', ') + ' theo ngày'}
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Horizontal gridlines & Y labels */}
          {yTicks.map((tick, idx) => {
            const y = padTop + plotH - (tick / yMax) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  x2={svgWidth - padRight}
                  y1={y}
                  y2={y}
                  stroke="var(--va-line, #dde4d5)"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--va-muted, #616d5e)"
                  fontSize={12}
                  fontFamily="var(--font-mono)"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Bar groups */}
          {data.map((row, i) => {
            const groupX = padLeft + i * groupW;
            const startX = groupX + (groupW - barsBlockW) / 2;
            const isHovered = hoveredIdx === i;

            return (
              <g
                key={row.date || row[xKey] || i}
                onMouseEnter={() => setHoveredIdx(i)}
                onClick={() => setHoveredIdx(i)}
                className="cursor-pointer"
              >
                {/* Hover column highlight */}
                <rect
                  x={groupX + 1}
                  y={padTop}
                  width={Math.max(4, groupW - 2)}
                  height={plotH}
                  rx={6}
                  fill={isHovered ? 'var(--va-mint, #e8efdf)' : 'transparent'}
                  opacity={isHovered ? 0.55 : 0}
                />

                {row.isPeak && (
                  <circle
                    cx={groupX + groupW / 2}
                    cy={padTop - 8}
                    r={3}
                    fill="var(--va-accent, #984a31)"
                  />
                )}

                {activeSeries.map((s, sIdx) => {
                  const raw = Number(row?.[s.key]);
                  const val = Number.isFinite(raw) ? Math.max(0, raw) : 0;
                  const barH = val > 0 ? Math.max(3, (val / yMax) * plotH) : 0;
                  const x = startX + sIdx * (barW + barGap);
                  const y = padTop + plotH - barH;
                  return (
                    <rect
                      key={s.key}
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx={Math.min(4, barW / 2)}
                      fill={s.color || DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length]}
                      opacity={hoveredIdx === null || isHovered ? 0.95 : 0.45}
                    />
                  );
                })}

                {(i === data.length - 1 || (i % labelInterval === 0 && data.length - 1 - i >= labelInterval)) && (
                  <text
                    x={groupX + groupW / 2}
                    y={svgHeight - 8}
                    textAnchor={i === data.length - 1 && groupW < 45 ? 'end' : 'middle'}
                    fill={isHovered ? 'var(--va-ink, #203b2c)' : 'var(--va-muted, #616d5e)'}
                    fontWeight={isHovered ? 700 : 500}
                    fontSize={12}
                    fontFamily="var(--font-mono)"
                  >
                    {row[xKey] || row.date || ''}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {hoveredRow && (
          <div role="status" className="mt-2 px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-mono font-bold text-on-surface">
              {hoveredRow.date || hoveredRow[xKey]}
              {hoveredRow.isPeak && (
                <span className="ml-2 px-1.5 py-0.5 rounded bg-[var(--va-peach)] text-tertiary text-[10px]">
                  Cao điểm
                </span>
              )}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              {activeSeries.map((s, idx) => (
                <span key={s.key} className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ background: s.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length] }}
                  />
                  <span className="text-on-surface-variant">{s.label}:</span>
                  <strong className="text-on-surface">{hoveredRow[s.key] ?? 0}</strong>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-on-surface-variant">
        {activeSeries.map((s, idx) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm"
              style={{ background: s.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length] }}
            />
            <span>{s.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

/**
 * WeeklyTrendChart — Multi-line SVG chart preserving `null` gaps cleanly
 */
export const WeeklyTrendChart = ({
  data = [],
  series = [],
  xKey = 'day',
  height = 220,
  emptyMessage = 'Chưa có dữ liệu xu hướng.',
  className = '',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const hasData = Array.isArray(data) && data.some(r => series.some(s => Number.isFinite(r[s.key])));
  const { plot, width } = useChartWidth(hasData);
  if (!hasData) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-xl bg-surface-container-low/50 border border-dashed border-outline-variant text-xs text-on-surface-variant',
          className
        )}
        style={{ height }}
      >
        {emptyMessage}
      </div>
    );
  }

  const numericVals = data.flatMap((d) =>
    series
      .map((s) => d?.[s.key])
      .filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)))
      .map(Number)
  );
  const maxVal = Math.max(1, ...numericVals);
  const yMax = Math.ceil(maxVal * 1.15);

  const svgWidth = Math.max(280, width);
  const svgHeight = height;
  const padLeft = 38;
  const padRight = 24;
  const padTop = 16;
  const padBottom = 28;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const xAt = (idx) =>
    data.length <= 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (data.length - 1)) * plotW;
  const yAt = (val) => padTop + plotH - (val / yMax) * plotH;

  const buildSegmentedPath = (key) => {
    const segments = [];
    let current = [];
    data.forEach((d, idx) => {
      const raw = d?.[key];
      if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) {
        if (current.length > 0) {
          segments.push(current);
          current = [];
        }
      } else {
        current.push({ x: xAt(idx), y: yAt(Number(raw)), val: Number(raw), idx });
      }
    });
    if (current.length > 0) segments.push(current);
    return segments;
  };

  const labelInterval = data.length > 18 ? 4 : data.length > 10 ? 2 : 1;
  const hoveredRow = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className={cn('space-y-3', className)}>
      <svg
        ref={plot}
        {...chartNavigation(data, setHoveredIdx)}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto overflow-visible select-none"
        role="img"
        aria-label="Biểu đồ đường xu hướng"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {[0, 0.5, 1].map((t, i) => {
          const tick = Math.round(yMax * t);
          const y = yAt(tick);
          return (
            <g key={i}>
              <line
                x1={padLeft}
                x2={svgWidth - padRight}
                y1={y}
                y2={y}
                stroke="var(--va-line, #dde4d5)"
                strokeDasharray={t === 0 ? undefined : '3 3'}
              />
              <text
                x={padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                fill="var(--va-muted, #616d5e)"
                fontSize={12}
                fontFamily="var(--font-mono)"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {series.map((s, sIdx) => {
          const color = s.color || DEFAULT_PALETTE[sIdx % DEFAULT_PALETTE.length];
          const segments = buildSegmentedPath(s.key);
          return (
            <g key={s.key}>
              {segments.map((seg, segIdx) => {
                if (seg.length === 1) {
                  return <circle key={segIdx} cx={seg[0].x} cy={seg[0].y} r={3.5} fill={color} />;
                }
                const dAttr = seg
                  .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                  .join(' ');
                return (
                  <path
                    key={segIdx}
                    d={dAttr}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              })}
              {segments.flat().map((pt) => (
                <circle
                  key={`${s.key}-${pt.idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={hoveredIdx === pt.idx ? 4.5 : 2.5}
                  fill={color}
                  stroke="var(--va-surface, #fffefa)"
                  strokeWidth={1.5}
                />
              ))}
            </g>
          );
        })}

        {/* Hover capture columns & X-axis labels */}
        {data.map((d, idx) => {
          const cx = xAt(idx);
          const colW = data.length <= 1 ? plotW : plotW / (data.length - 1);
          return (
            <g key={idx} onClick={() => setHoveredIdx(idx)} onMouseEnter={() => setHoveredIdx(idx)} className="cursor-pointer">
              <rect
                x={cx - colW / 2}
                y={padTop}
                width={colW}
                height={plotH}
                fill="transparent"
              />
              {hoveredIdx === idx && (
                <line
                  x1={cx}
                  x2={cx}
                  y1={padTop}
                  y2={padTop + plotH}
                  stroke="var(--va-green, #2b543c)"
                  strokeDasharray="2 2"
                  opacity={0.45}
                />
              )}
              {(idx % labelInterval === 0 || idx === data.length - 1) && (
                <text
                  x={cx}
                  y={svgHeight - 8}
                  textAnchor="middle"
                  fill={hoveredIdx === idx ? 'var(--va-ink, #203b2c)' : 'var(--va-muted, #616d5e)'}
                  fontWeight={hoveredIdx === idx ? 700 : 500}
                  fontSize={12}
                  fontFamily="var(--font-mono)"
                >
                  {d[xKey] || d.date || ''}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hoveredRow && (
        <div role="status" className="px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono font-bold text-on-surface">
            {hoveredRow.date || hoveredRow[xKey]}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {series.map((s, idx) => (
              <span key={s.key} className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: s.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length] }}
                />
                <span className="text-on-surface-variant">{s.label}:</span>
                <strong className="text-on-surface">
                  {hoveredRow[s.key] === null || hoveredRow[s.key] === undefined
                    ? '—'
                    : hoveredRow[s.key]}
                </strong>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 text-xs text-on-surface-variant">
        {series.map((s, idx) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full"
              style={{ background: s.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length] }}
            />
            <span>{s.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
};

/**
 * DistributionBars — Crisp horizontal breakdown bars (Diet, Categories, Deficits)
 */
export const DistributionBars = ({ items = [], className = '' }) => {
  if (!Array.isArray(items) || items.length === 0) {
    return (
      <p className="text-xs text-on-surface-variant py-4 text-center">
        Chưa có dữ liệu phân bố.
      </p>
    );
  }

  return (
    <div className={cn('space-y-3.5', className)}>
      {items.map((item, idx) => {
        const pct = Math.max(0, Math.min(100, Number(item.percent ?? 0)));
        const barColor = item.color || DEFAULT_PALETTE[idx % DEFAULT_PALETTE.length];
        return (
          <div key={item.type || item.name || idx} className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="font-semibold text-on-surface">{item.name}</span>
                {item.subtext && (
                  <span className="ml-1.5 text-on-surface-variant text-[11px]">
                    ({item.subtext})
                  </span>
                )}
              </div>
              <span className="font-mono font-semibold text-on-surface tabular-nums shrink-0">
                {item.count !== undefined ? `${item.count} • ` : ''}
                {pct}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-container-low border border-outline-variant/60 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${pct}%`, background: barColor }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

/**
 * MetricSparkline — Compact inline SVG sparkline preserving `null` gaps
 */
export const MetricSparkline = ({
  values = [],
  color = 'var(--va-green, #2b543c)',
  height = 36,
  width = 104,
  className = '',
}) => {
  const valid = (Array.isArray(values) ? values : []).filter(
    (v) => v !== null && v !== undefined && Number.isFinite(Number(v))
  );
  if (valid.length === 0) return null;

  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const range = Math.max(1, max - min);
  const pad = 4;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;

  const segments = [];
  let current = [];
  values.forEach((raw, idx) => {
    if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    } else {
      const x =
        values.length <= 1 ? pad + innerW / 2 : pad + (idx / (values.length - 1)) * innerW;
      const y = pad + innerH - ((Number(raw) - min) / range) * innerH;
      current.push({ x, y });
    }
  });
  if (current.length > 0) segments.push(current);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={cn('overflow-visible', className)}
      aria-hidden="true"
    >
      {segments.map((seg, idx) => {
        if (seg.length === 1) {
          return <circle key={idx} cx={seg[0].x} cy={seg[0].y} r={2} fill={color} />;
        }
        const dAttr = seg
          .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
          .join(' ');
        return (
          <path
            key={idx}
            d={dAttr}
            fill="none"
            stroke={color}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
};
