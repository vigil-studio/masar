/**
 * فحص عنوان الخادم. يُستخدم في موضعين بالمنطق نفسه:
 * - scripts/build.mjs عند بناء النشر (يرفض البناء).
 * - main.ts عند التشغيل: نسخة مبنية لخادم محلي لا تعمل إذا نُشرت على نطاق عام، حتى لو بُنيت بلا فحص النشر.
 * بلا DOM، حتى يعمل في Node وفي المتصفح.
 */

/** IPv4 خاص أو محجوز: الجهاز نفسه، شبكة محلية، link-local، CGNAT، أو عنوان غير قابل للتوجيه */
function privateV4(o: number[]) {
  const [a, b] = o;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
    || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

/** هل الاسم يشير إلى الجهاز نفسه أو شبكة خاصة أو اسم داخلي؟ يُفحص اسم المضيف بعد تحليل الرابط، لا بدايته النصية. */
export function isLocalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;
  if (h.includes(':')) { // IPv6
    if (h === '::' || h === '::1') return true;
    const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h); // IPv4 داخل IPv6
    if (mapped) { const hi = parseInt(mapped[1], 16), lo = parseInt(mapped[2], 16); return privateV4([hi >> 8, hi & 255, lo >> 8, lo & 255]); }
    const first = parseInt(h.split(':')[0] || '0', 16);
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80; // fc00::/7 محلي فريد، fe80::/10 link-local
  }
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return privateV4(h.split('.').map(Number));
  if (!h.includes('.')) return true; // اسم بلا نطاق (localhost، اسم جهاز في الشبكة)
  return /\.(localhost|local|internal|lan|home|corp|intranet|test|invalid|example|home\.arpa)$/.test(h);
}

/** رابط خادم صالح شكلًا: http أو https، بلا بيانات دخول ولا استعلام. يرجع سبب الرفض بالإنجليزية أو null. */
export function baseProblem(apiBase: string): string | null {
  let u: URL;
  try { u = new URL(apiBase); } catch { return 'is not a valid URL'; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return 'must be an http(s) URL';
  if (u.username || u.password) return 'must not contain credentials';
  if (u.search || u.hash) return 'must not contain a query or fragment';
  return null;
}

/** شرط النشر: https عام. يرجع سبب الرفض بالإنجليزية أو null إن كان العنوان صالحًا للنشر. */
export function publishProblem(apiBase: string): string | null {
  const bad = baseProblem(apiBase);
  if (bad) return bad;
  const u = new URL(apiBase);
  if (u.protocol !== 'https:') return 'must use https';
  if (isLocalHost(u.hostname)) return 'points to a local or private host';
  return null;
}
