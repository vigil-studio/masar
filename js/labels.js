import { t } from './i18n.js';
export function fleetState(op, c) {
    if (op !== 'ACTIVE')
        return 'stopped';
    if (c?.status === 'ACTIVE' || c?.status === 'RETURN_REQUESTED')
        return 'working';
    if (c?.status === 'PENDING_PICKUP')
        return 'reserved';
    return 'available';
}
export const stateLabel = (s) => ({ working: t('عاملة', 'Working'), available: t('متاحة', 'Available'), reserved: t('بانتظار الاستلام', 'Awaiting pickup'), stopped: t('متوقفة', 'Stopped') })[s];
export function detailLabel(op, c) {
    if (op === 'IN_REPAIR')
        return t('قيد الإصلاح', 'In repair');
    if (op === 'STOPPED')
        return t('متوقفة', 'Stopped');
    if (op === 'OUT_OF_SERVICE')
        return t('خارج الخدمة', 'Out of service');
    if (c?.status === 'RETURN_REQUESTED')
        return t('طلب تسليم', 'Return requested');
    if (c?.status === 'PENDING_PICKUP')
        return t('بانتظار الاستلام', 'Awaiting pickup');
    if (c?.status === 'ACTIVE')
        return t('مع مندوب', 'With driver');
    return t('متاحة', 'Available');
}
/** الجاهزية التشغيلية وحدها، بلا خلط مع العهدة. */
export const opLabel = (op) => ({ ACTIVE: t('صالحة للتشغيل', 'Roadworthy'), IN_REPAIR: t('قيد الإصلاح', 'In repair'), STOPPED: t('متوقفة', 'Stopped'), OUT_OF_SERVICE: t('خارج الخدمة', 'Out of service') }[op] ?? op);
export const ordersLabel = (s) => ({ OK: t('مكتمل', 'Complete'), NO_ORDERS: t('لا طلبات في الفترة', 'No orders in period'), NO_REPORT: t('لا يوجد تقرير طلبات', 'No orders report'), INCOMPLETE: t('بيانات الطلبات ناقصة', 'Orders data incomplete') }[s] ?? s);
export const serviceLabel = (s) => ({ PERIODIC_MAINTENANCE: t('الصيانة الدورية', 'Periodic maintenance'), BREAKDOWN_REPAIR: t('إصلاح الأعطال', 'Breakdown repair'), TIRES: t('الإطارات', 'Tyres'), INSURANCE: t('التأمين', 'Insurance'), ROADSIDE: t('المساعدة على الطريق', 'Roadside assistance'), REPLACEMENT: t('سيارة بديلة', 'Replacement car'), OTHER: t('أخرى', 'Other') }[s] ?? s);
export const issueType = (s) => ({ BREAKDOWN: t('عطل', 'Breakdown'), PERIODIC: t('صيانة دورية', 'Periodic service'), ACCIDENT: t('حادث', 'Accident'), TIRES: t('إطارات', 'Tyres'), DAMAGE: t('ضرر', 'Damage'), OTHER: t('أخرى', 'Other') }[s] ?? s);
export const custodyLabel = (s) => ({ PENDING_PICKUP: t('بانتظار الاستلام', 'Awaiting pickup'), ACTIVE: t('بعهدة المندوب', 'With driver'), RETURN_REQUESTED: t('طلب تسليم', 'Return requested'), CLOSED: t('مُسلّمة', 'Returned'), CANCELLED: t('ملغاة', 'Cancelled') }[s] ?? s);
export const basisLabel = (s) => ({ MONTHLY: t('شهريًا', 'per month'), DAILY: t('يوميًا', 'per day'), FIXED_PERIOD: t('للفترة', 'for the period') }[s] ?? '');
export const accidentStatus = (s) => ({ NEW: t('جديد', 'New'), REVIEW: t('قيد المراجعة', 'Under review'), FOLLOW_UP: t('قيد المتابعة', 'In follow-up'), CLOSED: t('مغلق', 'Closed') }[s] ?? s);
export const docType = (s) => ({ OPERATION_CARD: t('بطاقة التشغيل', 'Operating card'), INSURANCE: t('التأمين', 'Insurance'), PERIODIC_INSPECTION: t('الفحص الدوري', 'Periodic inspection'), VEHICLE_LICENSE: t('رخصة السير', 'Vehicle registration (Istimara)') }[s] ?? s);
export const docStatus = (s) => ({ VALID: t('سارية', 'Valid'), EXPIRING: t('قريبة الانتهاء', 'Expiring soon'), EXPIRED: t('منتهية', 'Expired'), NO_EXPIRY: t('تاريخ الانتهاء غير مسجّل', 'Expiry date not recorded'), MISSING: t('غير مرفوعة', 'Not uploaded') }[s] ?? s);
export const expenseStatus = (s) => ({ PENDING: t('بانتظار الاعتماد', 'Pending'), APPROVED: t('معتمد', 'Approved'), REJECTED: t('مرفوض', 'Rejected') }[s] ?? s);
export const providerLabel = (s) => ({ WAIE: t('إدريس — نظام واعي', 'Aldrees — WAIE'), PETROAPP: t('بتروآب', 'PetroApp'), AWTL: t('AWTL — التتبّع', 'AWTL — tracking'), DEMO: t('مزوّد وقود تجريبي (أ)', 'Demo fuel provider (A)'), DEMO2: t('مزوّد وقود تجريبي (ب)', 'Demo fuel provider (B)') }[s] ?? s);
