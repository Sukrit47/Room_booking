const COOKIE = 'sid';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const ROOM_TYPES = ['ห้องทำงานเดี่ยว', 'ห้องทำงานทีม', 'ห้องประชุม'];
const EQUIPMENT = ['จอทีวี', 'โปรเจกเตอร์', 'ไวท์บอร์ด', 'กล้องประชุมออนไลน์', 'ไมโครโฟน'];
const textEncoder = new TextEncoder();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
});

const noContent = () => new Response(null, { status: 204 });
const fail = (status, message) => { throw new HttpError(status, message); };
const nowMs = () => Date.now();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromB64 = (value) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/') + '==='.slice((value.length + 3) % 4)), (c) => c.charCodeAt(0));

async function digest(value) {
  return b64(await crypto.subtle.digest('SHA-256', textEncoder.encode(value)));
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 120000;
  const key = await crypto.subtle.importKey('raw', textEncoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, key, 256);
  return `pbkdf2$${iterations}$${b64(salt)}$${b64(bits)}`;
}

async function verifyPassword(password, stored) {
  const [algorithm, iterationText, saltText, expected] = String(stored || '').split('$');
  if (algorithm !== 'pbkdf2' || !iterationText || !saltText || !expected) return false;
  const key = await crypto.subtle.importKey('raw', textEncoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: fromB64(saltText), iterations: Number(iterationText), hash: 'SHA-256' }, key, 256);
  const actual = new Uint8Array(bits);
  const wanted = fromB64(expected);
  if (actual.length !== wanted.length) return false;
  let different = 0;
  for (let i = 0; i < actual.length; i += 1) different |= actual[i] ^ wanted[i];
  return different === 0;
}

function envConfig(env) {
  const minutes = (value, fallback) => {
    const m = /^(\d{2}):(00|30)$/.exec(value || fallback);
    if (!m || +m[1] > 24) throw new Error(`เวลาไม่ถูกต้อง: ${value}`);
    return +m[1] * 60 + +m[2];
  };
  const config = {
    timezone: env.APP_TIMEZONE || 'Asia/Bangkok', open: minutes(env.OPEN_TIME, '08:00'),
    close: minutes(env.CLOSE_TIME, '18:00'), slot: 30, maxDays: Number(env.MAX_DAYS_AHEAD || 90),
    adminEmail: (env.ADMIN_EMAIL || 'admin@example.com').trim().toLowerCase(),
    allowedDomains: String(env.ALLOWED_EMAIL_DOMAINS || '').split(',').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter(Boolean),
  };
  if (config.open >= config.close) throw new Error('OPEN_TIME ต้องมาก่อน CLOSE_TIME');
  return config;
}

function officeNow(config) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minute: +parts.hour * 60 + +parts.minute };
}

function addDays(date, amount) {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + amount);
  return result.toISOString().slice(0, 10);
}

async function body(request) {
  try { return await request.json(); } catch { fail(400, 'ข้อมูลคำขอไม่ถูกต้อง'); }
}

async function all(db, sql, ...params) { return (await db.prepare(sql).bind(...params).all()).results || []; }
async function first(db, sql, ...params) { return (await db.prepare(sql).bind(...params).first()) || null; }
async function run(db, sql, ...params) { return db.prepare(sql).bind(...params).run(); }

function readCookie(request, name) {
  return (request.headers.get('cookie') || '').split(/;\s*/).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

function publicUser(user) {
  return user && { id: user.id, name: user.name, email: user.email, role: user.role };
}

async function currentUser(request, env) {
  const token = readCookie(request, COOKIE);
  if (!token) return null;
  return first(env.DB, `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?`, await digest(token), nowMs());
}

function requireUser(user) { if (!user) fail(401, 'กรุณาเข้าสู่ระบบ'); }
function requireAdmin(user) { if (user?.role !== 'admin') fail(403, 'เฉพาะผู้ดูแลระบบเท่านั้น'); }

async function startSession(db, userId) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32)));
  await run(db, 'DELETE FROM sessions WHERE expires_at < ?', nowMs());
  await run(db, 'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', await digest(token), userId, nowMs() + SESSION_MS);
  return token;
}

function sessionCookie(token, secure = true) {
  return `${COOKIE}=${token}; Max-Age=${SESSION_MS / 1000}; Path=/; HttpOnly; SameSite=${secure ? 'None' : 'Lax'}${secure ? '; Secure' : ''}`;
}

function clearSessionCookie(secure = true) {
  return `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; SameSite=${secure ? 'None' : 'Lax'}${secure ? '; Secure' : ''}`;
}

