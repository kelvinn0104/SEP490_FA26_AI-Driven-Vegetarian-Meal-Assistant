import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { Shapes } from 'lucide-react';
import { transform } from 'esbuild';
import {
  API_BASE_URL as DIRECT_API_BASE_URL,
  recipeImageUrl as directRecipeImageUrl,
} from '../src/api/client.js';
import {
  buildFallbackChartSeries,
  getAvatarInitials,
  isCustomAvatarUrl,
  normalizeModerationItem,
  parseUtcVnDateTimeToLocalInput,
  parseVnDateTimeToLocalInput,
  toVnDateKey,
} from '../src/utils/adminHelpers.js';
import { exportToCsv, exportToHtmlReport } from '../src/utils/exportUtils.js';

async function loadClientModule() {
  return import('../src/api/client.js');
}

async function loadAdminPrimitives() {
  const sourceUrl = new URL('../src/components/admin/AdminPrimitives.jsx', import.meta.url);
  const raw = await readFile(sourceUrl, 'utf8');
  const { code } = await transform(raw, { loader: 'jsx', format: 'esm' });
  const clientUrl = new URL('../src/api/client.js', import.meta.url).href;
  const helpersUrl = new URL('../src/utils/adminHelpers.js', import.meta.url).href;
  const lucideUrl = new URL('../node_modules/lucide-react/dist/esm/lucide-react.js', import.meta.url).href;
  const reactUrl = new URL('../node_modules/react/index.js', import.meta.url).href;
  const patched = code
    .replaceAll('"../../api/client"', JSON.stringify(clientUrl))
    .replaceAll('"../../utils/adminHelpers"', JSON.stringify(helpersUrl))
    .replaceAll('"lucide-react"', JSON.stringify(lucideUrl))
    .replaceAll('"react"', JSON.stringify(reactUrl));
  return import('data:text/javascript;base64,' + Buffer.from(patched).toString('base64'));
}

test('getAvatarInitials strips parenthetical roles and titles with Unicode support', () => {
  assert.equal(getAvatarInitials('Linh Nguyen (Admin)'), 'LN');
  assert.equal(getAvatarInitials('Dr. Thao Nutrition'), 'TN');
  assert.equal(getAvatarInitials('Trần Gia Bảo'), 'TB');
  assert.equal(getAvatarInitials('Admin'), 'AD');
  assert.equal(getAvatarInitials(''), 'VA');
  assert.equal(getAvatarInitials(null), 'VA');
  assert.equal(getAvatarInitials('   '), 'VA');
  assert.equal(getAvatarInitials('(Mod)'), 'VA');
  assert.equal(getAvatarInitials('Nguyễn Thị Minh (Mod)'), 'NM');
});

test('isCustomAvatarUrl rejects generated avatar placeholders unless hasCustomAvatar is true', () => {
  assert.equal(isCustomAvatarUrl(null), false);
  assert.equal(isCustomAvatarUrl({}), false);
  assert.equal(
    isCustomAvatarUrl({
      avatar: 'https://ui-avatars.com/api/?name=Linh+Nguyen+(Admin)',
    }),
    false,
  );
  assert.equal(
    isCustomAvatarUrl({
      avatar: 'https://api.dicebear.com/7.x/initials/svg?seed=Mod',
    }),
    false,
  );
  assert.equal(
    isCustomAvatarUrl({
      avatar: 'https://ui-avatars.com/api/?name=Custom',
      hasCustomAvatar: true,
    }),
    true,
  );
  assert.equal(
    isCustomAvatarUrl({
      avatar: '/uploads/avatars/linh.png',
      hasCustomAvatar: false,
    }),
    true,
  );
  assert.equal(
    isCustomAvatarUrl({
      avatarUrl: 'https://cdn.example.com/photos/user-1.jpg',
    }),
    true,
  );
});

