/**
 * اختبار وضع API مقابل الخادم الوهمي (api-stub.mjs). يتحقق من سلوك الواجهة: السباقات، الأخطاء، الجلسة، الرسائل.
 * الصلاحيات والحسابات تُختبر في مستودع الخادم مع الخادم الحقيقي.
 */
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { API_PORT, jsonErr, stub } from './api-stub.mjs';

/** يوقف الرد حتى يُفتح */
function gate() { let open; const wait = new Promise((r) => { open = r; }); return { wait, open }; }

export async function apiTests({ b, WEB, step, assert, page, sleep, until }) {
  const API = `http://localhost:${API_PORT}`;
  const build = (env) => execSync('node scripts/build.mjs', { stdio: 'pipe', env: { ...process.env, MASAR_API_BASE: '', MASAR_PUBLISH: '', ...env } });
  const hash = (p, h) => p.evaluate((x) => { location.hash = x; }, h);

  await step('build guard: publishing refuses http, local, private and malformed server addresses', async () => {
    const { publishProblem } = await import('../.build/js/hosts.js');
    const bad = ['http://api.masar.sa', 'https://localhost:3100', 'https://127.0.0.1', 'https://127.1', 'https://10.0.0.4', 'https://172.20.1.1', 'https://192.168.1.5', 'https://169.254.169.254', 'https://100.64.0.1', 'https://[::1]', 'https://[fd00::1]', 'https://[::ffff:192.168.1.5]', 'https://0.0.0.0', 'https://server', 'https://box.local', 'https://user:pw@api.masar.sa', 'https://api.masar.sa?x=1', 'not a url'];
    for (const u of bad) assert(publishProblem(u), 'accepted ' + u);
    for (const u of ['https://api.masar.sa', 'https://10.example.com', 'https://172.32.0.1']) assert(!publishProblem(u), 'refused ' + u);
    let failed = false; try { build({ MASAR_API_BASE: 'https://192.168.1.5', MASAR_PUBLISH: '1' }); } catch { failed = true; } assert(failed, 'build accepted a private address');
    build({ MASAR_API_BASE: 'https://api.masar.sa/', MASAR_PUBLISH: '1' });
    const html = readFileSync('dist/index.html', 'utf8');
    assert(!/تجريبي|مصطنعة|demo/i.test(html), 'API build described as a demo'); assert(html.includes("connect-src 'self' https://api.masar.sa;"), 'csp');
    assert(readFileSync('dist/config.js', 'utf8').includes('"mode":"api"'), 'mode');
    return `${bad.length} refused`;
  });

  const s = stub(); await s.listen();
  build({ MASAR_API_BASE: API });
  const signIn = async (p, phone) => { await p.locator('#in-phone').fill(phone); await p.locator('#in-pw').fill('stub-only'); await p.locator('form button[type=submit]').click(); };
  const login = async (p, phone) => { await p.goto(WEB); await signIn(p, phone); };
  const as = async (phone, opt) => { const p = await page(b, opt); await login(p, phone); await p.waitForURL(/#\/dashboard/); await p.locator('.kpi').first().waitFor(); return p; };
  /** كل خطوة ببيانات وصفحات جديدة، حتى لو فشلت التي قبلها */
  const apiStep = (name, fn) => step(name, async () => { s.reset(); const open = b.contexts().length; try { return await fn(); } finally { for (const c of b.contexts().slice(open)) await c.close(); } });

  try {
    await apiStep('api: sign in with Arabic digits, no demo wording; a demo company on the server is labelled as such', async () => {
      const p = await as('٠٥٠٠٠٠٠٠٠١');
      assert(JSON.parse(s.log.find((r) => r.path === '/auth/login').raw).phone === '0500000001', 'phone digits');
      assert(!/تجريبي/.test(await p.locator('.top-tools').innerText()), 'demo tag in API mode');
      s.reset(); s.me = { isDemo: true }; const q = await as('0500000001');
      const t = await q.locator('.top-tools').innerText(); assert(t.includes('شركة تجريبية') && !t.includes('نسخة تجريبية'), t);
      assert(!(await q.locator('.demo-tag').getAttribute('title')).includes('غير متصل'), 'says not connected');
    });

    await apiStep('api: temporary password leads to a clear page, not a repeating error', async () => {
      const temp = { owner: { user: { ...s.snap.roles.owner.me.user, mustChangePassword: true } } };
      s.me = temp; const p = await page(b); await login(p, '0500000001');
      const box = p.getByTestId('must-change'); await box.waitFor();
      assert((await box.locator('a').getAttribute('href')) === `${API}/change-password`, 'link'); assert(s.count('GET', '/dashboard') === 0, 'dashboard requested');
      await hash(p, '#/vehicles'); await box.waitFor(); await p.reload(); await box.waitFor();
      s.me = {}; await box.locator('button').click(); await signIn(p, '0500000001'); await p.locator('.app main').waitFor();
      s.me = temp; await hash(p, '#/reports'); await box.waitFor(); // الخادم يفرضه في منتصف الجلسة أيضًا
    });

    await apiStep('api: sign-out revokes the token on the server, and still signs out when that fails', async () => {
      for (const fail of [false, true]) {
        s.reset(); const p = await as('0500000001');
        if (fail) s.hook = (r) => (r.path === '/auth/logout' ? jsonErr(500, 'SERVER_ERROR', 'خطأ', 'Error') : null);
        await p.locator('.acct-btn').click(); await p.getByRole('menuitem', { name: 'خروج' }).click(); await p.locator('#in-phone').waitFor();
        await until(() => s.count('POST', '/auth/logout') === 1, 'logout request');
        const r = s.log.find((x) => x.path === '/auth/logout'); assert(r.auth?.startsWith('Bearer owner-') && r.type.startsWith('application/json'), 'token or type');
        assert(await p.evaluate(() => sessionStorage.getItem('masar-token')) === null, 'token kept'); assert((await p.locator('.notice').count()) === 0, 'notice after a normal sign-out');
      }
    });

    await apiStep('api: an ended session explains itself and returns to the same page after sign-in', async () => {
      const p = await as('0500000001'), notice = p.locator('.notice.info');
      await p.evaluate(() => sessionStorage.setItem('masar-token-exp', '1')); await hash(p, '#/accidents');
      await notice.waitFor(); assert((await notice.innerText()).includes('انتهت الجلسة'), 'notice');
      await signIn(p, '0500000001'); await p.waitForURL(/#\/accidents/); await p.locator('.fo-list.ac li').first().waitFor();
      s.hook = (r) => (r.path === '/documents' ? jsonErr(401, 'UNAUTHENTICATED', 'سجّل الدخول.', 'Sign in.') : null); await hash(p, '#/documents'); await notice.waitFor(); s.hook = null;
      await signIn(p, '0500000001'); await p.waitForURL(/#\/documents/); await p.locator('.fo-list.dc li').first().waitFor();
      // تبويب تُرك أكثر من مهلة عدم النشاط
      await p.evaluate(() => sessionStorage.setItem('masar-active', String(Date.now() - 31 * 60_000))); await p.reload(); await notice.waitFor();
      assert((await notice.innerText()).includes('لعدم النشاط'), 'idle notice'); await until(() => s.count('POST', '/auth/logout') === 1, 'idle revoke');
    });

    await apiStep('api: an expired or refused token closes the open page at once, without waiting for a click on a link', async () => {
      const p = await as('0500000001'), notice = p.locator('.notice.info');
      await p.evaluate(() => sessionStorage.setItem('masar-token-exp', '1')); await p.keyboard.press('Shift');
      await notice.waitFor(); assert((await notice.innerText()).includes('انتهت الجلسة') && (await p.locator('.app').count()) === 0, 'data still shown');
      // عدّاد في الخلفية يرجع 401 والصفحة نفسها حُمّلت بنجاح
      s.hook = (r) => (r.path === '/vehicles' ? jsonErr(401, 'UNAUTHENTICATED', 'سجّل الدخول.', 'Sign in.') : null);
      await signIn(p, '0500000001'); await notice.waitFor(); assert((await p.locator('.app').count()) === 0, 'background 401 ignored');
    });

    await apiStep('api: a refused period during a navigation still opens the requested page', async () => {
      const p = await as('0500000001'), g = gate(), form = p.locator('.period-form'); let hit = false;
      await sleep(300); // عدّادات الخلفية تنتهي أولًا
      s.hook = async (r) => { if (r.q.get('to') === '2026-10-31') return jsonErr(400, 'BAD_DATE', 'تاريخ غير صحيح.', 'Invalid date.'); if (r.path === '/dashboard') { hit = true; await g.wait; } return null; };
      await form.locator('input').nth(0).fill('2026-10-01'); await form.locator('input').nth(1).fill('2026-10-31');
      await hash(p, '#/reports'); await until(() => hit, 'reports request'); await form.locator('button').click();
      await p.locator('.toast').waitFor(); assert((await p.locator('.toast').innerText()).includes('تاريخ غير صحيح'), 'refusal not shown');
      g.open(); await p.locator('.rank li').first().waitFor(); assert(p.url().endsWith('#/reports'), p.url());
    });

    await apiStep('api: a rejected period stays at the form and is never kept', async () => {
      const p = await as('0500000001'), form = p.locator('.period-form'), err = form.locator('.ferr'), input = (i) => form.locator('input').nth(i);
      const net = await p.locator('.k-money bdi').innerText(); s.log.length = 0;
      await p.evaluate(() => { document.querySelectorAll('.period-form input')[1].value = '20266-12-31'; }); await form.locator('button').click();
      assert((await err.innerText()).includes('أربعة أرقام'), 'client message'); assert(s.count('GET', '/dashboard') === 0, 'sent to server');
      s.hook = (r) => (r.q.get('to') === '2026-10-31' ? jsonErr(400, 'BAD_DATE', 'تاريخ غير صحيح.', 'Invalid date.') : null);
      await input(0).fill('2026-10-01'); await input(1).fill('2026-10-31'); await form.locator('button').click();
      await until(async () => (await err.innerText()).includes('تاريخ غير صحيح'), 'server message'); assert((await p.locator('.k-money bdi').innerText()) === net, 'view replaced');
      s.log.length = 0; await hash(p, '#/reports'); await p.locator('.rank li').first().waitFor();
      assert(s.log.filter((r) => r.path === '/dashboard').every((r) => r.q.get('to') !== '2026-10-31'), 'rejected period reused');
    });

    await apiStep('api: leaving a slow page keeps the new page and its address; back works', async () => {
      const p = await as('0500000001'), g = gate(); let hit = false; const car = s.snap.roles.owner.dashboards[Object.keys(s.snap.roles.owner.dashboards)[0]].vehicles[0].id;
      s.hook = async (r) => { if (r.path === `/vehicles/${car}`) { hit = true; await g.wait; } return null; };
      await hash(p, `#/vehicles/${car}?tab=contract`); await until(() => hit, 'vehicle request');
      await hash(p, '#/accidents?status=CLOSED'); await p.locator('.fo-list.ac li').first().waitFor(); g.open(); await sleep(500);
      assert(p.url().endsWith('#/accidents?status=CLOSED') && await p.locator('.fo-list.ac').isVisible(), p.url());
      assert((await p.locator('.flt[aria-pressed=true]').innerText()).includes('مغلق'), 'filter lost');
      const g2 = gate(); let hit2 = false; s.hook = async (r) => { if (r.path === '/vehicles') { hit2 = true; await g2.wait; } return null; };
      await hash(p, `#/vehicles?car=${car}`); await until(() => hit2, 'fleet request'); await hash(p, '#/documents'); await p.locator('.fo-list.dc li').first().waitFor(); g2.open(); await sleep(500);
      assert((await p.locator('.drawer-wrap').count()) === 0 && p.url().endsWith('#/documents'), 'drawer over another page');
      s.hook = null; await p.goBack(); await p.locator('.drawer .q-num').waitFor(); assert(p.url().endsWith(`car=${car}`), 'back');
    });

    await apiStep('api: a late answer for an old period does not come back', async () => {
      const p = await as('0500000001'), g = gate(); let hit = false;
      s.hook = async (r) => { if (r.path === '/dashboard' && r.q.get('from') === '2026-01-01') { hit = true; await g.wait; } return null; };
      const set = (f, t) => p.evaluate(([a, z]) => { const i = document.querySelectorAll('.period-form input'); i[0].value = a; i[1].value = z; document.querySelector('.period-form button').disabled = false; document.querySelector('.period-form').requestSubmit(); }, [f, t]);
      await set('2026-01-01', '2026-12-31'); await until(() => hit, 'slow request'); await set('2026-11-01', '2026-11-30');
      await until(async () => (await p.locator('.cost .px-sub').first().innerText()).includes('نوفمبر'), 'second period'); g.open(); await sleep(400);
      s.log.length = 0; await hash(p, '#/reports'); await p.locator('.rank li').first().waitFor();
      const asked = s.log.filter((r) => r.path === '/dashboard').map((r) => r.q.get('from')); assert(asked.length && asked.every((x) => x === '2026-11-01'), 'asked ' + asked);
      assert((await p.locator('.period-form input').first().inputValue()) === '2026-11-01', 'form');
    });

    await apiStep('api: a role without vehicles.view opens what it may use; fleet endpoints are not called for it', async () => {
      s.me = { ops: { perms: ['documents.view', 'accidents.view'] } };
      const p = await page(b); await login(p, '0500000002'); await p.waitForURL(/#\/accidents/); await p.locator('.fo-list.ac li').first().waitFor();
      assert((await p.locator('.bar-link').count()) === 2, 'sections');
      await p.locator('.bar-link[href="#/documents"]').click(); await p.locator('.fo-list.dc li').first().waitFor(); await sleep(200);
      assert(s.count('GET', '/dashboard') + s.count('GET', '/vehicles') === 0, 'fleet endpoints called');
      s.me = { ops: { perms: [] } }; await p.reload(); await p.getByText('دورك لا يملك صلاحية على أي قسم').waitFor();
      s.me = { ops: { perms: ['vehicles.view', 'issues.manage'] } }; for (const v of Object.values(s.snap.roles.ops.vehicles)) v.issues = null;
      await hash(p, '#/issues'); await p.reload(); await p.getByText('لا يملك صلاحية عرض البلاغات').waitFor(); assert(!(await p.locator('main').innerText()).includes('لا بلاغات مفتوحة'), 'false empty state');
    });

    await apiStep('api: a page asks only for its own data, and issues are fresh on every visit', async () => {
      const p = await as('0500000001'); await until(() => s.count('GET', '/vehicles') === 1, 'badges'); await sleep(200);
      const acc = Object.keys(s.snap.roles.owner.fleet.accident)[0]; s.log.length = 0; await hash(p, '#/accidents/' + acc); await p.locator('.tl li').first().waitFor(); await sleep(200);
      assert(s.log.every((r) => r.path.startsWith('/accidents')), 'extra requests: ' + s.log.map((r) => r.path));
      await hash(p, '#/issues'); await p.locator('.issue-list li').first().waitFor(); const n = await p.locator('.issue-list li').count(); await hash(p, '#/documents'); await p.locator('.fo-list.dc li').first().waitFor();
      const per = `${s.snap.periods[0].from}_${s.snap.periods[0].to}`, v = Object.entries(s.snap.roles.owner.vehicles).find(([k]) => k.endsWith(per))[1];
      v.issues = [{ id: 9001, number: 9001, type: 'BREAKDOWN', description: 'بلاغ جديد من المندوب', unusable: true, stage: { ar: 'جديد', en: 'New', kind: 'OPEN' }, createdAt: '2026-12-24T22:30:00.000Z' }, ...(v.issues ?? [])];
      await hash(p, '#/issues'); const it = p.locator('.issue-list li', { hasText: 'بلاغ جديد من المندوب' }); await it.waitFor(); assert((await p.locator('.issue-list li').count()) === n + 1, 'count');
      const meta = await it.locator('.iss-meta').innerText(); assert(meta.includes('25 ديسمبر 2026'), 'Riyadh day: ' + meta);
      assert(Number(await p.locator('.bar-link[href="#/issues"] .count').innerText()) === n + 1, 'badge');
    });

    await apiStep('api: approvals show the server total, not the capped list', async () => {
      const ap = s.snap.roles.owner.approvals; ap.expensesTotal = 640;
      const p = await as('0500000001'); assert((await p.locator('.bar-link[href="#/expenses"] .count').innerText()) === '640', 'badge'); assert((await p.locator('.tasks').innerText()).includes('640'), 'home task');
      await hash(p, '#/expenses'); const note = p.getByTestId('ap-truncated'); await note.waitFor(); const t = await note.innerText(); assert(t.includes(String(ap.expenses.length)) && t.includes('640'), t);
      assert(!(await p.getByTestId('ap-sum').innerText()).includes('كل الفترات') && (await p.locator('.chip').first().innerText()).includes('640'), 'sum label');
    });

    await apiStep('api: one decision per click, no stray note on approve, rev sent back; a changed expense reloads the list', async () => {
      const ap = s.snap.roles.owner.approvals; ap.expenses.forEach((e, i) => { if (i !== 1) e.rev = 3 + i; e.overrun = false; }); const n = ap.expenses.length;
      const p = await as('0500000001'), ok = p.locator('.decide .primary'); await hash(p, '#/expenses'); await p.locator('.ap-item').first().waitFor(); const g = gate(); const posts = () => s.log.filter((r) => r.method === 'POST' && r.path.startsWith('/approvals/'));
      s.hook = async (r) => { if (r.method === 'POST') await g.wait; return null; };
      await p.locator('#rej-note').fill('سبب كُتب ثم تُرك'); await ok.click(); assert(await ok.isDisabled() && await p.locator('.decide .danger').isDisabled(), 'not locked');
      await p.evaluate(() => { document.querySelector('.decide .primary').click(); document.querySelector('.decide .danger').click(); }); g.open();
      await until(async () => (await p.locator('.ap-item').count()) === n - 1, 'list refresh'); assert(posts().length === 1, 'requests ' + posts().length);
      const body = JSON.parse(posts()[0].raw); assert(!('note' in body) && body.rev === 3, posts()[0].raw);
      // المصروف التالي بلا rev: الحقل لا يُرسل. ثم الخادم يقول إنه تغيّر.
      s.log.length = 0; s.hook = (r) => { if (r.method !== 'POST') return null; ap.expenses[0].total = 123456; return jsonErr(409, 'CONFLICT', 'تغيّر المصروف.', 'Changed.'); };
      await ok.click(); await p.locator('.toast.bad').waitFor(); assert((await p.locator('.toast').innerText()).includes('تغيّر هذا المصروف'), 'message'); assert(!('rev' in JSON.parse(posts()[0].raw)), 'rev invented');
      await until(async () => (await p.locator('.ap-amount bdi').innerText()) === '1,234.56', 'reload'); assert((await p.locator('.ap-item').count()) === n - 1, 'list');
      s.hook = null; await p.locator('#rej-note').fill('مكرر'); await p.locator('.decide .danger').click(); await until(() => posts().length === 2, 'reject'); assert(JSON.parse(posts()[1].raw).note === 'مكرر', 'reason');
    });

    await apiStep('api: contract without a rent amount shows the pricing basis, never 0 or NaN', async () => {
      for (const v of Object.values(s.snap.roles.ops.vehicles)) if (v.contract) v.contract.rentAmount = null;
      const per = `${s.snap.periods[0].from}_${s.snap.periods[0].to}`, id = Object.entries(s.snap.roles.ops.vehicles).find(([k, v]) => k.endsWith(per) && v.contract)[1].vehicle.id;
      const p = await as('0500000002'); await hash(p, '#/contracts'); await p.locator('.row.ct:not(.rhead)').first().waitFor(); const c = await p.locator('.row.ct:not(.rhead) .ct-rent').allInnerTexts(); assert(c.length && c.every((x) => x.includes('—') && !/\d|NaN/.test(x)), c.join('|'));
      for (const tab of ['overview', 'contract', 'expenses']) {
        await hash(p, `#/vehicles/${id}?tab=${tab}`); await p.locator(`#tab-${tab}[aria-selected=true]`).waitFor(); const m = await p.locator('main').innerText(); assert(!/NaN|null|undefined/.test(m), tab);
        if (tab !== 'expenses') assert(/يُحسب (شهريًا|يوميًا|للفترة)/.test(m), 'basis ' + tab);
      }
    });

    await apiStep('api: archived vehicles are a line of their own, so every total adds up (ar, en, 375px and desktop)', async () => {
      const N = (x) => Number(x.replace('−', '-').replace(/[^\d.-]/g, '')), sum = (l) => Math.round(l.reduce((a, x) => a + x, 0) * 100) / 100;
      for (const [lang, name, mobile] of [['ar', 'سيارات مؤرشفة', false], ['en', 'Archived vehicles', true]]) for (const extra of [75050, -20000]) {
        s.reset(); for (const d of Object.values(s.snap.roles.owner.dashboards)) { d.totals.net += extra; d.totals.archivedNet = extra; }
        const p = await as('0500000001', { lang, mobile, width: 375 });
        const eq = (await p.locator('.cost .brk-net dd bdi').allInnerTexts()).map(N); assert(eq.length >= 3 && sum(eq.slice(0, -1)) === eq.at(-1) && eq.includes(extra / 100), 'home ' + eq);
        assert((await p.locator('.cost .brk-net').innerText()).includes(name), 'label');
        await p.locator('.cost .seg button').nth(1).click(); const rows = (await p.locator('.cost .brk-row .brk-v').allInnerTexts()).map(N); assert(sum(rows) === N(await p.locator('.k-money bdi').innerText()), 'by vehicle ' + rows);
        await hash(p, '#/expenses?v=vehicles'); await p.locator('.xt tfoot tr').nth(2).waitFor();
        const foot = (await p.locator('.xt tfoot td.net').allInnerTexts()).map(N), body = (await p.locator('.xt tbody td.net').allInnerTexts()).map(N);
        assert(sum(body) === foot[0] && sum(foot.slice(0, 2)) === foot[2] && foot[1] === extra / 100, 'table ' + foot);
        assert(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, 'overflow');
        if (extra > 0) await p.screenshot({ path: `test-results/archived-${lang}.png`, fullPage: true });
        await hash(p, '#/reports'); await p.locator('.rp-sum').waitFor(); assert(/archived vehicles|لسيارات مؤرشفة/.test(await p.locator('.rp-sum').innerText()), 'reports');
        assert(N(await p.locator('.rp-sum span bdi[dir=ltr]').innerText()) === extra / 100, 'archived amount must be isolated left-to-right');
      }
    });

    await apiStep('api: 413, 429 and gateway errors read clearly in both languages; upload limits are checked first', async () => {
      const id = Object.keys(s.snap.roles.ops.fleet.vehicleDocuments)[0], file = (name, mb = 0) => ({ name, mimeType: 'application/pdf', buffer: Buffer.alloc(mb * 1024 * 1024 || 10, 1) });
      for (const [lang, big, total, many, busy, down] of [['ar', 'أكبر من 8 ميجابايت', '24 ميجابايت', '7 ملفات', 'محاولات كثيرة', 'غير متاح الآن'], ['en', 'larger than 8 MB', '24 MB', '7 files', 'Too many requests', 'not available right now']]) {
        s.reset(); s.me = { ops: { perms: [...s.snap.roles.ops.me.perms, 'documents.manage'] } };
        const p = await as('0500000002', { lang }); await hash(p, `#/vehicles/${id}?tab=documents`);
        const card = p.locator('[data-doc=INSURANCE]'); await card.waitFor(); await card.locator('summary').last().click(); const inp = card.locator('input[type=file]'), go = card.locator('.fo-form button'), err = card.locator('.ferr');
        const shows = async (files, want) => { await inp.setInputFiles(files); await go.click(); await until(async () => (await err.innerText()).includes(want), 'message ' + want); };
        await shows(file('big.pdf', 9), big); await shows([1, 2, 3, 4].map((i) => file(`t${i}.pdf`, 7)), total); await shows([1, 2, 3, 4, 5, 6, 7].map((i) => file(`f${i}.pdf`)), many);
        assert(s.count('POST', '/documents') === 0, 'request sent for refused files');
        await card.locator('input[name=expiryDate]').fill('٢٠٢٧-٠١-٣١'); s.hook = (r) => (r.method === 'POST' ? { status: 413, type: 'text/html', body: '<h1>413</h1>' } : null); await shows(file('a.pdf'), total);
        assert(s.log.find((r) => r.path === '/documents' && r.method === 'POST').raw.includes('2027-01-31'), 'date digits');
        s.hook = (r) => (r.method === 'POST' ? { status: 429, type: 'text/plain', body: 'slow down' } : null); await shows(file('a.pdf'), busy);
        s.hook = (r) => (r.path === '/documents' ? { status: 502, type: 'text/html', body: 'bad gateway' } : null); await hash(p, '#/documents'); await p.locator('.state-box').waitFor(); assert((await p.locator('.state-box').innerText()).includes(down), 'gateway');
        s.hook = null; await p.locator('.state-box button').click(); await p.locator('.fo-list.dc li').first().waitFor();
      }
    });

    await apiStep('api driver: actions without an endpoint point to the full platform; accident day is the Riyadh day', async () => {
      // حساب المندوب في اللقطة بلا حوادث: نستعير حادثًا من سجل المالك
      const O = s.snap.roles.owner.fleet, F = s.snap.roles.driver.fleet, acc = { ...O.accidents.items[0], occurredAt: '2026-12-24T22:30:00.000Z', cost: null };
      F.accidents = { ...F.accidents, items: [acc], total: 1 }; F.accident = { [acc.id]: { ...O.accident[acc.id], occurredAt: acc.occurredAt, cost: null, expenses: null } };
      const p = await page(b, { mobile: true }); await login(p, '0500000003'); await p.waitForURL(/#\/driver/); await p.getByTestId('odo-inapp').waitFor();
      assert((await p.locator('#odo-in').count()) === 0 && !(await p.locator('main').innerText()).includes('النسخة المتصلة'), 'dead form'); await p.screenshot({ path: 'test-results/m-driver-api.png', fullPage: true });
      await hash(p, '#/driver/report'); const box = p.getByTestId('report-inapp'); await box.waitFor(); assert((await p.locator('#iss-desc').count()) === 0 && (await box.locator('a.link').getAttribute('href')) === API, 'report');
      await hash(p, '#/driver/accidents'); const li = p.locator('.fo-list li', { hasText: `#${acc.number}` }); await li.waitFor(); assert((await li.innerText()).includes('25 ديسمبر 2026'), 'list day: ' + await li.innerText());
      await li.locator('a').click(); await p.locator('.fields').waitFor(); assert((await p.locator('.fields').innerText()).includes('25 ديسمبر'), 'detail day');
    });

    await apiStep('missing configuration stops the app; it never turns into the demo', async () => {
      const p = await page(b); await p.route('**/config.js', (r) => r.abort()); await p.goto(WEB); const box = p.locator('.fatal .state-box'); await box.waitFor();
      assert((await p.locator('.role, input').count()) === 0, 'demo or sign-in shown'); await p.locator('.fatal .tb-btn').click(); assert((await box.innerText()).includes('configuration'), 'English');
      await p.unroute('**/config.js'); await p.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.MASAR_CONFIG = {"apiBase":""};' })); await p.reload(); await box.waitFor();
    });
  } finally { s.close(); }
}
