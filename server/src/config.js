import path from 'node:path';

const minutes = (value, fallback) => {
  const m = /^(\d{2}):(00|30)$/.exec(value || fallback);
  if (!m || +m[1] > 24) throw new Error(`เวลาไม่ถูกต้อง: ${value} (ใช้รูปแบบ 08:00 หรือ 08:30)`);
  return +m[1] * 60 + +m[2];
};

const env = process.env;

export const config = {
  port: Number(env.PORT || 3001),
  timezone: env.APP_TIMEZONE || 'Asia/Bangkok',
  open: minutes(env.OPEN_TIME, '08:00'),
  close: minutes(env.CLOSE_TIME, '18:00'),
  slot: 30,
  maxDays: Number(env.MAX_DAYS_AHEAD || 90),
  adminEmail: (env.ADMIN_EMAIL || 'admin@example.com').trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  allowedDomains: (env.ALLOWED_EMAIL_DOMAINS || '')
    .split(',').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean),
  cookieSecure: env.COOKIE_SECURE === 'true',
  trustProxy: Number(env.TRUST_PROXY || 0),
  dbPath: env.DB_PATH || path.join(import.meta.dirname, '../data/booking.db'),
};

if (config.open >= config.close) throw new Error('OPEN_TIME ต้องมาก่อน CLOSE_TIME');

/** วันที่และเวลาปัจจุบันตามเขตเวลาของสำนักงาน ไม่ขึ้นกับเขตเวลาของเครื่องเซิร์ฟเวอร์ */
export function officeNow() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: config.timezone, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minute: +p.hour * 60 + +p.minute };
}

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