test('normalizeModerationItem strips bogus fallback nutrition on blogs and violation reports', () => {
  const blogPost = normalizeModerationItem({
    id: 'mod-18',
    type: 'recipe',
    category: 'Blog Chia sẻ',
    title: 'Kinh nghiệm ăn chay 30 ngày cho người mới',
    calories: 320,
    protein: '16.5g',
    carbs: '45.0g',
    fat: '8.0g',
  });
  assert.equal(blogPost.type, 'blog');
  assert.equal(blogPost.isBlog, true);
  assert.equal(blogPost.isUnlinkedRecipe, false);
  assert.equal(blogPost.hasValidNutrition, false);
  assert.equal(blogPost.calories, 0);
  assert.equal(blogPost.protein, '');
  assert.equal(blogPost.carbs, '');
  assert.equal(blogPost.fat, '');

  const communityHistoryPost = normalizeModerationItem({
    id: 'mod-24',
    type: 'recipe',
    category: 'Bài viết Cộng đồng',
    title: 'Chia sẻ thực đơn tiết kiệm',
    calories: 320,
    protein: '16.5g',
    carbs: '45.0g',
    fat: '8.0g',
  });
  assert.equal(communityHistoryPost.type, 'blog');
  assert.equal(communityHistoryPost.hasValidNutrition, false);
  assert.equal(communityHistoryPost.calories, 0);

  const reportItem = normalizeModerationItem({
    id: 'mod-99',
    type: 'recipe',
    category: 'Bài viết Cộng đồng',
    title: 'Báo cáo vi phạm spam quảng cáo',
    calories: 320,
    protein: '16.5g',
    carbs: '45.0g',
    fat: '8.0g',
  });
  assert.equal(reportItem.type, 'report');
  assert.equal(reportItem.isReport, true);
  assert.equal(reportItem.hasValidNutrition, false);
  assert.equal(reportItem.calories, 0);
});

test('normalizeModerationItem preserves valid nutrition on real and unlinked recipes', () => {
  const unlinkedRecipe = normalizeModerationItem({
    id: 'r35',
    type: 'recipe',
    category: 'Món chính',
    title: 'Đậu hũ sốt nấm đông cô',
    calories: 245,
    protein: '14.2g',
    carbs: '18.0g',
    fat: '11.5g',
  });
  assert.equal(unlinkedRecipe.type, 'recipe');
  assert.equal(unlinkedRecipe.isRecipe, true);
  assert.equal(unlinkedRecipe.isUnlinkedRecipe, true);
  assert.equal(unlinkedRecipe.hasValidNutrition, true);
  assert.equal(unlinkedRecipe.calories, 245);
  assert.equal(unlinkedRecipe.protein, '14.2g');

  const linkedRecipePost = normalizeModerationItem({
    id: 'mod-42',
    type: 'recipe',
    category: 'Món nước',
    title: 'Phở chay nấm hương',
    calories: 410,
    protein: '18.0g',
    carbs: '62.0g',
    fat: '9.0g',
  });
  assert.equal(linkedRecipePost.type, 'recipe');
  assert.equal(linkedRecipePost.isUnlinkedRecipe, false);
  assert.equal(linkedRecipePost.hasValidNutrition, true);
  assert.equal(linkedRecipePost.calories, 410);
});

test('toVnDateKey converts UTC timestamps to Asia/Ho_Chi_Minh (UTC+7) and validates calendar bounds', () => {
  assert.equal(toVnDateKey('2026-12-07 18:30'), '2026-12-08');
  assert.equal(toVnDateKey('2026-12-07 16:59:59'), '2026-12-07');
  assert.equal(toVnDateKey('2026-12-07T17:00:00Z'), '2026-12-08');
  assert.equal(toVnDateKey('2026-11-05'), '2026-11-05');
  assert.equal(toVnDateKey('07/12/2026 18:30'), '2026-12-08');
  assert.equal(toVnDateKey('07/12/2026'), '2026-12-07');
  assert.equal(toVnDateKey('2026-02-30 12:00'), null);
  assert.equal(toVnDateKey('2026-13-45'), null);
  assert.equal(toVnDateKey('31/04/2026 10:00'), null);
  assert.equal(toVnDateKey(''), null);
  assert.equal(toVnDateKey('not-a-date'), null);
});

