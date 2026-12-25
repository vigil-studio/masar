export type Lang = 'ar' | 'en';
/**
 * نوعان مختلفان من التواريخ حتى لا يُخلط بينهما عند العرض:
 * - Day: يوم بتوقيت الرياض بصيغة YYYY-MM-DD (تواريخ العقود والفترات والوثائق).
 * - Instant: لحظة ISO بتوقيت UTC من الخادم (قراءة عداد، بلاغ، حادث، رفع ملف). تُحوَّل لتوقيت الرياض قبل العرض.
 */
export type Day = string & { readonly __day: unique symbol };
export type Instant = string & { readonly __instant: unique symbol };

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
/** فاصل عناصر القائمة حسب اللغة */
export const sep = () => t('، ', ', ');

/* ---------- الأرقام المكتوبة بلوحة عربية أو فارسية ---------- */
/** يحوّل الأرقام العربية (٠-٩) والفارسية (۰-۹) إلى لاتينية. يُطبَّق على كل إدخال رقمي وكل نص بحث. */
export const normDigits = (s: string) => s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
/** نص بحث موحّد: أرقام لاتينية وحروف صغيرة */
export const needle = (s: string) => normDigits(s).trim().toLowerCase();
const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
/** ترتيب السيارات برقمها كما في الخادم: 2 قبل 10، وA2 قبل A10 */
export const byCode = (a: { code: string }, b: { code: string }) => natural.compare(a.code, b.code) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
/** عدد صحيح موجب من إدخال المستخدم. أي فاصلة أو كسر أو حرف يُرفض (null) ولا يُحذف بصمت. */
export function wholeNumber(s: string): number | null {
  const v = normDigits(s).trim();
  return /^\d{1,9}$/.test(v) ? Number(v) : null;
}

/* ---------- التواريخ ---------- */
/** يوم صحيح بصيغة YYYY-MM-DD بسنة من أربع خانات (نفس شرط الخادم) */
export function isDay(s: unknown): s is Day {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
const riyadhDay = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' });
/** اليوم الذي تقع فيه اللحظة بتوقيت الرياض. يُجمَّع من الأجزاء، فلا يعتمد على ترتيب صيغة اللغة في المتصفح. */
export function dayIn(at: Instant | Date): Day {
  const p = Object.fromEntries(riyadhDay.formatToParts(typeof at === 'string' ? new Date(at) : at).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}` as Day;
}
export const today = () => dayIn(new Date());
const MA = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const ME = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** يوم مسجَّل (YYYY-MM-DD). للحظات ISO استخدم dayOf حتى لا يظهر اليوم السابق بين 00:00 و03:00 بتوقيت الرياض. */
export function day(d: Day) { const [y, m, dd] = d.split('-').map(Number); return lang === 'ar' ? `${dd} ${MA[m - 1]} ${y}` : `${ME[m - 1]} ${dd}, ${y}`; }
/** يوم اللحظة بتوقيت الرياض، مع السنة */
export const dayOf = (at: Instant) => day(dayIn(at));
/** نص من الخادم قد يحوي تواريخ ISO: نعرضها بصيغة مقروءة حتى لا تنكسر في الاتجاه */
export const prose = (s: string) => s.replace(/\(?(\d{4}-\d{2}-\d{2})\)?/g, (m, d: string) => (isDay(d) ? day(d) : m));

/* ---------- المعدود ---------- */
const arRule = new Intl.PluralRules('ar');
/**
 * معدود عربي سليم: واحد، اثنان، 3–10 جمع، 11–99 مفرد منصوب، والمئات مفرد مجرور.
 * `hundred` اختياري: يُكتب حين يختلف رسم المفرد المجرور عن المنصوب (طلبًا / طلب).
 */
export function countAr(n: number, one: string, two: string, few: string, many: string, hundred = many) {
  if (n === 1) return one;
  if (n === 2) return two;
  const c = arRule.select(n);
  return `${num(n)} ${c === 'few' ? few : c === 'many' ? many : hundred}`;
}
/** معدود إنجليزي: مفرد للواحد وجمع لغيره */
export const countEn = (n: number, one: string, other: string) => `${num(n)} ${n === 1 ? one : other}`;
/** عدد + كلمة "سيارة" بصيغة صحيحة */
export const cars = (n: number) => t(countAr(n, 'سيارة واحدة', 'سيارتان', 'سيارات', 'سيارة'), countEn(n, 'vehicle', 'vehicles'));
/** عدد + كلمة "طلب" */
export const orders = (n: number) => t(countAr(n, 'طلب واحد', 'طلبان', 'طلبات', 'طلبًا', 'طلب'), countEn(n, 'order', 'orders'));
/** المدة المتبقية أو المنقضية بالأيام */
export const daysLeft = (n: number) => t(`باقي ${countAr(n, 'يوم واحد', 'يومان', 'أيام', 'يومًا', 'يوم')}`, `${countEn(n, 'day', 'days')} left`);
export const daysAgo = (n: number) => t(countAr(n, 'يوم واحد', 'يومين', 'أيام', 'يومًا', 'يوم'), countEn(n, 'day', 'days'));

export function period(p: { from: Day; to: Day }) {
  const [fy, fm, fd] = p.from.split('-').map(Number); const [ty, tm, td] = p.to.split('-').map(Number);
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  if (fy === ty && fm === tm && fd === 1 && td === last) return lang === 'ar' ? `${MA[fm - 1]} ${fy}` : `${ME[fm - 1]} ${fy}`;
  return `${day(p.from)} – ${day(p.to)}`;
}
/** وقت محلي بتوقيت الرياض. السنة تُكتب حين تختلف عن السنة الحالية، فلا يلتبس سجل قديم. */
export function dateTime(iso: Instant) {
  const d = new Date(iso);
  const otherYear = dayIn(d).slice(0, 4) !== today().slice(0, 4);
  return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB', { timeZone: 'Asia/Riyadh', day: 'numeric', month: 'short', year: otherYear ? 'numeric' : undefined, hour: '2-digit', minute: '2-digit' }).format(d);
}
