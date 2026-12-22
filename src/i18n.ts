export type Lang = 'ar' | 'en';
let lang: Lang = localStorage.getItem('masar-lang') === 'en' ? 'en' : 'ar';
export const getLang = () => lang;
export function setLang(l: Lang) { lang = l; localStorage.setItem('masar-lang', l); applyLang(); }
export const t = (ar: string, en: string) => (lang === 'ar' ? ar : en);
export const tl = (o: { ar: string; en: string }) => (lang === 'ar' ? o.ar : o.en);
export function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}
const n0 = new Intl.NumberFormat('en-US');
const n2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (n: number) => n0.format(n);
/** المبالغ بالهللات. الأرقام لاتينية في اللغتين (قرار المنصة). */
export const money = (h: number) => n2.format(h / 100);
export const sar = (h: number) => `${money(h)} ${t('ر.س', 'SAR')}`;
export const cur = () => t('ر.س', 'SAR');
const MA = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const ME = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function day(d: string) { const [y, m, dd] = d.slice(0, 10).split('-').map(Number); return lang === 'ar' ? `${dd} ${MA[m - 1]} ${y}` : `${ME[m - 1]} ${dd}, ${y}`; }
/** نص من الخادم قد يحوي تواريخ ISO: نعرضها بصيغة مقروءة حتى لا تنكسر في الاتجاه */
export const prose = (s: string) => s.replace(/\(?(\d{4}-\d{2}-\d{2})\)?/g, (_m, d: string) => day(d));
/** معدود عربي سليم: واحد، اثنان، 3–10 جمع، وما فوقها مفرد */
export const countAr = (n: number, one: string, two: string, few: string, many: string) => (n === 1 ? one : n === 2 ? two : `${num(n)} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`);
/** عدد + كلمة "سيارة" بصيغة صحيحة */
export function cars(n: number) {
  if (lang === 'en') return `${num(n)} ${n === 1 ? 'vehicle' : 'vehicles'}`;
  if (n === 1) return 'سيارة واحدة'; if (n === 2) return 'سيارتان';
  return `${num(n)} ${n >= 3 && n <= 10 ? 'سيارات' : 'سيارة'}`;
}
export function dayShort(d: string) { const [, m, dd] = d.slice(0, 10).split('-').map(Number); return lang === 'ar' ? `${dd} ${MA[m - 1]}` : `${ME[m - 1]} ${dd}`; }
export function period(p: { from: string; to: string }) {
  const [fy, fm, fd] = p.from.split('-').map(Number); const [ty, tm, td] = p.to.split('-').map(Number);
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  if (fy === ty && fm === tm && fd === 1 && td === last) return lang === 'ar' ? `${MA[fm - 1]} ${fy}` : `${ME[fm - 1]} ${fy}`;
  return `${day(p.from)} – ${day(p.to)}`;
}
/** وقت محلي بتوقيت الرياض */
export function dateTime(iso: string) {
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
