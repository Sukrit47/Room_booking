import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import { authRouter, loadUser } from './auth.js';
import { bookingsRouter } from './bookings.js';
import { config, officeNow } from './config.js';
import { HttpError } from './errors.js';
import { EQUIPMENT, ROOM_TYPES, roomsRouter } from './rooms.js';
import { usersRouter } from './users.js';

export const app = express();
app.set('trust proxy', config.trustProxy);
app.use(helmet({
  // เปิดเฉพาะเมื่อใช้ HTTPS ไม่อย่างนั้นการใช้งานผ่าน http ในวง LAN จะโหลดไฟล์ไม่ได้
  strictTransportSecurity: config.cookieSecure,
  contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.cookieSecure ? [] : null } },
}));

const api = express.Router();
api.use(express.json({ limit: '20kb' }));
api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
api.use(loadUser);
api.get('/config', (_req, res) => {
  const { open, close, slot, maxDays, allowedDomains } = config;
  res.json({ open, close, slot, maxDays, allowedDomains, now: officeNow(), roomTypes: ROOM_TYPES, equipment: EQUIPMENT });
});
api.use('/auth', authRouter);
api.use('/rooms', roomsRouter);
api.use('/bookings', bookingsRouter);
api.use('/users', usersRouter);
api.use((_req, _res, next) => next(new HttpError(404, 'ไม่พบ API นี้')));
app.use('/api', api);

// production: เสิร์ฟหน้าเว็บที่ build แล้วจากเซิร์ฟเวอร์เดียวกัน
const dist = path.join(import.meta.dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  const message = err instanceof HttpError ? err.message : status < 500 ? 'คำขอไม่ถูกต้อง' : 'เซิร์ฟเวอร์ขัดข้อง ลองใหม่อีกครั้ง';
  res.status(status).json({ error: message });
});
