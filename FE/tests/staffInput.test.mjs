import test from 'node:test';
import assert from 'node:assert/strict';
import { decimal, staffSearch } from '../src/utils/staffInput.js';

test('Staff search handles Vietnamese, mixed fields and reordered terms', () => {
  assert.ok(staffSearch('  chay DAU  hu ')(5, 'Đậu hũ', 'Bếp chay'));
  assert.ok(staffSearch('ĐẬU')(5, 'đậu'));
  assert.ok(!staffSearch('đậu kho')(5, 'Đậu hũ'));
  assert.ok(staffSearch(' ')(5, null));
});

test('Hash matches a complete numeric record id', () => {
  assert.ok(staffSearch('#12 dau')(12, 'Đậu'));
  assert.ok(!staffSearch('#12')(123, '12'));
});

test('Decimal fields accept both separators, keeping missing data distinct from zero', () => {
  for (const value of ['12,5', '12.5', 12.5]) assert.equal(decimal(value), 12.5);
  assert.equal(decimal('0'), 0);
  assert.equal(decimal(',5'), 0.5);
  for (const value of [null, undefined, '', ' ', '1e3', '1,2.3', '-1', '2g', '0x10']) {
    assert.ok(Number.isNaN(decimal(value)));
  }
});

test('Allergen search matches the Vietnamese profile labels and original names', async () => {
  const { allergyLabel } = await import('../src/utils/allergyLabel.js');
  const soy = { id: 1, name: 'Soy' };
  assert.ok(staffSearch('dau nanh')(soy.id, soy.name, allergyLabel(soy)));
  assert.equal(allergyLabel({name: 'Peanut'}), 'Đậu phộng (lạc)');
  assert.equal(allergyLabel({name: 'Other'}), 'Other');
});
