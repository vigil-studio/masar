// يبني dist/: يضيف الإعداد (الوضع وعنوان API) وسياسة CSP المناسبة، وينسخ الملفات العامة وبيانات العرض.
// MASAR_API_BASE فارغ = عرض تجريبي. لا يُقبل عنوان محلي أو شبكة خاصة أو http في بناء النشر (MASAR_PUBLISH=1).
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { baseProblem, publishProblem } from '../.build/js/hosts.js';

const api = (process.env.MASAR_API_BASE ?? '').trim().replace(/\/+$/, '');
const mode = api ? 'api' : 'demo';
if (api) {
  // الفحص نفسه الذي تعيده الواجهة عند التشغيل (src/hosts.ts)
  const problem = process.env.MASAR_PUBLISH === '1' ? publishProblem(api) : baseProblem(api);
  if (problem) throw new Error(`MASAR_API_BASE ${problem}: ${api}`);
}
// وصف الصفحة ورسالة noscript حسب الوضع: النسخة المتصلة لا تُوصف بأنها عرض ببيانات مصطنعة
const text = {
  demo: { DESCRIPTION: 'مسار | MASAR by VIGIL — عرض تجريبي لمنصة مراقبة سيارات التوصيل وتكاليفها، ببيانات مصطنعة.', NOSCRIPT: 'يتطلب هذا العرض تفعيل JavaScript. · This demo requires JavaScript.' },
  api: { DESCRIPTION: 'مسار | MASAR by VIGIL — منصة مراقبة سيارات التوصيل وتكاليفها.', NOSCRIPT: 'تتطلب هذه الصفحة تفعيل JavaScript. · This page requires JavaScript.' },
}[mode];
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/js', { recursive: true });
cpSync('public', 'dist', { recursive: true });
cpSync('.build/js', 'dist/js', { recursive: true });
if (mode === 'demo') cpSync('src/demo-data.json', 'dist/demo-data.json');
const connect = api ? `'self' ${new URL(api).origin}` : `'self'`;
const csp = `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src ${connect}; base-uri 'none'; form-action 'none'`;
const html = readFileSync('index.html', 'utf8').replace(/%(CSP|DESCRIPTION|NOSCRIPT)%/g, (_, k) => ({ CSP: csp, ...text })[k]);
writeFileSync('dist/index.html', html);
// الوضع صريح: الواجهة لا تستنتج العرض التجريبي من إعداد ناقص
writeFileSync('dist/config.js', `window.MASAR_CONFIG = ${JSON.stringify({ mode, apiBase: api })};\n`);
writeFileSync('dist/.nojekyll', '');
writeFileSync('dist/robots.txt', 'User-agent: *\nDisallow: /\n');
if (!existsSync('dist/js/main.js')) throw new Error('missing main.js');
console.log(api ? `built for API ${api}` : 'built in DEMO mode (no API)');
