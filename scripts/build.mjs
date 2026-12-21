// يبني dist/: يضيف الإعداد (عنوان API) وسياسة CSP المناسبة، وينسخ الملفات العامة وبيانات العرض.
// MASAR_API_BASE فارغ = عرض تجريبي. لا يُقبل localhost أو عنوان شبكة محلية في بناء النشر.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';

const api = (process.env.MASAR_API_BASE ?? '').trim().replace(/\/$/, '');
const forPublish = process.env.MASAR_PUBLISH === '1';
if (api) {
  const u = new URL(api);
  const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(u.hostname) || u.hostname.endsWith('.local');
  if (forPublish && (local || u.protocol !== 'https:')) throw new Error(`MASAR_API_BASE must be a public https URL for publishing, got ${api}`);
}
rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/js', { recursive: true });
cpSync('public', 'dist', { recursive: true });
cpSync('.build/js', 'dist/js', { recursive: true });
if (!api) cpSync('src/demo-data.json', 'dist/demo-data.json');
const connect = api ? `'self' ${new URL(api).origin}` : `'self'`;
const csp = `default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:; connect-src ${connect}; base-uri 'none'; form-action 'none'`;
const html = readFileSync('index.html', 'utf8').replace('%CSP%', csp);
writeFileSync('dist/index.html', html);
writeFileSync('dist/config.js', `window.MASAR_CONFIG = ${JSON.stringify({ apiBase: api })};\n`);
writeFileSync('dist/.nojekyll', '');
writeFileSync('dist/robots.txt', 'User-agent: *\nDisallow: /\n');
if (!existsSync('dist/js/main.js')) throw new Error('missing main.js');
console.log(api ? `built for API ${api}` : 'built in DEMO mode (no API)');