test('buildFallbackChartSeries generates contiguous UTC+7 days, buckets activity, and marks peak', () => {
  const realDateNow = Date.now;
  // 2026-12-07 18:30 UTC -> 2026-12-08 01:30 UTC+7
  Date.now = () => Date.UTC(2026, 11, 7, 18, 30, 0);
  try {
    const series = buildFallbackChartSeries(7, {
      users: [
        { joinedDate: '2026-12-06' },
        { createdAt: '2026-12-07 18:00' }, // -> 2026-12-08
        { createdAt: '2026-12-07 19:00' }, // -> 2026-12-08
      ],
      recipes: [
        { publishedAt: '2026-12-05 10:00' }, // -> 2026-12-05
        { createdAt: '2026-12-08 02:00' }, // -> 2026-12-08
      ],
      logs: [
        { createdAt: '2026-12-08 03:00', logType: 'AI_MACRO', action: 'AI parse' }, // -> 2026-12-08
        { createdAt: '2026-12-06 04:00', logType: 'AUTH', action: 'Login' }, // -> 2026-12-06
      ],
    });

    assert.equal(series.length, 7);
    assert.deepEqual(
      series.map((d) => d.date),
      [
        '2026-12-02',
        '2026-12-03',
        '2026-12-04',
        '2026-12-05',
        '2026-12-06',
        '2026-12-07',
        '2026-12-08',
      ],
    );

    const dec05 = series.find((d) => d.date === '2026-12-05');
    assert.equal(dec05.recipes, 1);
    assert.equal(dec05.isPeak, false);

    const dec06 = series.find((d) => d.date === '2026-12-06');
    assert.equal(dec06.newUsers, 1);
    assert.equal(dec06.activityCount, 1);
    assert.equal(dec06.queries, 0);
    assert.equal(dec06.isPeak, false);

    const dec08 = series.find((d) => d.date === '2026-12-08');
    assert.equal(dec08.day, '08/12');
    assert.equal(dec08.newUsers, 2);
    assert.equal(dec08.recipes, 1);
    assert.equal(dec08.activityCount, 1);
    assert.equal(dec08.queries, 1);
    assert.equal(dec08.isPeak, true);

    const emptySeries = buildFallbackChartSeries(7, {});
    assert.equal(emptySeries.some((d) => d.isPeak), false);
  } finally {
    Date.now = realDateNow;
  }
});

test('parseVnDateTimeToLocalInput formats Vietnamese display and ISO datetimes for datetime-local', () => {
  assert.equal(parseVnDateTimeToLocalInput('07/12/2026 14:30'), '2026-12-07T14:30');
  assert.equal(parseVnDateTimeToLocalInput('2026-12-07 09:05'), '2026-12-07T09:05');
  assert.equal(parseVnDateTimeToLocalInput('2026-12-07T14:30:00'), '2026-12-07T14:30');
  assert.equal(parseVnDateTimeToLocalInput(''), '');
  assert.equal(parseVnDateTimeToLocalInput('invalid'), '');
});

