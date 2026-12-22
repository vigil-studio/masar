import { t } from './i18n.js';
import type { Custody } from './api.js';

/** حالة تشغيلية موحّدة للعرض: تشتق من حالة السيارة والعهدة (نفس منطق fleetCounts في الخادم). */
export type FleetState = 'working' | 'available' | 'reserved' | 'stopped';
export function fleetState(op: string, c: Custody): FleetState {
  if (op !== 'ACTIVE') return 'stopped';
  if (c?.status === 'ACTIVE' || c?.status === 'RETURN_REQUESTED') return 'working';
  if (c?.status === 'PENDING_PICKUP') return 'reserved';
  return 'available';
}
export const stateLabel = (s: FleetState) => ({ working: t('عاملة', 'Working'), available: t('متاحة', 'Available'), reserved: t('بانتظار الاستلام', 'Awaiting pickup'), stopped: t('متوقفة', 'Stopped') })[s];
export function detailLabel(op: string, c: Custody) {
  if (op === 'IN_REPAIR') return t('قيد الإصلاح', 'In repair');
  if (op === 'STOPPED') return t('متوقفة', 'Stopped');
  if (op === 'OUT_OF_SERVICE') return t('خارج الخدمة', 'Out of service');
  if (c?.status === 'RETURN_REQUESTED') return t('طلب تسليم', 'Return requested');
  if (c?.status === 'PENDING_PICKUP') return t('بانتظار الاستلام', 'Awaiting pickup');
  if (c?.status === 'ACTIVE') return t('مع مندوب', 'With driver');
  return t('متاحة', 'Available');
}
/** الجاهزية التشغيلية وحدها، بلا خلط مع العهدة. */
export const opLabel = (op: string) => ({ ACTIVE: t('صالحة للتشغيل', 'Roadworthy'), IN_REPAIR: t('قيد الإصلاح', 'In repair'), STOPPED: t('متوقفة', 'Stopped'), OUT_OF_SERVICE: t('خارج الخدمة', 'Out of service') } as Record<string, string>)[op] ?? op;
export const ordersLabel = (s: string) => ({ OK: t('مكتمل', 'Complete'), NO_ORDERS: t('لا طلبات في الفترة', 'No orders in period'), NO_REPORT: t('لا يوجد تقرير طلبات', 'No orders report'), INCOMPLETE: t('بيانات الطلبات ناقصة', 'Orders data incomplete') } as Record<string, string>)[s] ?? s;
export const serviceLabel = (s: string) => ({ PERIODIC_MAINTENANCE: t('الصيانة الدورية', 'Periodic maintenance'), BREAKDOWN_REPAIR: t('إصلاح الأعطال', 'Breakdown repair'), TIRES: t('الإطارات', 'Tyres'), INSURANCE: t('التأمين', 'Insurance'), ROADSIDE: t('المساعدة على الطريق', 'Roadside assistance'), REPLACEMENT: t('سيارة بديلة', 'Replacement car'), OTHER: t('أخرى', 'Other') } as Record<string, string>)[s] ?? s;
export const issueType = (s: string) => ({ BREAKDOWN: t('عطل', 'Breakdown'), PERIODIC: t('صيانة دورية', 'Periodic service'), ACCIDENT: t('حادث', 'Accident'), TIRES: t('إطارات', 'Tyres'), DAMAGE: t('ضرر', 'Damage'), OTHER: t('أخرى', 'Other') } as Record<string, string>)[s] ?? s;
export const custodyLabel = (s: string) => ({ PENDING_PICKUP: t('بانتظار الاستلام', 'Awaiting pickup'), ACTIVE: t('بعهدة المندوب', 'With driver'), RETURN_REQUESTED: t('طلب تسليم', 'Return requested'), CLOSED: t('مُسلّمة', 'Returned'), CANCELLED: t('ملغاة', 'Cancelled') } as Record<string, string>)[s] ?? s;
export const basisLabel = (s: string) => ({ MONTHLY: t('شهريًا', 'per month'), DAILY: t('يوميًا', 'per day'), FIXED_PERIOD: t('للفترة', 'for the period') } as Record<string, string>)[s] ?? '';
