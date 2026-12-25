/**
 * خادم وهمي محلي لاختبار وضع API: يعيد بيانات اللقطة المصطنعة بشكل ردود /api/v1 نفسها.
 * للاختبار فقط. لا يمثل صلاحيات الخادم الحقيقي ولا حساباته.
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

export const API_PORT = 4792;
const clone = (x) => JSON.parse(JSON.stringify(x));
const load = () => JSON.parse(readFileSync('src/demo-data.json', 'utf8'));
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
export const jsonErr = (status, code, ar, en) => ({ status, body: { error: { code, ar, en } } });

/** `hook(req)` يستطيع تأخير الرد أو استبداله، و`log` يسجل كل طلب، و`me` يعدّل صلاحيات الدور أو حسابه. */
export function stub() {
  const snap = load();
  const s = { snap, log: [], hook: null, me: {} };

  const periodOf = (r) => {
    const from = r.q.get('from') ?? snap.periods[0].from, to = r.q.get('to') ?? snap.periods[0].to;
    if (!isDay(from) || !isDay(to)) throw jsonErr(400, 'BAD_DATE', 'تاريخ غير صحيح.', 'Invalid date.');
    const p = snap.periods.find((x) => x.from === from && x.to === to) ?? snap.periods[0];
    return { key: `${p.from}_${p.to}`, over: { from, to } };
  };
  function answer(r) {
    if (r.path === '/auth/login') {
      const b = JSON.parse(r.raw), who = { '0500000001': 'owner', '0500000002': 'ops', '0500000003': 'driver' }[b.phone];
      if (!who) throw jsonErr(400, 'BAD_LOGIN', 'رقم الجوال أو كلمة المرور غير صحيحة.', 'Wrong mobile number or password.');
      return { token: `${who}-${'x'.repeat(24)}`, device: 'device-stub', mustChangePassword: !!s.me[who]?.user?.mustChangePassword, expiresIn: 8 * 3600 };
    }
    if (r.path === '/auth/logout') return { ok: true };
    const R = snap.roles[r.role];
    if (!R) throw jsonErr(401, 'UNAUTHENTICATED', 'سجّل الدخول.', 'Sign in.');
    const me = { ...clone(R.me), ...s.me[r.role], company: { ...R.me.company, isDemo: s.me.isDemo ?? false } };
    if (r.path === '/me') return me;
    if (me.user.mustChangePassword) throw jsonErr(400, 'MUST_CHANGE_PASSWORD', 'غيّر كلمة المرور المؤقتة أولًا.', 'Change your temporary password first.');
    const one = /^\/vehicles\/(\d+)$/.exec(r.path);
    if (r.path === '/dashboard' || r.path === '/vehicles' || one) {
      if (!me.perms.includes('vehicles.view')) throw jsonErr(403, 'FORBIDDEN', 'غير مسموح.', 'Not allowed.');
      const { key, over } = periodOf(r);
      if (r.path === '/dashboard') return { ...R.dashboards[key], ...over };
      if (one) return { ...R.vehicles[`${one[1]}_${key}`], ...over };
      return { ...over, items: Object.entries(R.vehicles).filter(([k]) => k.endsWith(key)).map(([, v]) => ({ ...v, ...over })) };
    }
    if (r.path === '/approvals') return R.approvals;
    if (r.path.startsWith('/approvals/expenses/')) {
      const id = Number(r.path.split('/').pop()), b = JSON.parse(r.raw);
      R.approvals.expenses = R.approvals.expenses.filter((e) => e.id !== id);
      return { id, status: b.decision === 'approve' ? 'APPROVED' : 'REJECTED' };
    }
    if (r.path === '/accidents') return R.fleet.accidents;
    if (/^\/accidents\/\d+$/.test(r.path)) return R.fleet.accident[r.path.split('/')[2]];
    if (r.path === '/documents') return R.fleet.documents;
    if (/^\/vehicles\/\d+\/documents$/.test(r.path)) return R.fleet.vehicleDocuments[r.path.split('/')[2]];
    if (r.path === '/integrations') return R.fleet.integrations;
    if (r.path === '/driver/home') return R.home;
    throw jsonErr(404, 'NOT_FOUND', 'غير موجود.', 'Not found.');
  }

  const server = createServer(async (req, res) => {
    const cors = { 'Access-Control-Allow-Origin': req.headers.origin ?? '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Masar-Device', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    res.on('error', () => {});
    if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return; }
    try {
      const chunks = []; for await (const c of req) chunks.push(c);
      const url = new URL(req.url, 'http://x'), auth = req.headers.authorization ?? null;
      const r = { method: req.method, path: url.pathname.replace('/api/v1', ''), q: url.searchParams, role: (auth ?? '').replace('Bearer ', '').split('-')[0], type: req.headers['content-type'] ?? '', auth, raw: Buffer.concat(chunks).toString('utf8') };
      s.log.push(r);
      let out = await s.hook?.(r);
      if (!out) try { out = { status: 200, body: answer(r) }; } catch (e) { out = e.status ? e : jsonErr(500, 'STUB', String(e), String(e)); }
      res.writeHead(out.status, { ...cors, 'Content-Type': out.type ?? 'application/json' }).end(out.type ? out.body : JSON.stringify(out.body ?? null));
    } catch { res.destroy(); } // المتصفح ألغى الطلب
  });
  s.reset = () => { Object.assign(snap, load()); s.log.length = 0; s.hook = null; s.me = {}; };
  s.count = (method, path) => s.log.filter((r) => r.method === method && r.path === path).length;
  s.listen = () => new Promise((ok, no) => { server.once('error', no); server.listen(API_PORT, '127.0.0.1', ok); });
  s.close = () => { server.closeAllConnections(); server.close(); };
  return s;
}
