// يولّد src/icons.ts من مكتبة Lucide (رخصة ISC) لأيقونات محددة فقط، بلا اعتماد وقت التشغيل.
import { writeFileSync } from 'node:fs';
import * as lucide from 'lucide';
const names = ['LayoutDashboard', 'FolderOpen', 'Cable', 'Car', 'CarFront', 'ClipboardCheck', 'Wrench', 'Gauge', 'FileText', 'Receipt', 'Users', 'Settings', 'Bell', 'Search',
  'Languages', 'LogOut', 'ChevronLeft', 'ChevronRight', 'ChevronDown', 'ArrowUpDown', 'TriangleAlert', 'CircleAlert', 'Check', 'X', 'Camera', 'Plus',
  'History', 'ShieldCheck', 'CalendarDays', 'Route', 'Info', 'UserRound', 'ArrowLeft', 'ArrowRight', 'Building2', 'ImagePlus', 'Undo2', 'Clock',
  'CircleCheck', 'KeyRound', 'Fuel', 'House', 'Smartphone', 'Lock', 'List', 'Map', 'MapPin', 'ChartColumn', 'Menu', 'ArrowUpRight', 'Wallet', 'Ellipsis'];
const out = {};
for (const n of names) { if (!lucide[n]) throw new Error('missing icon ' + n); out[n] = lucide[n]; }
writeFileSync('src/icons.ts', `// مولّد من lucide (ISC License, https://lucide.dev). لا تعدّله يدويًا: node scripts/icons.mjs\nexport type IconNode = [string, Record<string, string | number>][];\nexport const ICONS: Record<string, IconNode> = ${JSON.stringify(out)};\nexport type IconName = ${names.map((n) => `'${n}'`).join(' | ')};\n`);
console.log('icons:', names.length);
