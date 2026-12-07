/**
 * Real file export utilities (CSV with UTF-8 BOM for Excel & HTML/JSON reports)
 * Supports BOTH legacy positional signatures AND { key, label } column-config signatures.
 */

function triggerBrowserDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveCellValue(row, col, colIndex) {
  if (Array.isArray(row)) {
    return row[colIndex];
  }
  if (row && typeof row === 'object') {
    if (typeof col === 'object' && col !== null) {
      if (typeof col.accessor === 'function') return col.accessor(row);
      const raw = row[col.key];
      return typeof col.format === 'function' ? col.format(raw, row) : raw;
    }
    return row[col];
  }
  return '';
}

function normalizeColumnsAndRows(headersOrColumns, rows = []) {
  const cols = Array.isArray(headersOrColumns) ? headersOrColumns : [];
  const headerLabels = cols.map((c) => (typeof c === 'object' && c !== null ? c.label ?? c.key ?? '' : String(c ?? '')));
  const matrixRows = (Array.isArray(rows) ? rows : []).map((row) =>
    cols.map((col, idx) => resolveCellValue(row, col, idx))
  );
  return { headerLabels, matrixRows };
}

/**
 * Export CSV with UTF-8 BOM.
 * Supports:
 * 1) exportToCsv(filename, ['Col A', 'Col B'], [[1, 2], [3, 4]])
 * 2) exportToCsv(filename, [{ key: 'a', label: 'Col A' }], [{ a: 1 }])
 */
export function exportToCsv(filename, headers, rows = []) {
  const escapeCell = (val) => {
    let str = val === null || val === undefined ? '' : String(val);
    if (/^[=+\-@\t\r]/.test(str) || /^[=+\-@\t\r]/.test(str.trimStart())) {
      str = `'${str}`;
    }
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const { headerLabels, matrixRows } = normalizeColumnsAndRows(headers, rows);

  const lines = [
    headerLabels.map(escapeCell).join(','),
    ...matrixRows.map((row) => row.map(escapeCell).join(',')),
  ];

  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const safeName = String(filename || 'veggieai-export');
  triggerBrowserDownload(blob, safeName.endsWith('.csv') ? safeName : `${safeName}.csv`);
}

export function exportToJson(filename, data) {
  const jsonContent = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8;' });
  const safeName = String(filename || 'veggieai-export');
  triggerBrowserDownload(blob, safeName.endsWith('.json') ? safeName : `${safeName}.json`);
}

/**
 * Export printable Botanical HTML Report.
 * Supports BOTH:
 * 1) Config object: exportToHtmlReport({ filenamePrefix, title, subtitle, summaryMetrics, columns, rows })
 * 2) Positional: exportToHtmlReport(filename, title, summaryItems, headers, rows)
 */
export function exportToHtmlReport(
  filenameOrConfig,
  titleArg,
  summaryItemsArg = [],
  headersArg = [],
  rowsArg = []
) {
  const isConfig =
    filenameOrConfig &&
    typeof filenameOrConfig === 'object' &&
    !Array.isArray(filenameOrConfig);

  const filename = isConfig
    ? filenameOrConfig.filename || filenameOrConfig.filenamePrefix || 'veggieai-report'
    : filenameOrConfig || 'veggieai-report';
  const title = isConfig ? filenameOrConfig.title || 'Báo cáo VeggieAI' : titleArg || 'Báo cáo VeggieAI';
  const subtitle = isConfig ? filenameOrConfig.subtitle || '' : '';
  const summaryItems = isConfig
    ? filenameOrConfig.summaryMetrics || filenameOrConfig.summaryItems || []
    : summaryItemsArg;
  const rawColumns = isConfig ? filenameOrConfig.columns || filenameOrConfig.headers || [] : headersArg;
  const rawRows = isConfig ? filenameOrConfig.rows || [] : rowsArg;

  const { headerLabels, matrixRows } = normalizeColumnsAndRows(rawColumns, rawRows);
  const generatedAt = new Date().toLocaleString('vi-VN');

  const summaryHtml = (Array.isArray(summaryItems) ? summaryItems : [])
    .map(
      (s) =>
        `<div class="kpi">
          <div class="kpi-label">${escapeHtml(s.label)}</div>
          <div class="kpi-value">${escapeHtml(s.value)}</div>
        </div>`
    )
    .join('');

  const thHtml = headerLabels.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const trHtml = matrixRows
    .map(
      (r) =>
        `<tr>${r.map((cell) => `<td>${escapeHtml(cell ?? '')}</td>`).join('')}</tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: 'Be Vietnam Pro', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; padding: 36px; color: #203b2c; background: #f6f4ed; max-width: 1120px; margin: 0 auto; }
    .sheet { background: #fffefa; border: 1px solid #dde4d5; border-radius: 20px; padding: 32px; }
    .eyebrow { font-size: 11px; text-transform: uppercase; letter-spacing: 0.14em; color: #2b543c; font-weight: 700; margin-bottom: 6px; }
    h1 { color: #203b2c; margin: 0 0 6px; font-size: 24px; }
    .meta { color: #616d5e; font-size: 13px; margin: 0 0 22px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 12px; margin: 20px 0 26px; }
    .kpi { padding: 14px 16px; border: 1px solid #dde4d5; border-radius: 14px; background: #eff3e8; }
    .kpi-label { font-size: 11px; color: #616d5e; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600; }
    .kpi-value { font-size: 22px; font-weight: 700; color: #2b543c; margin-top: 6px; font-variant-numeric: tabular-nums; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { padding: 10px 12px; border-bottom: 2px solid #2b543c; background: #eff3e8; text-align: left; font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #203b2c; }
    td { padding: 10px 12px; border-bottom: 1px solid #dde4d5; font-size: 13px; color: #203b2c; }
    tr:hover td { background: #f6f4ed; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="eyebrow">VeggieAI • Báo cáo Vận hành</div>
    <h1>${escapeHtml(title)}</h1>
    <p class="meta">${subtitle ? `${escapeHtml(subtitle)} • ` : ''}Xuất từ hệ thống lúc: ${escapeHtml(generatedAt)}</p>
    ${summaryHtml ? `<div class="kpis">${summaryHtml}</div>` : ''}
    ${
      headerLabels.length > 0
        ? `<table><thead><tr>${thHtml}</tr></thead><tbody>${trHtml || `<tr><td colspan="${headerLabels.length}">Không có bản ghi chi tiết</td></tr>`}</tbody></table>`
        : ''
    }
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const safeName = String(filename);
  triggerBrowserDownload(blob, safeName.endsWith('.html') ? safeName : `${safeName}.html`);
}
