import { isUnavailableChat } from '../src/user/data.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { apiRequest } from '../src/api/client.js';
import { request } from '../src/user/api.js';
import { displayMessage, requestMessage } from '../src/api/feedback.js';

test('API failures do not expose infrastructure details, SQL or provider text', () => {
  for (const status of [200,400,401,403,404,409,422,429,502,503]) {
    const detail = 'Lỗi NpgsqlException: SELECT users FROM db';
    assert.doesNotMatch(requestMessage(status,{ message:detail, detail, errors:[detail] }),/Npgsql|SELECT/);
  }
  assert.equal(displayMessage('Lỗi System.Exception: password', 'fallback'), 'fallback');
  assert.equal(displayMessage('Đã lưu bản nháp.', ''), 'Đã lưu bản nháp.');
  assert.match(requestMessage(401,null,'/Auth/login'),/mật khẩu/);
  const limit = 'Bạn đã dùng hết 30 lượt quét ảnh của hôm nay. Lượt mới sẽ có vào ngày mai.';
  assert.equal(requestMessage(429,{ message:limit, errors:['SCAN_DAILY_LIMIT'] },'/scans','POST'),limit);
  assert.match(requestMessage(504,null,'/recipes','PUT'),/kiểm tra/);
});

test('both clients reject a false success and unreadable payloads without retrying writes', async t => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{getItem:()=>null}});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;});
  for (const body of ['<html>Bad gateway</html>', '{"success":false,"detail":"SQLSTATE 23505"}']) {
    const fetch = t.mock.method(globalThis, 'fetch', async()=>new Response(body,{headers:{'Content-Type':'application/json'}}));
    for (const call of [()=>apiRequest('/recipes',{method:'POST'}),()=>request('/recipes',{})]) {
      await assert.rejects(call, e=> !/SQLSTATE|gateway|JSON|Unexpected/.test(e.message));
    }
    assert.equal(fetch.mock.callCount(),2);
    fetch.mock.restore();
  }
});

import { settingValue } from '../src/pages/admin/settingRules.js';

test('settings guard thresholds, support Vietnamese decimals and keep unrelated values intact', () => {
  const high = 'moderation.high_risk_threshold';
  const medium = 'moderation.medium_risk_threshold';
  assert.equal(settingValue(high, '0,85', []).value, '0.85');
  assert.ok(settingValue(high, '0.5', []).error);
  assert.ok(settingValue(medium, '0.7', [{key: high, value: '0.65'}]).error);
  assert.ok(settingValue('profile.reminder_days', '2.5', []).error);
  assert.equal(settingValue('youtube.daily_limit_per_user', '10', []).value, '10');
  assert.ok(settingValue('youtube.daily_limit_per_user', '1001', []).error);
  assert.equal(settingValue('custom', '1,2', []).value, '1,2');
});

test('technical replies are hidden while meaningful food advice remains visible', () => {
  assert.equal(isUnavailableChat('System.InvalidOperationException: failed'), true);
  assert.equal(isUnavailableChat('HTTP 502 Bad Gateway'), true);
  assert.equal(isUnavailableChat('Món này có 502 kcal.'), false);
  assert.equal(displayMessage('Đạm trung bình < 80% mục tiêu.', ''), 'Đạm trung bình < 80% mục tiêu.');
});
