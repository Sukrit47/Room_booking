import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from './db.js';
import { HttpError } from './errors.js';
import { requireAdmin } from './auth.js';
import { hashPassword } from './password.js';
import { officeNow } from './config.js';

export const usersRouter = Router();
usersRouter.use(requireAdmin);

const find = (id) => {
  const user = db.prepare('SELECT id, name, email, role FROM users WHERE id = ?').get(Number(id) || 0);
  if (!user) throw new HttpError(404, 'ไม่พบผู้ใช้นี้');
  return user;
};

usersRouter.get('/', (req, res) => {
  const q = String(req.query.q ?? '').trim();
  const like = `%${q}%`;
  const today = officeNow().date;
  res.json(db.prepare(`
    SELECT u.id, u.name, u.email, u.role, u.created_at AS createdAt,
      (SELECT count(*) FROM bookings b WHERE b.user_id = u.id AND b.cancelled_at IS NULL) AS bookingCount,
      (SELECT count(*) FROM bookings b WHERE b.user_id = u.id AND b.cancelled_at IS NULL AND b.date >= ?) AS upcomingCount
    FROM users u
    WHERE (? = '' OR u.name LIKE ? OR u.email LIKE ?)
    ORDER BY u.name`).all(today, q, like, like));
});

usersRouter.get('/summary', (_req, res) => {
  const today = officeNow().date;
  const count = (sql, ...params) => db.prepare(sql).get(...params).count;
  res.json({
    users: count('SELECT count(*) AS count FROM users'),
    admins: count("SELECT count(*) AS count FROM users WHERE role = 'admin'"),
    rooms: count('SELECT count(*) AS count FROM rooms'),
    activeRooms: count('SELECT count(*) AS count FROM rooms WHERE active = 1'),
    todayBookings: count("SELECT count(*) AS count FROM bookings WHERE date = ? AND cancelled_at IS NULL", today),
    upcomingBookings: count("SELECT count(*) AS count FROM bookings WHERE date >= ? AND cancelled_at IS NULL", today),
    recentUsers: db.prepare(`
      SELECT id, name, email, role, created_at AS createdAt
      FROM users ORDER BY created_at DESC, id DESC LIMIT 5`).all(),
    upcoming: db.prepare(`
      SELECT b.id, b.title, b.date, b.start_min AS start, b.end_min AS end,
        u.name AS userName, r.name AS roomName
      FROM bookings b
      JOIN users u ON u.id = b.user_id
      JOIN rooms r ON r.id = b.room_id
      WHERE b.date >= ? AND b.cancelled_at IS NULL
      ORDER BY b.date, b.start_min LIMIT 5`).all(today),
  });
});

usersRouter.put('/:id/role', (req, res) => {
  const user = find(req.params.id);
  if (!['user', 'admin'].includes(req.body?.role)) throw new HttpError(400, 'สิทธิ์ไม่ถูกต้อง');
  if (user.id === req.user.id) throw new HttpError(400, 'เปลี่ยนสิทธิ์ของตัวเองไม่ได้');
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(req.body.role, user.id);
  res.json(find(user.id));
});

usersRouter.post('/:id/reset-password', async (req, res) => {
  const user = find(req.params.id);
  if (user.id === req.user.id) throw new HttpError(400, 'เปลี่ยนรหัสผ่านของตัวเองที่เมนูบัญชี');
  const password = crypto.randomBytes(9).toString('base64url');
  db.prepare('UPDATE users SET password = ? WHERE id = ?').run(await hashPassword(password), user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  res.json({ password });
});
