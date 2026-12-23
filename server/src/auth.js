import crypto from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { db } from './db.js';
import { HttpError } from './errors.js';
import { hashPassword, verifyPassword } from './password.js';

const COOKIE = 'sid';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' };

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const publicUser = ({ id, name, email, role }) => ({ id, name, email, role });

function readToken(req) {
  const pair = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  return pair?.slice(COOKIE.length + 1);
}

function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(sha256(token), userId, Date.now() + SESSION_MS);
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_MS });
}

export function loadUser(req, _res, next) {
  const token = readToken(req);
  req.user = token ? db.prepare(`
    SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha256(token), Date.now()) : undefined;
  next();
}

export function requireUser(req, _res, next) {
  next(req.user ? undefined : new HttpError(401, 'กรุณาเข้าสู่ระบบ'));
}

export function requireAdmin(req, _res, next) {
  next(req.user?.role === 'admin' ? undefined : new HttpError(403, 'เฉพาะผู้ดูแลระบบเท่านั้น'));
}

const checkPassword = (value) => {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128)
    throw new HttpError(400, 'รหัสผ่านต้องยาว 8 ตัวอักษรขึ้นไป');
  return value;
};

const limiter = (limit, message) => rateLimit({
  windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true,
  handler: (_req, _res, next) => next(new HttpError(429, message)),
});
const loginLimit = limiter(20, 'ลองผิดหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่');

// ใช้เทียบเมื่อไม่พบอีเมล เพื่อให้เวลาตอบเท่ากันและเดาไม่ได้ว่าอีเมลมีอยู่ไหม
const dummyHash = await hashPassword(crypto.randomBytes(16).toString('hex'));

export const authRouter = Router();

authRouter.get('/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));

authRouter.post('/register', loginLimit, async (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  if (!name || name.length > 80) throw new HttpError(400, 'กรอกชื่อ (ไม่เกิน 80 ตัวอักษร)');
  if (email.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'รูปแบบอีเมลไม่ถูกต้อง');
  if (config.allowedDomains.length && !config.allowedDomains.includes(email.split('@')[1]))
    throw new HttpError(403, `สมัครได้เฉพาะอีเมล @${config.allowedDomains.join(', @')}`);
  const hash = await hashPassword(checkPassword(req.body?.password));
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email))
    throw new HttpError(409, 'อีเมลนี้สมัครไว้แล้ว ให้เข้าสู่ระบบแทน');
  const { lastInsertRowid } = db.prepare('INSERT INTO users (name, email, password) VALUES (?, ?, ?)').run(name, email, hash);
  startSession(res, lastInsertRowid);
  res.status(201).json({ user: { id: Number(lastInsertRowid), name, email, role: 'user' } });
});

authRouter.post('/login', loginLimit, async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '').slice(0, 128);
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const ok = await verifyPassword(password, user?.password ?? dummyHash);
  if (!user || !ok) throw new HttpError(401, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  startSession(res, user.id);
  res.json({ user: publicUser(user) });
});

authRouter.post('/logout', (req, res) => {
  const token = readToken(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  res.clearCookie(COOKIE, cookieOptions).status(204).end();
});

authRouter.post('/password', requireUser, loginLimit, async (req, res) => {
  if (!(await verifyPassword(String(req.body?.current ?? '').slice(0, 128), req.user.password)))
    throw new HttpError(400, 'รหัสผ่านปัจจุบันไม่ถูกต้อง');
  const hash = await hashPassword(checkPassword(req.body?.next));
  db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hash, req.user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user.id); // ออกจากระบบทุกเครื่อง
  startSession(res, req.user.id);
  res.status(204).end();
});
