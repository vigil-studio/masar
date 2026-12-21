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
  await step('demo: login page shows demo label and role choices, no password field', async () => {
    await p.goto(WEB);
    await p.getByRole('button', { name: /المالك/ }).waitFor();
    const txt = await p.locator('body').innerText();
    assert(txt.includes('عرض تجريبي ببيانات مصطنعة'), 'demo label missing');
    assert((await p.locator('input[type=password]').count()) === 0, 'password field in demo');
    assert((await p.getAttribute('html', 'dir')) === 'rtl', 'not rtl');
    await p.screenshot({ path: 'test-results/demo-login-ar.png' });
  });
  await step('demo owner: dashboard, car 12 in November = 3.00 SAR per order', async () => {
    await p.getByRole('button', { name: /المالك/ }).click();
    await p.waitForURL(/#\/dashboard/);
    assert((await p.locator('.demo-strip').innerText()).includes('غير مفعّلة'), 'demo strip');
    await p.getByRole('button', { name: /نوفمبر/ }).click();
    await p.locator('a.vlink:has(.vcode:text-is("12"))').click();
    await p.waitForURL(/#\/vehicles\/\d+/);
    const t = await p.getByTestId('per-order').innerText();
    assert(t.includes('3.00') && t.includes('1,200.00') && t.includes('400'), t);
    assert(await overflow(p) <= 1, 'overflow');
    await p.screenshot({ path: 'test-results/demo-vehicle12-ar.png', fullPage: true });
    return t.replace(/\s+/g, ' ');
  });
  await step('demo owner: approvals visible but buttons disabled (server not connected)', async () => {
    await p.goto(WEB + '/#/approvals');
    await p.locator('.appr li').first().waitFor();
    const n = await p.locator('.appr li').count();
    assert((await p.locator('.appr button:enabled').count()) === 0, 'enabled approve buttons in demo');
    return `${n} pending items, all actions disabled`;
  });
  await step('demo ops: approvals forbidden, dashboard works (English, LTR)', async () => {
    const o = await page(b, { lang: 'en' });
    await o.goto(WEB);
    await o.getByRole('button', { name: /Operations/ }).click();
    await o.waitForURL(/#\/dashboard/);
    assert((await o.getAttribute('html', 'dir')) === 'ltr', 'not ltr');
    assert((await o.locator('nav a[href="#/approvals"]').count()) === 0, 'approvals link for ops');
    await o.goto(WEB + '/#/approvals');
    await o.locator('[role=alert]').waitFor();
    assert((await o.locator('[role=alert]').innerText()).includes('Not allowed'), 'no forbidden');
    await o.screenshot({ path: 'test-results/demo-ops-en.png' });
  });
  await step('demo driver (mobile emulated): own car only, staff pages redirect, no overflow', async () => {
    const d = await page(b, { mobile: true });
    await d.goto(WEB);
    await d.getByRole('button', { name: /المندوب/ }).click();
    await d.waitForURL(/#\/driver/);
    assert((await d.getByTestId('my-car').innerText()).trim() === '12', 'car');
    await d.goto(WEB + '/#/dashboard'); await sleep(400);
    assert(d.url().endsWith('#/driver'), 'driver reached dashboard: ' + d.url());
    assert(await overflow(d) <= 1, 'overflow');
    await d.screenshot({ path: 'test-results/demo-driver-mobile.png', fullPage: true });
  });
  await step('demo owner (mobile emulated, English): no horizontal overflow', async () => {
    const m = await page(b, { mobile: true, lang: 'en' });
    await m.goto(WEB); await m.getByRole('button', { name: /Owner/ }).click(); await m.waitForURL(/#\/dashboard/);
    assert(await overflow(m) <= 1, 'dashboard overflow');
    await m.goto(WEB + '/#/approvals'); await m.locator('.appr li').first().waitFor();
    assert(await overflow(m) <= 1, 'approvals overflow');
    await m.screenshot({ path: 'test-results/demo-owner-mobile-en.png', fullPage: true });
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
