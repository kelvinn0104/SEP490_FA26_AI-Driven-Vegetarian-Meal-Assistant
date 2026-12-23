import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dailyStats, aiOutcomes } from '../src/utils/adminMetrics.js';

const days = [
  { date: '2026-01-01', activeUsers: 4, queries: 0 },
  { date: '2025-12-31', activeUsers: 7, queries: 0 },
];
test('daily activity averages distinct counts by day and preserves original order', () => {
  const stats = dailyStats(days, 'activeUsers', 2);
  assert.deepEqual(stats.values, [7, 4]);
  assert.equal(days[0].activeUsers, 4);
  assert.equal(stats.average, 5.5);
  assert.equal(stats.peak, 7);
  assert.equal(stats.max, 8);
});
test('zero usage is distinct from partial, missing or duplicate days', () => {
  assert.equal(dailyStats(days, 'queries', 2).total, 0);
  assert.equal(dailyStats(days, 'newUsers', 2), null);
  assert.equal(dailyStats(days, 'queries', 7), null);
  for (const change of [{date: days[0].date}, {date:'2025-12-30'}, {queries:-1}, {queries:null}]) {
    assert.equal(dailyStats([days[0], {...days[1], ...change}], 'queries', 2), null);
  }
});
test('AI success rate requires compatible counts and a nonzero denominator', () => {
  assert.deepEqual(aiOutcomes(10, 3), {total:10, passed:7, failed:3, rate:0.7});
  assert.equal(aiOutcomes(0, 0).rate, null);
  assert.equal(aiOutcomes(2, 3), null);
  assert.equal(aiOutcomes(3, null), null);
});
