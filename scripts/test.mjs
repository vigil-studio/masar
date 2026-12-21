/**
 * اختبار متصفح للواجهة العامة في وضع العرض (البناء المنشور نفسه، بلا API).
 * اختبار وضع API (الدخول والصلاحيات والاعتماد عبر الخادم) موجود في مستودع الخادم الخاص لأنه يحتاج حسابات الاختبار.
 * الجوال محاكاة (390×844 لمس) وليس جهازًا حقيقيًا. يحتاج Microsoft Edge أو Chrome مثبتًا.
 * التشغيل: npm test   (يعيد بناء dist في وضع العرض في النهاية)
 */
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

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
async function waitFor(url) { for (let i = 0; i < 90; i++) { try { if ((await fetch(url)).status < 500) return; } catch {} await sleep(1000); } throw new Error('timeout ' + url); }
function serveDist() { const p = spawn(process.execPath, ['scripts/serve.mjs', String(WEB_PORT)], { stdio: 'pipe' }); return p; }
async function launch() { for (const channel of ['msedge', 'chrome']) { try { return await chromium.launch({ channel }); } catch {} } throw new Error('No Edge/Chrome found'); }
async function page(b, { mobile = false, lang = 'ar' } = {}) {
  const ctx = await b.newContext(mobile ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1366, height: 860 } });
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
  await step('demo owner: sidebar navigation, fleet split and needs-action list', async () => {
    await p.getByRole('button', { name: /المالك/ }).click();
    await p.waitForURL(/#\/dashboard/);
    assert(await p.locator('.side .nav-item[aria-current=page]').innerText() === 'لوحة الأسطول', 'active nav');
    assert((await p.locator('.distr span').count()) >= 2, 'fleet split');
    assert((await p.locator('.todo-list li').count()) >= 1, 'needs action');
    assert((await p.locator('.demo-tag').first().innerText()).includes('بيانات مصطنعة'), 'demo tag');
    await p.locator('.side a[href="#/vehicles"]').click(); await p.waitForURL(/#\/vehicles$/);
    await p.locator('.side .nav-item[aria-current=page][href="#/vehicles"]').waitFor();
  });
  await step('demo owner: search, status filter and sort work on the vehicle list', async () => {
    const rows = () => p.locator('.vrow:not(.vhead)');
    const all = await rows().count();
    await p.locator('.field-search input').fill('Yaris');
    const ys = await rows().allInnerTexts();
    assert(ys.length > 0 && ys.length < all && ys.every((x) => x.includes('Yaris')), 'search ' + ys.length);
    await p.locator('.field-search input').fill('');
    await p.locator('.chip.st-stopped').click();
    const st = await rows().allInnerTexts();
    assert(st.length > 0 && st.length < all, 'filter');
    await p.locator('.chips button', { hasText: 'الكل' }).click();
    await p.locator('.sort select').selectOption('cost');
    const costs = (await p.locator('.vrow:not(.vhead) .v-cost b').allInnerTexts()).map((x) => Number(x.replace(/,/g, '')));
    assert(costs.every((c, i) => i === 0 || costs[i - 1] >= c), 'sort ' + costs.join(','));
    await p.locator('.sort select').selectOption('code');
    return `${all} cars; Yaris ${ys.length}; stopped ${st.length}; sorted by cost`;
  });
  await step('demo owner: car 12 in November = 1,200 / 400 = 3.00 SAR per order, contract and issues shown', async () => {
    await p.goto(WEB + '/#/dashboard');
    await p.getByRole('button', { name: /نوفمبر/ }).click();
    await p.locator('.vrow:has(.v-num:text-is("12")) a.v-id').click();
    await p.waitForURL(/#\/vehicles\/\d+/);
    const t = await p.getByTestId('per-order').innerText();
    assert(t.includes('3.00') && t.includes('1,200.00') && t.includes('400'), t);
    const page_ = await p.locator('main').innerText();
    assert(page_.includes('قبل أجور المناديب') && page_.includes('ضريبة'), 'notes');
    assert(page_.includes('الخدمات المشمولة') && page_.includes('البلاغات') && page_.includes('سجل العهد'), 'sections');
    assert(await p.locator('.car-side').count() === 1 && page_.includes('رسم توضيحي'), 'illustration label');
    assert(await overflow(p) <= 1, 'overflow');
    return t.replace(/\s+/g, ' ');
  });
  await step('demo owner: approvals list + detail, overrun highlighted, actions view-only', async () => {
    await p.goto(WEB + '/#/approvals');
    await p.locator('.ap-item').first().waitFor();
    const n = await p.locator('.ap-item').count();
    await p.locator('.ap-item.overrun').first().click();
    await p.locator('.overrun-box').waitFor();
    await p.locator('.decide .btn.primary').click({ force: true }); // aria-disabled في العرض: الزر يشرح ولا يحفظ
    await p.locator('.toast').waitFor();
    assert((await p.locator('.toast').innerText()).includes('لم يُحفظ'), 'demo toast');
    assert(await p.locator('.ap-item').count() === n, 'list changed in demo');
    return `${n} pending; overrun shown; decision not saved in demo`;
  });
  await step('demo ops: no approvals, dashboard works (English, LTR)', async () => {
    const o = await page(b, { lang: 'en' });
    await o.goto(WEB);
    await o.getByRole('button', { name: /Operations/ }).click();
    await o.waitForURL(/#\/dashboard/);
    assert((await o.getAttribute('html', 'dir')) === 'ltr', 'not ltr');
    assert((await o.locator('a[href="#/approvals"]').count()) === 0, 'approvals link for ops');
    await o.goto(WEB + '/#/approvals'); await sleep(500);
    assert(o.url().endsWith('#/dashboard'), 'ops reached approvals: ' + o.url());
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
    await d.locator('#iss-desc').fill('صوت من الفرامل');
    await d.getByRole('button', { name: 'إرسال البلاغ' }).click();
    await d.locator('.toast').waitFor();
    await d.goto(WEB + '/#/dashboard'); await sleep(400);
    assert(d.url().endsWith('#/driver'), 'driver reached dashboard: ' + d.url());
    assert(await overflow(d) <= 1, 'overflow');
  });
  await step('demo owner (mobile emulated, English): tab bar, cards, no horizontal overflow', async () => {
    const m = await page(b, { mobile: true, lang: 'en' });
    await m.goto(WEB); await m.getByRole('button', { name: /Owner/ }).click(); await m.waitForURL(/#\/dashboard/);
    await m.locator('.tabbar').waitFor();
    assert(!(await m.locator('.side').isVisible()), 'sidebar on mobile');
    assert(await overflow(m) <= 1, 'dashboard overflow');
    await m.locator('.tabbar a[href="#/approvals"]').click(); await m.locator('.ap-item').first().waitFor();
    assert(await overflow(m) <= 1, 'approvals overflow');
  });
  await step('published build: no localhost / LAN address, CSP connect-src self only', async () => {
    const cfg = await (await fetch(WEB + '/config.js')).text();
    const html = await (await fetch(WEB + '/index.html')).text();
    assert(cfg.includes('"apiBase":""'), cfg);
    assert(!/localhost|127\.0\.0\.1|192\.168\./.test(cfg + html), 'local address leaked');
    assert(html.includes("connect-src 'self'"), 'csp');
  });
  await step('no console errors', async () => { assert(errors.length === 0, errors.slice(0, 3).join(' | ')); });
} finally {
  await b.close();
  web?.kill();
  execSync('npm run build', { stdio: 'pipe', env: { ...process.env, MASAR_API_BASE: '', MASAR_PUBLISH: '1' } });
}
const passed = results.filter((r) => r.ok).length;
writeFileSync('test-results/results.json', JSON.stringify({ at: new Date().toISOString(), passed, total: results.length, results, note: 'Mobile = emulated viewport, not a physical device. Demo mode only.' }, null, 2));
console.log(`\n${passed}/${results.length} passed (dist rebuilt in demo mode)`);
process.exit(passed === results.length ? 0 : 1);
