import { countAr, num, t } from './i18n.js';

/** حدود رفع الملفات، نفس حدود الخادم. الفحص هنا يوفّر على المستخدم رفعًا سيُرفض، والخادم يفحص من جديد. */
export const MAX_FILES = 6;
export const MAX_FILE = 8 * 1024 * 1024;
export const MAX_TOTAL = 24 * 1024 * 1024;
const MB = 1024 * 1024;

export const limitsText = () => t(`حتى ${num(MAX_FILES)} ملفات، ${num(MAX_FILE / MB)} ميجابايت للملف و${num(MAX_TOTAL / MB)} ميجابايت للمجموع.`, `Up to ${num(MAX_FILES)} files, ${num(MAX_FILE / MB)} MB each and ${num(MAX_TOTAL / MB)} MB in total.`);
/** سبب رفض الملفات قبل إرسالها، أو نص فارغ إن كانت ضمن الحد */
export function filesProblem(list: ArrayLike<File> | null | undefined): string {
  const files = Array.from(list ?? []);
  if (files.length > MAX_FILES) return t(`اخترت ${countAr(files.length, 'ملفًا واحدًا', 'ملفين', 'ملفات', 'ملفًا', 'ملف')}، والحد ${num(MAX_FILES)} في المرة الواحدة.`, `You chose ${num(files.length)} files; the limit is ${num(MAX_FILES)} at a time.`);
  const big = files.find((f) => f.size > MAX_FILE);
  if (big) return t(`الملف «${big.name}» أكبر من ${num(MAX_FILE / MB)} ميجابايت.`, `“${big.name}” is larger than ${num(MAX_FILE / MB)} MB.`);
  if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL) return t(`مجموع الملفات أكبر من ${num(MAX_TOTAL / MB)} ميجابايت. ارفعها على مرتين.`, `The files total more than ${num(MAX_TOTAL / MB)} MB. Upload them in two goes.`);
  return '';
}
