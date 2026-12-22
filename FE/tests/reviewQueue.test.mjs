import assert from 'node:assert/strict';
import test from 'node:test';
import { inReviewGroup, publicationGaps, screeningNote } from '../src/utils/reviewQueue.js';
import { normalizeModerationItem } from '../src/utils/adminHelpers.js';

test('community posts with recipes stay separate from standalone recipes', () => {
  const linked = normalizeModerationItem({ id: 'mod-21', type: 'recipe', title: 'Bún chay', hasRecipeNutrition: true });
  const recipe = normalizeModerationItem({ id: 'r21', type: 'recipe', title: 'Bún chay' });
  assert.equal(inReviewGroup(linked, 'community'), true);
  assert.equal(inReviewGroup(linked, 'catalog'), false);
  assert.equal(inReviewGroup(recipe, 'catalog'), true);
  assert.equal(inReviewGroup(recipe, 'community'), false);
});

test('only explicit screening signals count as alerts, independent of confidence', () => {
  for (const flagReason of [null, 'Yêu cầu sửa ảnh', 'Sàng lọc tự động: chưa thấy dấu hiệu bất thường.']) {
    assert.equal(inReviewGroup({flagReason, aiScore: 95}, 'attention'), false);
  }
  const item = { flagReason: 'Sàng lọc tự động: nhiều liên kết ngoài.' };
  assert.equal(screeningNote(item), 'nhiều liên kết ngoài.');
  assert.ok(inReviewGroup(item, 'attention'));
});

test('publishing requires recipe detail with servings, instructions, energy and ingredients', () => {
  const full = { servings: 1, instructions: 'Luộc chín', ingredients: [{ingredientId: 8}], kcalPerServing: 50 };
  assert.deepEqual(publicationGaps(full), []);
  assert.deepEqual(publicationGaps({ ...full, instructions: ' ', servings: 0 }), ['hướng dẫn', 'khẩu phần']);
  assert.deepEqual(publicationGaps({ ...full, ingredients: [], kcalPerServing: 0 }), ['nguyên liệu', 'năng lượng']);
});