test('parseUtcVnDateTimeToLocalInput converts UTC dd/MM/yyyy HH:mm to local datetime-local format', () => {
  const converted = parseUtcVnDateTimeToLocalInput('08/12/2026 06:00');
  assert.match(converted, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  const expectedDate = new Date(Date.UTC(2026, 11, 8, 6, 0, 0));
  const expected = `${expectedDate.getFullYear()}-${String(expectedDate.getMonth() + 1).padStart(2, '0')}-${String(expectedDate.getDate()).padStart(2, '0')}T${String(expectedDate.getHours()).padStart(2, '0')}:${String(expectedDate.getMinutes()).padStart(2, '0')}`;
  assert.equal(converted, expected);
  assert.equal(parseUtcVnDateTimeToLocalInput('30/02/2026 06:00'), '');
  assert.equal(parseUtcVnDateTimeToLocalInput(''), '');
});

test('exportToCsv and exportToHtmlReport support both column-config and legacy positional args', async () => {
  const originalDocument = globalThis.document;
  const originalUrl = globalThis.URL;
  const originalSetTimeout = globalThis.setTimeout;

  const downloads = [];
  let revokedCount = 0;

  globalThis.URL = {
    createObjectURL: (blob) => {
      downloads.push({ blob, filename: null });
      return 'blob:mock-url';
    },
    revokeObjectURL: () => {
      revokedCount += 1;
    },
  };
  globalThis.document = {
    body: {
      appendChild: () => {},
      removeChild: () => {},
    },
    createElement: () => {
      const attrs = {};
      return {
        href: '',
        setAttribute: (k, v) => {
          attrs[k] = v;
        },
        click: () => {
          downloads[downloads.length - 1].filename = attrs.download;
        },
      };
    },
  };
  globalThis.setTimeout = (fn) => {
    fn();
    return 0;
  };

  try {
    // 1) Column-config CSV
    exportToCsv(
      'users-report',
      [
        { key: 'name', label: 'Họ tên' },
        { key: 'kcal', label: 'Năng lượng', format: (v) => `${v} kcal` },
        { key: 'note', label: 'Ghi chú', accessor: (row) => row.meta.note },
      ],
      [{ name: 'Linh, Nguyen', kcal: 420, meta: { note: 'Say "hi"' } }],
    );

    assert.equal(downloads.length, 1);
    assert.equal(downloads[0].filename, 'users-report.csv');
    const configCsv = Buffer.from(await downloads[0].blob.arrayBuffer()).toString('utf8');
    assert.equal(
      configCsv,
      '\uFEFFHọ tên,Năng lượng,Ghi chú\r\n"Linh, Nguyen",420 kcal,"Say ""hi"""',
    );

    // 2) Legacy positional CSV
    exportToCsv('legacy.csv', ['Col A', 'Col B'], [['1', 'Line\nBreak']]);
    assert.equal(downloads.length, 2);
    assert.equal(downloads[1].filename, 'legacy.csv');
    const legacyCsv = Buffer.from(await downloads[1].blob.arrayBuffer()).toString('utf8');
    assert.equal(legacyCsv, '\uFEFFCol A,Col B\r\n1,"Line\nBreak"');

    // 3) Formula-injection neutralization on leading =, +, -, @
    exportToCsv(
      'formula-safe.csv',
      ['Formula', 'Trimmed'],
      [
        ['=SUM(A1:A2)', '+1+1'],
        ['-cmd|calc', '@evil'],
        ['  =HYPERLINK("x")', 'safe'],
      ],
    );
    assert.equal(downloads.length, 3);
    const formulaCsv = Buffer.from(await downloads[2].blob.arrayBuffer()).toString('utf8');
    assert.equal(
      formulaCsv,
      "\uFEFFFormula,Trimmed\r\n'=SUM(A1:A2),'+1+1\r\n'-cmd|calc,'@evil\r\n\"'  =HYPERLINK(\"\"x\"\")\",safe",
    );

    // 4) Config-object HTML report with XSS escaping
    exportToHtmlReport({
      filenamePrefix: 'dashboard-summary',
      title: 'Báo cáo <Tổng quan>',
      subtitle: 'Kỳ 7 ngày',
      summaryMetrics: [{ label: 'Users', value: 120 }],
      columns: [{ key: 'title', label: 'Tiêu đề' }],
      rows: [{ title: '<script>alert(1)</script>' }],
    });
    assert.equal(downloads.length, 4);
    assert.equal(downloads[3].filename, 'dashboard-summary.html');
    const htmlText = await downloads[3].blob.text();
    assert.match(htmlText, /Báo cáo &lt;Tổng quan&gt;/);
    assert.match(htmlText, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.equal(revokedCount, 4);
  } finally {
    globalThis.document = originalDocument;
    globalThis.URL = originalUrl;
    globalThis.setTimeout = originalSetTimeout;
  }
});

test('apiRequest prefers data.message over string-array errors, sets err.code, and expires session only on non-login 401', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const originalLocalStorage = globalThis.localStorage;
  const originalCustomEvent = globalThis.CustomEvent;

  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };

  const dispatchedEvents = [];
  globalThis.CustomEvent = class CustomEvent {
    constructor(type, init) {
      this.type = type;
      this.detail = init?.detail;
    }
  };
  globalThis.window = {
    location: { origin: 'http://localhost:5173' },
    dispatchEvent: (ev) => dispatchedEvents.push(ev.type),
  };

  try {
    const { apiRequest, recipeImageUrl, setAuthToken, setStoredUser, unwrap } =
      await loadClientModule();

    assert.equal(
      recipeImageUrl('/uploads/recipes/pho.jpg'),
      'https://veggieai-api.onrender.com/uploads/recipes/pho.jpg',
    );
    assert.deepEqual(unwrap({ success: true, data: { ok: 1 } }), { ok: 1 });

    setAuthToken('jwt-token-123');
    setStoredUser({ id: 'u1', role: 'Mod' });

    // 403 with string-array errors + localized message
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: false,
          message: 'Bạn không có quyền thực hiện thao tác này.',
          errors: ['FORBIDDEN'],
        }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      );

    await assert.rejects(
      apiRequest('/logs'),
      (err) =>
        err.status === 403 &&
        err.code === 'FORBIDDEN' &&
        err.message === 'Bạn không có quyền thực hiện thao tác này.',
    );
    assert.equal(dispatchedEvents.length, 0);
    assert.equal(store.get('token'), 'jwt-token-123');

    // 401 on /auth/login should NOT clear storage or emit session-expired
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: false,
          message: 'Sai email hoặc mật khẩu.',
          errors: ['INVALID_CREDENTIALS'],
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      );

    await assert.rejects(
      apiRequest('/auth/login', { method: 'POST', body: '{}' }),
      (err) => err.status === 401 && err.code === 'INVALID_CREDENTIALS',
    );
    assert.equal(dispatchedEvents.length, 0);
    assert.equal(store.get('token'), 'jwt-token-123');

    // 401 on protected endpoint with token MUST clear auth storage & dispatch veggie:session-expired
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          success: false,
          message: 'Phiên đăng nhập đã hết hạn.',
          errors: ['UNAUTHORIZED'],
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      );

    await assert.rejects(
      apiRequest('/users'),
      (err) =>
        err.status === 401 &&
        err.code === 'UNAUTHORIZED' &&
        err.message === 'Phiên đăng nhập đã hết hạn.',
    );
    assert.deepEqual(dispatchedEvents, ['veggie:session-expired']);
    assert.equal(store.has('token'), false);
    assert.equal(store.has('veggie_token'), false);
    assert.equal(store.has('veggie_user'), false);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.window = originalWindow;
    globalThis.localStorage = originalLocalStorage;
    globalThis.CustomEvent = originalCustomEvent;
  }
});

