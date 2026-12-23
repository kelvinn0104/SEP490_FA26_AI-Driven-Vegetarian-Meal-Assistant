export function dailyStats(rows, key, days) {
  if (!Array.isArray(rows) || rows.length !== days || !days) return null;
  const ordered = [...rows].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const values = ordered.map(row => row[key]);
  if (values.some(n => !Number.isInteger(n) || n < 0)) return null;
  const start = Date.parse(ordered[0].date);
  if (ordered.some((r, i) => Date.parse(r.date) !== start + i * 86400000)) return null;
  const total = values.reduce((sum, n) => sum + n, 0);
  const peak = Math.max(...values);
  const step = Math.max(1, Math.ceil(peak / 4));
  return { ordered, values, peak, max: step * 4, average: total / days, total };
}

export function aiOutcomes(total, failed) {
  if (![total, failed].every(n => Number.isInteger(n) && n >= 0) || failed > total) return null;
  return { total, failed, passed: total - failed, rate: total ? (total - failed) / total : null };
}