async function ensureSeed(env, config) {
  if (env.__seeded) return;
  const existing = await first(env.DB, 'SELECT 1 AS present FROM users LIMIT 1');
  if (!existing) {
    const password = env.ADMIN_PASSWORD || b64(crypto.getRandomValues(new Uint8Array(12)));
    await run(env.DB, "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'admin')", 'ผู้ดูแลระบบ', config.adminEmail, await hashPassword(password));
    console.log(`สร้างบัญชีแอดมิน ${config.adminEmail}${env.ADMIN_PASSWORD ? '' : ` รหัสผ่าน: ${password}`}`);
  }
  const room = await first(env.DB, 'SELECT 1 AS present FROM rooms LIMIT 1');
  if (!room) {
    const rooms = [
      ['ห้อง 201', 'ห้องทำงานเดี่ยว', '2', 1, []], ['ห้อง 202', 'ห้องทำงานเดี่ยว', '2', 2, ['ไวท์บอร์ด']],
      ['ห้อง 301', 'ห้องทำงานทีม', '3', 6, ['จอทีวี', 'ไวท์บอร์ด']], ['ห้อง 302', 'ห้องทำงานทีม', '3', 8, ['จอทีวี', 'ไวท์บอร์ด', 'กล้องประชุมออนไลน์']],
      ['ห้อง 401', 'ห้องประชุม', '4', 12, ['โปรเจกเตอร์', 'กล้องประชุมออนไลน์']], ['ห้อง 402', 'ห้องประชุม', '4', 20, ['โปรเจกเตอร์', 'ไวท์บอร์ด', 'กล้องประชุมออนไลน์', 'ไมโครโฟน']],
    ];
    for (const roomData of rooms) await run(env.DB, 'INSERT INTO rooms (name, type, floor, capacity, equipment) VALUES (?, ?, ?, ?, ?)', ...roomData.slice(0, 4), JSON.stringify(roomData[4]));
  }
  env.__seeded = true;
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

function roomPayload(input) {
  const name = String(input?.name ?? '').trim();
  const floor = String(input?.floor ?? '').trim();
  const capacity = Number(input?.capacity);
  if (!name || name.length > 60) fail(400, 'กรอกชื่อห้อง (ไม่เกิน 60 ตัวอักษร)');
  if (!ROOM_TYPES.includes(input.type)) fail(400, 'เลือกประเภทห้อง');
  if (!floor || floor.length > 20) fail(400, 'กรอกชั้น');
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) fail(400, 'จำนวนที่นั่งต้องเป็น 1 ถึง 1000');
  const equipment = Array.isArray(input.equipment) ? EQUIPMENT.filter((item) => input.equipment.includes(item)) : [];
  return [name, input.type, floor, capacity, JSON.stringify(equipment), input.active === false ? 0 : 1];
}

function toRoom(room) { return { ...room, active: !!room.active, equipment: JSON.parse(room.equipment) }; }

async function selectBooking(db, id) {
  return first(db, `SELECT b.id, b.room_id AS roomId, b.user_id AS userId, b.title, b.attendees, b.date,
    b.start_min AS start, b.end_min AS end, u.name AS userName, r.name AS roomName, r.floor AS roomFloor
    FROM bookings b JOIN users u ON u.id = b.user_id JOIN rooms r ON r.id = b.room_id
    WHERE b.cancelled_at IS NULL AND b.id = ?`, Number(id) || 0);
}

function ended(booking, now) { return booking.date < now.date || (booking.date === now.date && booking.end <= now.minute); }