test('client.js imports cleanly in Node and trims blank image paths', () => {
  assert.equal(DIRECT_API_BASE_URL, 'https://veggieai-api.onrender.com/api');
  assert.equal(directRecipeImageUrl('   '), undefined);
  assert.equal(directRecipeImageUrl(''), undefined);
  assert.equal(directRecipeImageUrl('  /uploads/a.png  '), 'https://veggieai-api.onrender.com/uploads/a.png');
});

test('resolveIconElement safely instantiates ForwardRef, Lucide, string, and JSX icons', async () => {
  const { resolveIconElement } = await loadAdminPrimitives();

  const mockForwardRef = {
    $$typeof: Symbol.for('react.forward_ref'),
    render: () => null,
  };
  const fromMock = resolveIconElement(mockForwardRef);
  assert.equal(React.isValidElement(fromMock), true);

  const fromLucide = resolveIconElement(Shapes, 'w-5 h-5');
  assert.equal(React.isValidElement(fromLucide), true);

  const fromString = resolveIconElement('soup_kitchen');
  assert.equal(React.isValidElement(fromString), true);

  const existingEl = React.createElement('span', { className: 'ok' });
  assert.equal(resolveIconElement(existingEl), existingEl);
  assert.equal(resolveIconElement(null), null);
});

test('normalizeModerationItem classifies violation reports prefixed with "Báo cáo" even if BE sends type=blog', () => {
  const reportPost = normalizeModerationItem({
    id: 'mod-8',
    type: 'blog',
    category: 'Blog Chia sẻ',
    title: 'Báo cáo vi phạm: Bình luận nghi vấn quảng cáo sai lệch thực phẩm chức năng',
    calories: 320,
    protein: '16.5g',
    carbs: '45.0g',
    fat: '8.0g',
  });
  assert.equal(reportPost.type, 'report');
  assert.equal(reportPost.isReport, true);
  assert.equal(reportPost.hasValidNutrition, false);
});

test('no leftover material-symbols-outlined raw ligatures exist anywhere in FE/src', () => {
  const srcRoot = path.resolve(import.meta.dirname, '../src');
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(jsx?|css)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        if (text.includes('material-symbols-outlined')) {
          offenders.push(path.relative(srcRoot, full));
        }
      }
    }
  };
  walk(srcRoot);
  assert.deepEqual(offenders, []);
});

test('App.jsx redirects authenticated regular Users away from admin routes to /home instead of /login', () => {
  const appPath = path.resolve(import.meta.dirname, '../src/App.jsx');
  const src = fs.readFileSync(appPath, 'utf8');
  assert.match(src, /if \(!isAdmin && !isMod\)\s*\{\s*(?:window\.history\.replaceState\(\{\},\s*'',\s*'\/home'\);\s*return 'home';|setCurrentScreen\('home'\);)/);
});
