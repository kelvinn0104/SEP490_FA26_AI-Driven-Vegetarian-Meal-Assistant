import test from 'node:test';
import assert from 'node:assert/strict';
import { youtubeId, videoUrl, clock, scanChoices, photoError, chatError, spokenText } from '../src/screens/ai/chatMedia.mjs';

test('Video YouTube trong câu, Shorts, liên kết rút gọn và mốc thời gian', () => {
  const id = 'abcDEF01_-2';
  for (const path of ['youtu.be/', 'youtube.com/watch?list=X&v=', 'm.youtube.com/shorts/', 'youtube-nocookie.com/embed/', 'youtube.com/live/']) {
    assert.equal(youtubeId('Tóm tắt https://' + path + id + '&t=90'), id);
  }
  assert.equal(youtubeId('https://notyoutube.com/watch?v=' + id), undefined);
  assert.equal(youtubeId('https://youtu.be/' + id + '3'), undefined);
  assert.equal(videoUrl(id, 90), 'https://www.youtube.com/watch?v=' + id + '&t=90s');
  assert.equal(videoUrl('javascript:'), '');
  assert.equal(clock(0), '0:00');
  assert.equal(clock(3601), '1:00:01');
  assert.equal(clock(null), '');
});
test('Ảnh quét chỉ chọn nguyên liệu hợp lệ, bỏ trùng và cảnh báo', () => {
  const one = { ingredientId: 1, nameVi: 'Đậu hũ' };
  assert.deepEqual(scanChoices({ detectedItems: [one, one, null, { ingredientId: null },
    { ...one, ingredientId: 4, freshness: 'spoiled' }, { ...one, ingredientId: 2, isVegetarian: false }] }), [one]);
  assert.deepEqual(scanChoices(null), []);
  assert.ok(photoError({ uri: 'x', mimeType: 'video/mp4' }));
  assert.ok(photoError({ uri: 'x', fileSize: 8388609 }));
  assert.equal(photoError({ uri: 'content://photo', mimeType: 'image/jpeg', fileSize: 8388608 }), '');
});
test('Không hiện thông báo nội bộ và tôn trọng Retry-After', () => {
  assert.ok(!chatError(new Error('Unsupported FormDataPart')).includes('FormDataPart'));
  assert.match(chatError({ status: 429, retryAfterSeconds: 7 }), /7 giây/);
});

test('Đọc nội dung món và đơn vị, bỏ liên kết và trích dẫn', () => {
  assert.equal(spokenText('**[Đậu hũ](https://example.org)** 100g [1] 80 kcal'), 'Đậu hũ 100 gam 80 ki lô ca lo');
});
test('Phân biệt hạn mức quét và hỏi với giới hạn tốc độ', () => {
  const quota = code => chatError({ status: 429, retryAfterSeconds: 5, data: { errors: [code] } });
  assert.match(quota('SCAN_DAILY_LIMIT'), /hết lượt quét ảnh/);
  assert.match(quota('CHAT_DAILY_LIMIT'), /hết lượt hỏi/);
});
test('Bỏ ảnh rỗng và kết quả quét thiếu tên hoặc mã', () => {
  assert.ok(photoError({ uri: 'content://photo', fileSize: 0 }));
  assert.deepEqual(scanChoices({ detectedItems: [{ ingredientId: 0, name: 'A' }, { ingredientId: 2, nameVi: ' ' }] }), []);
});