async function validateBooking(env, input, existing, config) {
  const { roomId, date, start, end } = input || {};
  const title = String(input?.title ?? '').trim();
  const attendees = Number(input?.attendees);
  const now = officeNow(config);
  if (!title || title.length > 120) fail(400, 'กรอกหัวข้อการใช้ห้อง (ไม่เกิน 120 ตัวอักษร)');
  if (!validDate(date)) fail(400, 'วันที่ไม่ถูกต้อง');
  if (![start, end].every((time) => Number.isInteger(time) && time % config.slot === 0) || start >= end) fail(400, 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม');
  if (start < config.open || end > config.close) fail(400, 'อยู่นอกเวลาที่เปิดให้จอง');
  const sameStart = existing && existing.date === date && existing.start === start;
  const currentSlot = now.minute - (now.minute % config.slot);
  if (ended({ date, end }, now) || (!sameStart && (date < now.date || (date === now.date && start < currentSlot)))) fail(400, 'เวลานี้ผ่านไปแล้ว เลือกเวลาใหม่');
  if (date > addDays(now.date, config.maxDays)) fail(400, `จองล่วงหน้าได้ไม่เกิน ${config.maxDays} วัน`);
  const room = await first(env.DB, 'SELECT * FROM rooms WHERE id = ? AND active = 1', Number.isInteger(roomId) ? roomId : 0);
  if (!room) fail(404, 'ไม่พบห้องนี้ หรือห้องปิดให้บริการ');
  if (!Number.isInteger(attendees) || attendees < 1) fail(400, 'กรอกจำนวนคนอย่างน้อย 1 คน');
  if (attendees > room.capacity) fail(400, `${room.name} รับได้ ${room.capacity} คน`);
  return [roomId, title, attendees, date, start, end];
}

async function handleApi(request, env, url, user, config) {
  const path = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const [section, id, action] = path;
  const method = request.method;
  const secureCookie = url.protocol === 'https:';

  if (section === 'config' && method === 'GET') {
    const now = officeNow(config);
    return json({ open: config.open, close: config.close, slot: config.slot, maxDays: config.maxDays, allowedDomains: config.allowedDomains, now, roomTypes: ROOM_TYPES, equipment: EQUIPMENT });
  }
  if (section === 'auth') {
    if (id === 'me' && method === 'GET') return json({ user: publicUser(user) });
    if (id === 'logout' && method === 'POST') {
      const token = readCookie(request, COOKIE);
      if (token) await run(env.DB, 'DELETE FROM sessions WHERE token_hash = ?', await digest(token));
      return new Response(null, { status: 204, headers: { 'Set-Cookie': clearSessionCookie(secureCookie) } });
    }
    if (id === 'register' && method === 'POST') {
      const input = await body(request); const name = String(input?.name ?? '').trim(); const email = String(input?.email ?? '').trim().toLowerCase();
      if (!name || name.length > 80) fail(400, 'กรอกชื่อ (ไม่เกิน 80 ตัวอักษร)');
      if (email.length > 200 || !/^\S+@\S+\.\S+$/.test(email)) fail(400, 'รูปแบบอีเมลไม่ถูกต้อง');
      if (config.allowedDomains.length && !config.allowedDomains.includes(email.split('@')[1])) fail(403, `สมัครได้เฉพาะอีเมล @${config.allowedDomains.join(', @')}`);
      if (typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 128) fail(400, 'รหัสผ่านต้องยาว 8 ตัวอักษรขึ้นไป');
      if (await first(env.DB, 'SELECT 1 FROM users WHERE email = ?', email)) fail(409, 'อีเมลนี้สมัครไว้แล้ว ให้เข้าสู่ระบบแทน');
      const result = await run(env.DB, 'INSERT INTO users (name, email, password) VALUES (?, ?, ?)', name, email, await hashPassword(input.password));
      const token = await startSession(env.DB, result.meta.last_row_id);
      return json({ user: { id: result.meta.last_row_id, name, email, role: 'user' } }, 201, { 'Set-Cookie': sessionCookie(token, secureCookie) });
    }
    if (id === 'login' && method === 'POST') {
      const input = await body(request); const email = String(input?.email ?? '').trim().toLowerCase(); const password = String(input?.password ?? '').slice(0, 128);
      const found = await first(env.DB, 'SELECT * FROM users WHERE email = ?', email);
      if (!found || !(await verifyPassword(password, found.password))) fail(401, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง');
      const token = await startSession(env.DB, found.id);
      return json({ user: publicUser(found) }, 200, { 'Set-Cookie': sessionCookie(token, secureCookie) });
    }
    if (id === 'password' && method === 'POST') {
      requireUser(user); const input = await body(request);
      if (!(await verifyPassword(String(input?.current ?? '').slice(0, 128), user.password))) fail(400, 'รหัสผ่านปัจจุบันไม่ถูกต้อง');
      if (typeof input?.next !== 'string' || input.next.length < 8 || input.next.length > 128) fail(400, 'รหัสผ่านต้องยาว 8 ตัวอักษรขึ้นไป');
      await run(env.DB, 'UPDATE users SET password = ? WHERE id = ?', await hashPassword(input.next), user.id);
      await run(env.DB, 'DELETE FROM sessions WHERE user_id = ?', user.id);
      const token = await startSession(env.DB, user.id);
      return new Response(null, { status: 204, headers: { 'Set-Cookie': sessionCookie(token, secureCookie) } });
    }
  }

  requireUser(user);
  if (section === 'rooms') {
    if (method === 'GET') return json((await all(env.DB, `SELECT * FROM rooms ${user.role === 'admin' && url.searchParams.get('all') === '1' ? '' : 'WHERE active = 1'} ORDER BY floor, name`)).map(toRoom));
    requireAdmin(user); const values = roomPayload(await body(request));
    if (method === 'POST') { const result = await env.DB.prepare('INSERT INTO rooms (name, type, floor, capacity, equipment, active) VALUES (?, ?, ?, ?, ?, ?)').bind(...values).run(); return json(toRoom(await first(env.DB, 'SELECT * FROM rooms WHERE id = ?', result.meta.last_row_id)), 201); }
    if (method === 'PUT' && id) { if (!await first(env.DB, 'SELECT 1 FROM rooms WHERE id = ?', Number(id))) fail(404, 'ไม่พบห้องนี้'); await run(env.DB, 'UPDATE rooms SET name=?, type=?, floor=?, capacity=?, equipment=?, active=? WHERE id=?', ...values, Number(id)); return json(toRoom(await first(env.DB, 'SELECT * FROM rooms WHERE id = ?', Number(id)))); }
  }

  if (section === 'bookings') {
    if (method === 'GET' && !id) { if (!validDate(url.searchParams.get('date'))) fail(400, 'วันที่ไม่ถูกต้อง'); return json(await all(env.DB, `SELECT b.id, b.room_id AS roomId, b.user_id AS userId, b.title, b.attendees, b.date, b.start_min AS start, b.end_min AS end, u.name AS userName, r.name AS roomName, r.floor AS roomFloor FROM bookings b JOIN users u ON u.id=b.user_id JOIN rooms r ON r.id=b.room_id WHERE b.cancelled_at IS NULL AND b.date=? ORDER BY b.start_min`, url.searchParams.get('date'))); }
    if (id === 'mine' && method === 'GET') { const date = officeNow(config).date; return json(await all(env.DB, `SELECT b.id, b.room_id AS roomId, b.user_id AS userId, b.title, b.attendees, b.date, b.start_min AS start, b.end_min AS end, u.name AS userName, r.name AS roomName, r.floor AS roomFloor FROM bookings b JOIN users u ON u.id=b.user_id JOIN rooms r ON r.id=b.room_id WHERE b.cancelled_at IS NULL AND b.user_id=? AND b.date>=? ORDER BY b.date,b.start_min`, user.id, addDays(date, -30))); }
    if (id === 'upcoming' && method === 'GET') { requireAdmin(user); return json(await all(env.DB, `SELECT b.id, b.room_id AS roomId, b.user_id AS userId, b.title, b.attendees, b.date, b.start_min AS start, b.end_min AS end, u.name AS userName, r.name AS roomName, r.floor AS roomFloor FROM bookings b JOIN users u ON u.id=b.user_id JOIN rooms r ON r.id=b.room_id WHERE b.cancelled_at IS NULL AND b.date>=? ORDER BY b.date,b.start_min LIMIT 500`, officeNow(config).date)); }
    if (method === 'POST') {
      const input = await body(request);
      const values = await validateBooking(env, input, null, config);
      try {
        const result = await run(env.DB, `INSERT INTO bookings (room_id,title,attendees,date,start_min,end_min,user_id)
          VALUES (?,?,?,?,?,?,?)`, ...values, user.id);
        return json(await selectBooking(env.DB, result.meta.last_row_id), 201);
      } catch (error) { if (String(error.message).includes('ROOM_TAKEN')) fail(409, 'ช่วงเวลานี้มีคนจองแล้ว เลือกเวลาหรือห้องอื่น'); throw error; }
    }
    if (method === 'PUT' && id) {
      const existing = await selectBooking(env.DB, id);
      if (!existing) fail(404, 'ไม่พบการจองนี้ อาจถูกยกเลิกไปแล้ว');
      if (existing.userId !== user.id && user.role !== 'admin') fail(403, 'แก้ไขได้เฉพาะการจองของตัวเอง');
      if (ended(existing, officeNow(config))) fail(400, 'การจองนี้สิ้นสุดไปแล้ว');
      const values = await validateBooking(env, await body(request), existing, config);
      try {
        await run(env.DB, `UPDATE bookings SET room_id=?,title=?,attendees=?,date=?,start_min=?,end_min=? WHERE id=? AND cancelled_at IS NULL`, ...values, existing.id);
        return json(await selectBooking(env.DB, existing.id));
      } catch (error) { if (String(error.message).includes('ROOM_TAKEN')) fail(409, 'ช่วงเวลานี้มีคนจองแล้ว เลือกเวลาหรือห้องอื่น'); throw error; }
    }
    if (method === 'DELETE' && id) {
      const existing = await selectBooking(env.DB, id);
      if (!existing) fail(404, 'ไม่พบการจองนี้ อาจถูกยกเลิกไปแล้ว');
      if (existing.userId !== user.id && user.role !== 'admin') fail(403, 'ยกเลิกได้เฉพาะการจองของตัวเอง');
      if (ended(existing, officeNow(config))) fail(400, 'การจองนี้สิ้นสุดไปแล้ว');
      await run(env.DB, 'UPDATE bookings SET cancelled_at=CURRENT_TIMESTAMP WHERE id=?', existing.id);
      return noContent();
    }
  }

  if (section === 'users') {
    requireAdmin(user);
    if (!id && method === 'GET') { const q = String(url.searchParams.get('q') || '').trim(); const like = `%${q}%`; return json(await all(env.DB, `SELECT u.id,u.name,u.email,u.role,u.created_at AS createdAt,(SELECT count(*) FROM bookings b WHERE b.user_id=u.id AND b.cancelled_at IS NULL) AS bookingCount FROM users u WHERE (?='' OR u.name LIKE ? OR u.email LIKE ?) ORDER BY u.name`, q, like, like)); }
    if (id === 'summary' && method === 'GET') { const today = officeNow(config).date; const count = async (sql, ...params) => (await first(env.DB, sql, ...params)).count; return json({ users: await count('SELECT count(*) AS count FROM users'), admins: await count("SELECT count(*) AS count FROM users WHERE role='admin'"), rooms: await count('SELECT count(*) AS count FROM rooms'), activeRooms: await count('SELECT count(*) AS count FROM rooms WHERE active=1'), todayBookings: await count('SELECT count(*) AS count FROM bookings WHERE date=? AND cancelled_at IS NULL', today), upcomingBookings: await count('SELECT count(*) AS count FROM bookings WHERE date>=? AND cancelled_at IS NULL', today), recentUsers: await all(env.DB, 'SELECT id,name,email,role,created_at AS createdAt FROM users ORDER BY created_at DESC,id DESC LIMIT 5'), upcoming: await all(env.DB, `SELECT b.id,b.title,b.date,b.start_min AS start,b.end_min AS end,u.name AS userName,r.name AS roomName FROM bookings b JOIN users u ON u.id=b.user_id JOIN rooms r ON r.id=b.room_id WHERE b.date>=? AND b.cancelled_at IS NULL ORDER BY b.date,b.start_min LIMIT 5`, today) }); }
    if (action === 'role' && method === 'PUT') { if (Number(id) === user.id) fail(400, 'เปลี่ยนสิทธิ์ของตัวเองไม่ได้'); if (!await first(env.DB, 'SELECT 1 FROM users WHERE id=?', Number(id))) fail(404, 'ไม่พบผู้ใช้นี้'); const input = await body(request); if (!['user', 'admin'].includes(input?.role)) fail(400, 'สิทธิ์ไม่ถูกต้อง'); await run(env.DB, 'UPDATE users SET role=? WHERE id=?', input.role, Number(id)); return json(await first(env.DB, 'SELECT id,name,email,role FROM users WHERE id=?', Number(id))); }
    if (action === 'reset-password' && method === 'POST') { if (Number(id) === user.id) fail(400, 'เปลี่ยนรหัสผ่านของตัวเองที่เมนูบัญชี'); if (!await first(env.DB, 'SELECT 1 FROM users WHERE id=?', Number(id))) fail(404, 'ไม่พบผู้ใช้นี้'); const password = b64(crypto.getRandomValues(new Uint8Array(9))); await run(env.DB, 'UPDATE users SET password=? WHERE id=?', await hashPassword(password), Number(id)); await run(env.DB, 'DELETE FROM sessions WHERE user_id=?', Number(id)); return json({ password }); }
  }
  fail(404, 'ไม่พบ API นี้');
}

export default {
  async fetch(request, env) {
    const config = envConfig(env);
    const origin = request.headers.get('Origin');
    const cors = origin && (!env.FRONTEND_ORIGIN || origin === env.FRONTEND_ORIGIN) ? {
      'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true', 'Vary': 'Origin',
    } : {};
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' } });
    try {
      await ensureSeed(env, config);
      const user = await currentUser(request, env);
      if (!request.url.includes('/api/')) return new Response('Room booking API', { headers: cors });
      const response = await handleApi(request, env, new URL(request.url), user, config);
      Object.entries(cors).forEach(([key, value]) => response.headers.set(key, value));
      return response;
    } catch (error) {
      console.error(error);
      const response = json({ error: error instanceof HttpError ? error.message : 'เซิร์ฟเวอร์ขัดข้อง ลองใหม่อีกครั้ง' }, error instanceof HttpError ? error.status : 500, cors);
      return response;
    }
  },
};
