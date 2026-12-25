/**
 * اختبار متصفح للواجهة العامة: وضع العرض (البناء المنشور نفسه)، ثم وضع API مقابل خادم وهمي محلي (test-api.mjs).
 * اختبار وضع API مع الخادم الحقيقي (الصلاحيات والحسابات) موجود في مستودع الخادم الخاص لأنه يحتاج حسابات الاختبار.
 * الجوال محاكاة (390×844 لمس) وليس جهازًا حقيقيًا. يحتاج Microsoft Edge أو Chrome مثبتًا.
 * التشغيل: npm test   (يعيد بناء dist في وضع العرض في النهاية)
 */
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { apiTests } from './test-api.mjs';

const WEB_PORT = 4791;
const WEB = `http://localhost:${WEB_PORT}`;
const results = [];
const errors = [];
const assert = (c, m) => { if (!c) throw new Error(m); };
async function step(name, fn) {
  try { const d = await fn(); results.push({ name, ok: true, detail: d }); console.log(`✓ ${name}${d ? ` — ${d}` : ''}`); }
  catch (e) { results.push({ name, ok: false, detail: e.message.split('\n')[0] }); console.log(`✗ ${name} — ${e.message.split('\n')[0]}`); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ok, what) { for (let i = 0; i < 400; i++) { if (await ok()) return; await sleep(50); } throw new Error('timeout: ' + what); }
async function waitFor(url) { for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).status < 500) return; } catch {} await sleep(1000); } throw new Error('timeout ' + url); }
function serveDist() { const p = spawn(process.execPath, ['scripts/serve.mjs', String(WEB_PORT)], { stdio: 'pipe' }); return p; }
async function launch() { for (const channel of ['msedge', 'chrome']) { try { return await chromium.launch({ channel }); } catch {} } throw new Error('No Edge/Chrome found'); }
async function page(b, { mobile = false, lang = 'ar', width = 390 } = {}) {
  const ctx = await b.newContext(mobile ? { viewport: { width, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1366, height: 860 } });
  await ctx.addInitScript((l) => localStorage.setItem('masar-lang', l), lang);
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${p.url()} :: ${m.text().slice(0, 200)}`); });
  p.on('pageerror', (e) => errors.push(`${p.url()} :: ${e.message}`));
  return p;
}
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

mkdirSync('test-results', { recursive: true });
const b = await launch();
let web;
try {
  /* ---------- 1) وضع العرض ---------- */
  execSync('npm run build', { stdio: 'pipe', env: { ...process.env, MASAR_API_BASE: '', MASAR_PUBLISH: '1' } });
  web = serveDist(); await waitFor(WEB);
  const p = await page(b);
  await step('demo: login shows the demo notice, a real preview and three roles, no password field', async () => {
    await p.goto(WEB);
    await p.getByRole('button', { name: /المالك/ }).waitFor();
    const txt = await p.locator('body').innerText();
    assert(txt.includes('نسخة تجريبية — بيانات مصطنعة'), 'demo notice missing');
    await p.locator('.mini .eq').waitFor();
    assert((await p.locator('.mini .eq').innerText()).includes('3.00'), 'preview not from data');
    assert((await p.locator('.role').count()) === 3, 'roles');
    assert((await p.locator('input[type=password]').count()) === 0, 'password field in demo');
    assert((await p.getAttribute('html', 'dir')) === 'rtl', 'not rtl');
  });
  await step('demo owner: home = 4 KPIs, one cost chart, top 3 tasks; section nav with counts', async () => {
    await p.getByRole('button', { name: /المالك/ }).click();
    await p.waitForURL(/#\/dashboard/);
    assert(await p.locator('.bar-link[aria-current=page]').innerText() === 'الرئيسية', 'active nav');
    const navs = await p.locator('.bar-link').allInnerTexts();
    for (const n of ['الأسطول', 'العقود', 'البلاغات', 'المصاريف', 'التقارير']) assert(navs.some((x) => x.includes(n)), 'nav ' + n);
    assert((await p.locator('.bar-link[href="#/expenses"] .count').innerText()) !== '', 'pending count');
    assert((await p.locator('.kpi').count()) === 4, 'kpis');
    assert((await p.locator('.cost .brk').count()) === 1 && (await p.locator('.cost .brk-row').count()) === 4, 'cost breakdown');
    const bar = await p.locator('.cost .brk-bar i').evaluateAll((els) => els.map((e) => e.className));
    assert(bar.length >= 2 && bar.every((c) => /^c-(rent|fuel|repair|other)$/.test(c)), 'bar must hold cost categories only: ' + bar);
    const eq = (await p.locator('.cost .brk-net bdi').allInnerTexts()).map((x) => Number(x.replace('−', '-').replace(/,/g, '')));
    assert(eq.length === 3 && eq[1] < 0 && Math.abs(eq[0] + eq[1] - eq[2]) < 0.01, 'total - settlements = net: ' + eq);
    const n = (x) => Number(x.replace(/[^\d.]/g, ''));
    const kv = (await p.locator('.kpi:not(.k-money) .kpi-v').allInnerTexts()).map(n);
    const foot = await p.locator('.kfoot').innerText();
    assert(foot.includes('المجموع 8 سيارات') && kv.reduce((a, b) => a + b, 0) + 1 === 8 && foot.includes('1 بانتظار الاستلام'), 'fleet states must add up to 8: ' + foot);
    await p.locator('.cost .seg button', { hasText: 'حسب السيارة' }).click();
    const rows = (await p.locator('.cost .brk-row .brk-v').allInnerTexts()).map(n); const net = n(await p.locator('.k-money bdi').innerText());
    assert(Math.abs(rows.reduce((a, b) => a + b, 0) - net) < 0.01, 'by-vehicle rows do not add up to net');
    const tk = await p.locator('.tasks li').count();
    assert(tk >= 1 && tk <= 3, 'tasks ' + tk);
    assert((await p.locator('.vrow, .fmap, .vlist').count()) === 0, 'no fleet list or map on home');
    assert((await p.locator('.demo-tag').first().innerText()).includes('بيانات مصطنعة'), 'demo tag');
    await p.locator('.kpi.st-working').click(); await p.waitForURL(/#\/vehicles\?status=working/); await p.locator('.vrow:not(.vhead)').first().waitFor();
    const st = await p.locator('.vrow:not(.vhead) .v-state').allInnerTexts();
    assert(st.length > 0 && st.every((x) => !/متوقفة|متاحة|بانتظار/.test(x)), 'working filter ' + st.join('|'));
    return `${tk} tasks; KPI opens ${st.length} working cars`;
  });
  await step('demo owner fleet: search, filter, sort, list/map toggle, quick summary', async () => {
    await p.goto(WEB + '/#/vehicles'); await p.locator('.vrow').first().waitFor();
    const rows = () => p.locator('.vrow:not(.vhead)');
    const all = await rows().count();
    await p.locator('.f-search input').fill('متوسطة');
    const ys = await rows().allInnerTexts();
    assert(ys.length > 0 && ys.length < all && ys.every((x) => x.includes('متوسطة')), 'search ' + ys.length);
    await p.locator('.f-search input').fill('');
    await p.locator('.flt.st-stopped').click();
    const st = await rows().count();
    assert(st > 0 && st < all, 'filter');
    await p.locator('.filters button', { hasText: 'الكل' }).click();
    await p.locator('.sort select').selectOption('cost');
    const costs = (await p.locator('.vrow:not(.vhead) .v-cost b').allInnerTexts()).map((x) => Number(x.replace(/,/g, '')));
    assert(costs.every((c, i) => i === 0 || costs[i - 1] >= c), 'sort ' + costs.join(','));
    await p.locator('.sort select').selectOption('code');
    assert((await p.locator('.fmap').count()) === 0, 'map shown with list');
    await p.locator('.view-toggle button', { hasText: 'خريطة' }).click();
    await p.locator('.fmap').waitFor();
    assert((await p.locator('.vlist').count()) === 0, 'list shown with map');
    assert((await p.locator('.pin').count()) === all, 'pins');
    assert((await p.locator('.fmap figcaption').innerText()).includes('ليس موقعًا حيًا'), 'demo map label');
    await p.locator('.pin').first().click();
    await p.locator('.drawer .q-num').waitFor();
    assert((await p.locator('.drawer').innerText()).includes('الملف الكامل'), 'quick summary');
    await p.keyboard.press('Escape'); await sleep(300);
    await p.locator('.view-toggle button', { hasText: 'قائمة' }).click();
    // Escape يغلق الملخص حتى لو ضُغط قبل وصول التركيز إليه
    await p.evaluate(() => new MutationObserver((_, o) => { if (document.querySelector('.drawer-wrap')) { o.disconnect(); (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } }).observe(document.body, { childList: true }));
    await rows().first().locator('.v-id').click(); await sleep(500);
    assert((await p.locator('.drawer-wrap').count()) === 0, 'early Escape left the summary open');
    // بعد فتح الملف الكامل، Escape لا يعيد المستخدم إلى الأسطول
    await rows().first().locator('.v-id').click(); await p.locator('.drawer a', { hasText: 'الملف الكامل' }).click(); await p.waitForURL(/#\/vehicles\/\d+/);
    await p.keyboard.press('Escape'); await sleep(200);
    assert(/#\/vehicles\/\d+/.test(p.url()), 'stale Escape handler changed the page');
    return `${all} cars; mid-size ${ys.length}; stopped ${st}; map ${all} pins; drawer ok`;
  });
  await step('demo owner: car 12 (Nov) via quick summary: header 1,200 / 400 = 3.00, tabs one at a time', async () => {
    await p.goto(WEB + '/#/dashboard');
    await p.getByRole('button', { name: /نوفمبر/ }).click(); await sleep(300);
    await p.locator('.bar-link[href="#/vehicles"]').click();
    await p.locator('.vrow:has(.v-num:text-is("12")) .v-id').click();
    await p.locator('.drawer a', { hasText: 'الملف الكامل' }).click();
    await p.waitForURL(/#\/vehicles\/\d+/);
    const t = await p.getByTestId('per-order').innerText();
    assert(t.includes('3.00') && t.includes('1,200.00') && t.includes('400'), t);
    const head = await p.locator('.vh').innerText();
    assert(head.includes('السيارة 12') && head.includes('الحالة التشغيلية') && head.includes('المندوب والعهدة'), 'header');
    assert((await p.locator('[role=tabpanel]').count()) === 1, 'one panel');
    let main = await p.locator('main').innerText();
    assert(main.includes('الملخص المالي') && main.includes('قبل أجور المناديب') && !main.includes('الخدمات المشمولة') && !main.includes('سجل العهد'), 'overview only');
    await p.getByRole('tab', { name: 'العقد' }).click();
    main = await p.locator('main').innerText();
    assert(main.includes('الخدمات المشمولة') && !main.includes('سجل العهد'), 'contract tab');
    await p.getByRole('tab', { name: 'العهد' }).click();
    assert((await p.locator('main').innerText()).includes('سجل العهد'), 'custody tab');
    await p.getByRole('tab', { name: /البلاغات/ }).click();
    await p.getByRole('tab', { name: /المصاريف/ }).click();
    assert(p.url().includes('tab=expenses'), 'tab in url');
    const ex = await p.locator('main').innerText();
    assert(ex.includes('ملخص المصاريف') && ex.includes('لا تتضمن قائمة الفواتير') && !/فتح المستند|عرض المستند/.test(ex), 'expense summary, not an invoice list');
    assert(await overflow(p) <= 1, 'overflow');
    return t.replace(/\s+/g, ' ');
  });
  await step('demo owner: contracts, issues and reports sections', async () => {
    await p.goto(WEB + '/#/contracts'); await p.locator('.row.ct:not(.rhead)').first().waitFor();
    const ct = await p.locator('.row.ct:not(.rhead)').count();
    const left = Number((await p.locator('.row.ct.soon .ct-term b').first().innerText()).replace(/\D/g, ''));
    const alert = await p.evaluate(async () => (await (await fetch('./demo-data.json')).json()).roles.owner.dashboards['2026-11-01_2026-11-30'].alerts.find((a) => a.kind === 'CONTRACT_END').ar);
    assert(left > 0 && alert.includes(`خلال ${left} يوم`), `days left ${left} must match the server alert: ${alert}`);
    await p.goto(WEB + '/#/issues'); await p.locator('.issue-list li').first().waitFor();
    const open = await p.locator('.issue-list li').count();
    await p.locator('.seg button', { hasText: 'الكل' }).click();
    const all = await p.locator('.issue-list li').count();
    assert(all >= open, 'issues filter');
    await p.goto(WEB + '/#/reports'); await p.locator('.rank li').first().waitFor();
    return `${ct} contracts; ${open} open / ${all} issues; ${await p.locator('.rank li').count()} in report`;
  });
  await step('demo owner: expenses list + detail, overrun highlighted, actions view-only', async () => {
    await p.goto(WEB + '/#/expenses');
    await p.locator('.ap-item').first().waitFor();
    const n = await p.locator('.ap-item').count();
    assert(!(await p.locator('.phead .period').isVisible()), 'pending list is not period-bound');
    await p.locator('.decide .btn.danger').click({ force: true });
    assert((await p.locator('#note-err').innerText()) !== '', 'reject needs a reason, shown at the field');
    await p.locator('.ap-item.overrun').first().click();
    await p.locator('.overrun-box').waitFor();
    await p.locator('.decide .btn.primary').click({ force: true });
    await p.locator('.toast').waitFor();
    assert((await p.locator('.toast').innerText()).includes('لم يُحفظ'), 'demo toast');
    assert(await p.locator('.ap-item').count() === n, 'list changed in demo');
    await p.locator('.seg button', { hasText: 'حسب السيارة' }).click();
    await p.locator('.xt tbody tr').first().waitFor();
    const N = (x) => Number(x.replace('−', '-').replace(/,/g, ''));
    for (const tr of await p.locator('.xt tbody tr, .xt tfoot tr').all()) {
      const c = (await tr.locator('td.r').allInnerTexts()).map(N);
      assert(Math.abs(c.slice(0, -1).reduce((a, b) => a + b, 0) - c.at(-1)) < 0.01, 'row does not add up: ' + c);
    }
    assert(await p.locator('.phead .period').isVisible(), 'period applies to the by-vehicle summary');
    return `${n} pending; overrun shown; decision not saved in demo`;
  });
  await step('helpers: plurals in both languages, Riyadh day, Arabic digits, strict numbers and days', async () => {
    globalThis.localStorage = { getItem: () => null, setItem() {} }; globalThis.document = { documentElement: {} };
    const i = await import('../.build/js/i18n.js'); const eq = (a, x) => assert(a === x, `${a} != ${x}`);
    eq(i.dayIn('2026-12-24T22:30:00.000Z'), '2026-12-25'); eq(i.dayIn('2026-12-24T20:59:00.000Z'), '2026-12-24'); eq(i.dayOf('2026-12-31T21:00:00.000Z'), '1 يناير 2027');
    eq(i.cars(1), 'سيارة واحدة'); eq(i.cars(2), 'سيارتان'); eq(i.cars(8), '8 سيارات'); eq(i.cars(103), '103 سيارات'); eq(i.cars(111), '111 سيارة'); eq(i.orders(100), '100 طلب'); eq(i.orders(12), '12 طلبًا');
    eq(i.daysLeft(1), 'باقي يوم واحد'); eq(i.daysLeft(2), 'باقي يومان'); eq(i.daysLeft(15), 'باقي 15 يومًا'); eq(i.daysAgo(2), 'يومين');
    eq(i.wholeNumber('٢٦٨٠٠'), 26800); eq(i.wholeNumber('۲۶'), 26); eq(i.wholeNumber('26800.5'), null); eq(i.wholeNumber('26,800'), null); eq(i.wholeNumber(''), null); eq(i.needle(' ١٢ AB'), '12 ab');
    eq(['A10', '10', 'A2', '2'].map((code) => ({ code })).sort(i.byCode).map((x) => x.code).join(), '2,10,A2,A10');
    eq(i.isDay('2026-02-30'), false); eq(i.isDay('20266-12-31'), false); eq(i.isDay('2026-12-31'), true);
    i.setLang('en'); eq(i.daysLeft(1), '1 day left'); eq(i.daysAgo(1), '1 day'); eq(i.orders(1), '1 order'); eq(i.cars(1200), '1,200 vehicles');
    delete globalThis.localStorage; delete globalThis.document;
  });
  await step('demo owner: fleet columns are never clipped from 861 to 1440px (ar, en)', async () => {
    const bad = [];
    for (const lang of ['ar', 'en']) {
      const f = await page(b, { lang }); await f.goto(WEB); await f.locator('.role').first().click(); await f.waitForURL(/#\/dashboard/); await f.locator('.period button').last().click(); await f.evaluate(() => { location.hash = '#/vehicles'; }); await f.locator('.vlist.c-po').waitFor();
      for (const width of [861, 1024, 1093, 1100, 1180, 1200, 1280, 1310, 1366, 1440]) {
        await f.setViewportSize({ width, height: 800 });
        const out = await f.evaluate(() => {
          const box = document.querySelector('.vlist').getBoundingClientRect(), bad = new Set();
          for (const row of document.querySelectorAll('.vrow')) for (const c of row.children) {
            const x = c.getBoundingClientRect(); if (!x.width) continue;
            if (x.left < box.left - 1 || x.right > box.right + 1) bad.add('outside ' + c.className);
            if (!c.matches('.v-id') && c.scrollWidth > c.clientWidth + 1) bad.add('text ' + c.className);
          }
          return [...bad];
        });
        if (out.length) bad.push(`${lang} ${width}: ${out}`);
        if (width === 1024) await f.screenshot({ path: `test-results/fleet-1024-${lang}.png` });
      }
      await f.context().close();
    }
    assert(!bad.length, bad.join(' | '));
  });
  await step('demo owner: page titles, Arabic digits in search, dialogs hold and return focus, disabled buttons look disabled', async () => {
    const f = await page(b); await f.goto(WEB); await f.getByRole('button', { name: /المالك/ }).click(); await f.waitForURL(/#\/dashboard/);
    const titles = []; for (const u of ['dashboard', 'contracts', 'issues', 'expenses', 'vehicles']) { await f.evaluate((x) => { location.hash = '#/' + x; }, u); await f.waitForFunction((x) => document.querySelector('.bar-link[aria-current=page]')?.getAttribute('href') === '#/' + x, u); titles.push(await f.title()); }
    assert(new Set(titles).size === 5 && titles.every((x) => x.includes('MASAR by VIGIL')), titles.join(' | '));
    await f.locator('.f-search input').fill('١٢'); const found = await f.locator('.vrow:not(.vhead)').allInnerTexts(); assert(found.length >= 1 && found.every((x) => x.includes('12')), 'Arabic digits: ' + found.length);
    await f.locator('.vrow:not(.vhead) .v-id').first().click(); await f.locator('.drawer .q-num').waitFor();
    for (let i = 0; i < 12; i++) { await f.keyboard.press('Tab'); assert(await f.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('.drawer')), 'focus left the dialog'); }
    await f.keyboard.press('Escape'); assert(await f.evaluate(() => document.activeElement.className === 'v-id' && !document.querySelector('.app').inert), 'focus not returned');
    await f.locator('.acct-btn').click(); await sleep(50); await f.keyboard.press('Escape'); assert(await f.evaluate(() => document.activeElement.className === 'acct-btn'), 'account menu focus');
    assert(await f.evaluate(() => { const x = document.createElement('button'); x.className = 'btn'; x.disabled = true; document.body.append(x); const o = getComputedStyle(x).opacity; x.remove(); return Number(o) < 1; }), 'disabled style');
    await f.evaluate(() => { location.hash = '#/expenses'; }); await f.locator('.ap-item').first().waitFor(); assert((await f.locator('.ap-item[tabindex="0"]').count()) === 1, 'one tab stop');
    await f.locator('.ap-item').first().focus(); await f.keyboard.press('ArrowDown'); assert(await f.evaluate(() => { const x = document.querySelectorAll('.ap-item')[1]; return document.activeElement === x && x.getAttribute('aria-selected') === 'true'; }), 'arrow keys');
    await f.context().close();
  });
  await step('demo ops: no pending approvals, expenses by vehicle only (English, LTR)', async () => {
    const o = await page(b, { lang: 'en' });
    await o.goto(WEB);
    await o.getByRole('button', { name: /Operations/ }).click();
    await o.waitForURL(/#\/dashboard/);
    assert((await o.getAttribute('html', 'dir')) === 'ltr', 'not ltr');
    await o.goto(WEB + '/#/approvals'); await o.locator('.xt tbody tr').first().waitFor();
    assert((await o.locator('.ap-item').count()) === 0, 'ops sees pending approvals');
    assert(!(await o.locator('main').innerText()).includes('Awaiting'), 'awaiting shown to ops');
  });
  await step('demo driver (mobile emulated): own car first, big actions, report form, no costs, no overflow', async () => {
    const d = await page(b, { mobile: true });
    await d.goto(WEB);
    await d.getByRole('button', { name: /المندوب/ }).click();
    await d.waitForURL(/#\/driver/);
    assert((await d.getByTestId('my-car').innerText()).trim() === '12', 'car');
    assert(await d.locator('.tabbar').isVisible(), 'tabbar');
    const txt = await d.locator('main').innerText();
    assert(!/ر\.س|تكلفة/.test(txt), 'costs shown to driver');
    await d.locator('.d-act.primary').click(); await d.waitForURL(/#\/driver\/report/);
    await d.getByRole('button', { name: 'إرسال البلاغ' }).click();
    assert((await d.locator('#desc-err').innerText()) !== '', 'field error');
    await d.locator('#iss-desc').fill('صوت من الفرامل');
    await d.getByRole('button', { name: 'إرسال البلاغ' }).click();
    await d.locator('.toast').waitFor();
    // الصور تتراكم حتى 6 ولا تفتح الكاميرا وحدها
    const png = (n) => ({ name: n + '.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
    const pic = d.locator('#iss-photos'), thumbs = () => d.locator('.thumbs img').count(); assert(await pic.getAttribute('capture') === null, 'capture');
    await pic.setInputFiles(png(1)); await pic.setInputFiles([png(2), png(3)]); assert(await thumbs() === 3, 'photos replaced');
    await d.locator('.thumb-x').first().click(); assert(await thumbs() === 2, 'remove'); await pic.setInputFiles([4, 5, 6, 7, 8].map(png)); assert(await thumbs() === 6 && (await d.locator('.thumbs-note').innerText()).includes('1'), 'limit');
    await d.goto(WEB + '/#/driver'); const odo = d.locator('#odo-in'), oerr = d.locator('#odo-err'), save = d.locator('.odo-row button'); await odo.fill('26800.5'); await save.click(); assert((await oerr.innerText()) !== '', 'decimal accepted'); await odo.fill('٢٦٨٠٠'); await save.click(); assert((await oerr.textContent()) === '', 'Arabic digits refused');
    await d.goto(WEB + '/#/dashboard'); await sleep(400);
    assert(d.url().endsWith('#/driver'), 'driver reached dashboard: ' + d.url());
    assert(await overflow(d) <= 1, 'overflow');
  });
  await step('demo owner (mobile emulated, English): tab bar + More sheet, bottom-sheet summary, no overflow', async () => {
    const m = await page(b, { mobile: true, lang: 'en' });
    await m.goto(WEB); await m.getByRole('button', { name: /Owner/ }).click(); await m.waitForURL(/#\/dashboard/);
    await m.locator('.tabbar').waitFor();
    assert(!(await m.locator('.bar-nav').isVisible()), 'top nav on mobile');
    assert(await overflow(m) <= 1, 'home overflow');
    await m.locator('.tabbar a[href="#/vehicles"]').click(); await m.locator('.vrow:not(.vhead)').first().waitFor();
    assert(await overflow(m) <= 1, 'fleet overflow');
    await m.locator('.vrow:not(.vhead) .v-id').first().click(); await m.locator('.drawer .q-num').waitFor();
    await m.keyboard.press('Escape'); await sleep(300);
    await m.locator('.tabbar .tab', { hasText: 'More' }).click();
    await m.locator('.sheet a[href="#/expenses"]').click(); await m.locator('.ap-item').first().waitFor();
    assert(await overflow(m) <= 1, 'expenses overflow');
  });
  await step('demo owner: accidents list, filter, detail with linked cost counted once, vehicle tab', async () => {
    await p.goto(WEB + '/#/accidents'); await p.locator('.fo-list li').first().waitFor();
    const all = await p.locator('.fo-list li').count();
    await p.locator('.flt', { hasText: 'مغلق' }).click(); await p.waitForURL(/status=CLOSED/); await sleep(300);
    const closed = await p.locator('.fo-list li').count(); assert(closed > 0 && closed < all, `filter ${closed}/${all}`);
    await p.locator('.flt', { hasText: 'الكل' }).click(); await p.locator('.fo-list a', { hasText: '#1' }).click(); await p.waitForURL(/#\/accidents\/\d+/); await p.locator('.tl li').first().waitFor();
    const txt = await p.locator('main').innerText(); assert(txt.includes('بانتظار الاعتماد') && txt.includes('350.00') && (await p.getByTestId('accident-cost').innerText()).includes('0.00'), 'pending cost must not be counted');
    await p.locator('#ac-st').selectOption('CLOSED'); await p.locator('.fo-form button').click(); assert((await p.locator('#ac-err').innerText()) !== '', 'closing needs a reason');
    await p.locator('#ac-note').fill('انتهى الإصلاح'); await p.locator('.fo-form button').click(); await p.locator('.toast').waitFor(); assert((await p.locator('.toast').innerText()).includes('لم يُحفظ'), 'demo saves nothing');
    await p.screenshot({ path: 'test-results/accident-ar.png', fullPage: true });
    await p.locator('.fields a.link').first().click(); await p.waitForURL(/tab=accidents/); await p.locator('.tabpanel .fo-list li').first().waitFor();
    assert(await overflow(p) <= 1, 'overflow');
    return `${all} accidents`;
  });
  await step('demo owner: unfinished month shows cost per order up to a known date, equation adds up', async () => {
    const found = await p.evaluate(async () => { const o = (await (await fetch('./demo-data.json')).json()).roles.owner.vehicles; return Object.entries(o).filter(([, v]) => v.cost?.orders.through).map(([k, v]) => ({ id: k.split('_')[0], from: k.split('_')[1], to: k.split('_')[2], ok: v.cost.perOrder === null || Math.round(v.cost.orders.net / v.cost.orders.matched) === v.cost.perOrder, po: v.cost.perOrder })); });
    assert(found.length && found.every((x) => x.ok), 'net / orders'); const x = found.find((y) => y.po !== null);
    await p.goto(WEB + `/#/vehicles/${x.id}`); await p.locator('.period button', { hasText: 'ديسمبر' }).click(); const n = p.getByTestId('order-notes'); await n.waitFor(); assert((await n.innerText()).includes('الفترة لم تنتهِ'), 'note'); assert(await overflow(p) <= 1, 'overflow');
    await p.screenshot({ path: 'test-results/vehicle-through-ar.png', fullPage: true });
  });
  await step('demo owner: documents counts match rows, vehicle documents tab, previous version kept', async () => {
    await p.goto(WEB + '/#/documents'); await p.locator('.fo-list.dc li').first().waitFor(); await p.screenshot({ path: 'test-results/documents-ar.png', fullPage: true });
    for (const s of ['منتهية', 'غير مرفوعة']) { const f = p.locator('.flt', { hasText: s }); const n = Number(await f.locator('b').innerText()); await f.click(); await sleep(400); assert((await p.locator('.fo-list.dc li').count()) === n && n > 0, `${s} ${n}`); }
    const car = await p.evaluate(async () => { const o = (await (await fetch('./demo-data.json')).json()).roles.owner.fleet.vehicleDocuments; return Object.keys(o).find((k) => o[k].types.some((x) => x.history.length)); });
    await p.goto(WEB + `/#/vehicles/${car}?tab=documents`); await p.locator('[data-doc]').first().waitFor();
    assert((await p.locator('[data-doc]').count()) === 4, 'four types'); assert((await p.locator('.fo-more summary', { hasText: 'النسخ السابقة' }).count()) >= 1, 'history'); await p.screenshot({ path: 'test-results/vehicle-documents-ar.png', fullPage: true });
    assert(await overflow(p) <= 1, 'overflow');
  });
  await step('demo owner: integrations say not connected; simulation is labelled', async () => {
    await p.goto(WEB + '/#/integrations'); await p.locator('[data-provider]').first().waitFor();
    for (const x of ['WAIE', 'PETROAPP', 'AWTL']) assert((await p.locator(`[data-provider=${x}]`).innerText()).includes('غير مربوط'), x);
    assert((await p.locator('[data-provider=DEMO]').innerText()).includes('محاكاة') && (await p.locator('main').innerText()).includes('لا يوجد ربط فعلي'), 'label'); await p.screenshot({ path: 'test-results/integrations-ar.png', fullPage: true });
  });
  await step('mobile emulated (ar, en): new pages fit; driver can open the accident form, not staff pages', async () => {
    for (const [lang, name] of [['ar', /المالك/], ['en', /Owner/]]) {
      const m = await page(b, { mobile: true, lang }); await m.goto(WEB); await m.getByRole('button', { name }).click(); await m.waitForURL(/#\/dashboard/);
      // 375 بكسل: كل صفحات المالك بلا تجاوز أفقي، وحقل البحث داخل هامش اللوحة
      await m.setViewportSize({ width: 375, height: 812 });
      for (const u of ['dashboard', 'tasks', 'vehicles', 'contracts', 'issues', 'accidents', 'expenses', 'expenses?v=vehicles', 'reports', 'documents', 'integrations']) {
        await m.evaluate((x) => { location.hash = '#/' + x; }, u); await sleep(250); assert(await overflow(m) <= 1, `375 ${u} ${lang}`);
        const cut = await m.evaluate(() => { const f = document.querySelector('.f-search'); if (!f) return false; const a = f.getBoundingClientRect(), z = f.parentElement.getBoundingClientRect(); return a.left < z.left + 15 || a.right > z.right - 15; }); assert(!cut, `375 search ${u} ${lang}`);
      }
      await m.setViewportSize({ width: 390, height: 844 });
      for (const u of ['accidents', 'documents', 'integrations']) { await m.goto(`${WEB}/#/${u}`); await m.locator('.fo-list li, [data-provider]').first().waitFor(); assert(await overflow(m) <= 1, `${u} ${lang}`); await m.screenshot({ path: `test-results/m-${u}-${lang}.png` }); }
      await m.goto(`${WEB}/#/accidents`); await m.locator('.fo-list a').first().click(); await m.locator('.tl li').first().waitFor(); assert(await overflow(m) <= 1, `accident ${lang}`);
    }
    const d = await page(b, { mobile: true }); await d.goto(WEB); await d.getByRole('button', { name: /المندوب/ }).click(); await d.waitForURL(/#\/driver/);
    await d.locator('.d-act2').click(); await d.locator('#na-pl').waitFor(); await d.locator('.report-form button[type=submit]').click(); assert((await d.locator('#na-err').innerText()) !== '', 'required fields');
    await d.locator('#na-pl').fill('شارع تجريبي'); await d.locator('#na-de').fill('احتكاك خفيف'); await d.locator('.report-form button[type=submit]').click(); await d.locator('.toast').waitFor(); assert(await overflow(d) <= 1, 'driver form'); await d.screenshot({ path: 'test-results/m-driver-accident.png', fullPage: true });
    for (const u of ['accidents', 'documents', 'integrations']) { await d.goto(`${WEB}/#/${u}`); await sleep(300); assert(d.url().endsWith('#/driver'), u); }
  });
  await step('published build: no localhost / LAN address, CSP connect-src self only', async () => {
    const cfg = await (await fetch(WEB + '/config.js')).text();
    const html = await (await fetch(WEB + '/index.html')).text();
    assert(cfg.includes('"mode":"demo"') && cfg.includes('"apiBase":""'), cfg); assert(html.includes('عرض تجريبي') && !/%[A-Z]+%/.test(html), 'template');
    assert(!/localhost|127\.0\.0\.1|192\.168\./.test(cfg + html), 'local address leaked');
    assert(html.includes("connect-src 'self'"), 'csp');
  });
  await step('demo: no console errors', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); });
  errors.length = 0;

  /* ---------- 2) وضع API مقابل خادم وهمي ---------- */
  await apiTests({ b, WEB, step, assert, page, sleep, until });
  await step('api: no console errors (expected 4xx/5xx and the blocked config.js excluded)', async () => { const real = errors.filter((e) => !/status of (4\d\d|5\d\d)|ERR_FAILED/.test(e)); assert(real.length === 0, real.slice(0, 3).join(' | ')); });
} finally {
  await b.close();
  web?.kill();
  execSync('node scripts/build.mjs', { stdio: 'pipe', env: { ...process.env, MASAR_API_BASE: '', MASAR_PUBLISH: '1' } });
}
const passed = results.filter((r) => r.ok).length;
writeFileSync('test-results/results.json', JSON.stringify({ at: new Date().toISOString(), passed, total: results.length, results, note: 'Mobile = emulated viewport, not a physical device. API mode runs against a local stub, not the real server.' }, null, 2));
console.log(`\n${passed}/${results.length} passed (dist rebuilt in demo mode)`);
process.exit(passed === results.length ? 0 : 1);
