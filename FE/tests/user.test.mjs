import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from '../src/user/api.js';
import { amount, listOf, publishedRecipes, safeImage, userError, validatePhoto } from '../src/user/data.js';

test('random picks can only use visible catalog entries carrying a real id', () => {
  const approved = { id: 'r4', title: 'Canh nấm', status: 'Published' };
  assert.deepEqual(publishedRecipes({ items: [
    approved, { id: 'r1', title: 'Đậu hũ', status: 'draft' },
    { id: 'r2', title: 'Món (demo)', status: 'published' }, { title: 'Thiếu ID' },
  ] }), [approved]);
});

test('missing nutrients stay unknown; zero remains zero; portions scale', () => {
  assert.equal(amount(null), '—'); assert.equal(amount(undefined), '—');
  assert.equal(amount(0), '0'); assert.equal(amount(20, 2), '40');
  assert.deepEqual(listOf({ items: [1] }), [1]); assert.deepEqual(listOf(null), []);
});
test('images reject executable schemes and preserve relative upload paths', () => {
  assert.equal(safeImage('javascript:alert(1)'), undefined);
  assert.equal(safeImage('data:text/html,unsafe'), undefined);
  assert.equal(safeImage('/uploads/meal.jpg'), 'https://veggieai-api.onrender.com/uploads/meal.jpg');
});
test('photo validation enforces type and 8 MB before upload', () => {
  assert.equal(validatePhoto({ type: 'image/png', size: 8 * 1024 * 1024 }), '');
  assert.ok(validatePhoto({ type: 'image/png', size: 8 * 1024 * 1024 + 1 }));
  assert.ok(validatePhoto({ type: 'text/html', size: 1 }));
});
test('HTTP failures remain failures and session expires only on 401', async () => {
  let token = 'test-token'; let expired = 0;
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem: key => key === 'token' ? token : null,
    removeItem: key => { if (key === 'token') token = null; },
  }});
  const originalFetch = globalThis.fetch; const originalWindow = globalThis.window;
  globalThis.window = { dispatchEvent: () => expired++ };
  try {
    globalThis.fetch = async (url, options) => { assert.equal(options.headers['Content-Type'], undefined); assert.equal(options.headers.Authorization, 'Bearer test-token'); return new Response(JSON.stringify({ success: true, data: [1] }), { headers: { 'content-type': 'application/json' } }); };
    assert.deepEqual(await request('/Recipes'), [1]);
    globalThis.fetch = async () => new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
    await assert.rejects(request('/missing'), e => e.status === 404);
    assert.equal(expired, 0);
    globalThis.fetch = async () => new Response(JSON.stringify({message:'Vui lòng chờ 60 giây.',errors:['TOO_MANY_REQUESTS','retryAfterSeconds=60']}), { status:429,headers:{'content-type':'application/json','Retry-After':'60'} });
    await assert.rejects(request('/Auth/resend-code'), e => e.status===429 && e.retryAfterSeconds===60 && e.message==='Vui lòng chờ 60 giây.');
    globalThis.fetch = async () => new Response('', { status: 401 });
    await assert.rejects(request('/private'), e => e.status === 401);
    assert.equal(expired, 1); assert.equal(token, null);
    globalThis.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await request('/delete', undefined, 'DELETE'), null);
    assert.match(userError({ status: 404 }), /chưa sẵn sàng/);
  } finally { globalThis.fetch = originalFetch; globalThis.window = originalWindow; if(storage) Object.defineProperty(globalThis, 'localStorage', storage); else delete globalThis.localStorage; }
});
import { pendingVerification, secondsUntil, readPending, PENDING_KEY } from '../src/user/otp.js';
test('OTP deadlines use backend values, preserve zero cooldown, and survive refresh', () => {
  const pending = pendingVerification({ email:'Test@Example.com', expiresInSeconds:120, resendAfterSeconds:0, codeSent:false }, 'ignored', 1000);
  assert.equal(pending.email,'test@example.com'); assert.equal(secondsUntil(pending.expiresAt,1000),120); assert.equal(secondsUntil(pending.resendAt,1000),0); assert.equal(secondsUntil(pending.expiresAt,121001),0);
  assert.deepEqual(readPending({getItem:key => key === PENDING_KEY ? JSON.stringify(pending) : null}),pending);
  assert.equal(readPending({getItem:()=>'broken'}),null);
  assert.equal(pendingVerification({}, 'test@example.com',1000).expiresAt,null);
});
import { isTestContent } from '../src/user/data.js';
test('explicit test markers are excluded without hiding ordinary recipes',()=>{
 assert.equal(isTestContent({title:'Bún trộn tempeh (dummy)'}),true);
 assert.equal(isTestContent({mediaUrl:'/uploads/videos/dummy-pho.mp4'}),true);
 assert.equal(isTestContent({title:'Món chay cho bữa tối'}),false);
});
import { isUnavailableChat, splitRecipeInstructions } from '../src/user/data.js';
test('backend busy fallback is not treated as a successful AI answer',()=>{
 assert.equal(isUnavailableChat('Xin lỗi, trợ lý AI đang bận. Bạn vui lòng thử lại sau ít phút.'),true);
 assert.equal(isUnavailableChat('Bạn có thể nấu canh đậu hũ.'),false);
});
test('splitRecipeInstructions extracts YouTube reference videos cleanly from cooking steps', () => {
  const sample = '1. Luộc đậu.\n2. Rang tỏi.\n\nVideo tham khảo:\n- Garlic Edamame: https://www.youtube.com/watch?v=LCMGMp5OE8o\n- Quick Short: https://www.youtube.com/shorts/cdfwhprqcoA';
  const parsed = splitRecipeInstructions(sample);
  assert.equal(parsed.steps, '1. Luộc đậu.\n2. Rang tỏi.');
  assert.equal(parsed.videos.length, 2);
  assert.equal(parsed.videos[0].youtubeId, 'LCMGMp5OE8o');
  assert.equal(parsed.videos[0].title, 'Garlic Edamame');
  assert.equal(parsed.videos[1].youtubeId, 'cdfwhprqcoA');
});
