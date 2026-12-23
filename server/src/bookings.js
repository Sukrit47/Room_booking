import { Router } from 'express';
import { addDays, config, officeNow } from './config.js';
import { db } from './db.js';
import { HttpError } from './errors.js';
import { requireAdmin, requireUser } from './auth.js';

const SELECT = `
  SELECT b.id, b.room_id AS roomId, b.user_id AS userId, b.title, b.attendees, b.date,
         b.start_min AS start, b.end_min AS end, u.name AS userName, r.name AS roomName, r.floor AS roomFloor
  FROM bookings b JOIN users u ON u.id = b.user_id JOIN rooms r ON r.id = b.room_id
  WHERE b.cancelled_at IS NULL`;

export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
  && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && addDays(s, 0) === s;

const hasEnded = (b, now = officeNow()) => b.date < now.date || (b.date === now.date && b.end <= now.minute);

/** ตรวจข้อมูลการจอง; existing คือรายการเดิมเมื่อเป็นการแก้ไข */
function validate(body, existing) {
  const { roomId, date, start, end } = body ?? {};
  const title = String(body?.title ?? '').trim();
  const attendees = Number(body?.attendees);
  const now = officeNow();

  if (!title || title.length > 120) throw new HttpError(400, 'กรอกหัวข้อการใช้ห้อง (ไม่เกิน 120 ตัวอักษร)');
  if (!isDate(date)) throw new HttpError(400, 'วันที่ไม่ถูกต้อง');
  if (![start, end].every((t) => Number.isInteger(t) && t % config.slot === 0) || start >= end)
    throw new HttpError(400, 'เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม');
  if (start < config.open || end > config.close) throw new HttpError(400, 'อยู่นอกเวลาที่เปิดให้จอง');

  const sameStart = existing && existing.date === date && existing.start === start;
  const currentSlot = now.minute - (now.minute % config.slot);
  if (hasEnded({ date, end }, now) || (!sameStart && (date < now.date || (date === now.date && start < currentSlot))))
    throw new HttpError(400, 'เวลานี้ผ่านไปแล้ว เลือกเวลาใหม่');
  if (date > addDays(now.date, config.maxDays)) throw new HttpError(400, `จองล่วงหน้าได้ไม่เกิน ${config.maxDays} วัน`);

  const room = Number.isInteger(roomId) && db.prepare('SELECT * FROM rooms WHERE id = ? AND active = 1').get(roomId);
  if (!room) throw new HttpError(404, 'ไม่พบห้องนี้ หรือห้องปิดให้บริการ');
  if (!Number.isInteger(attendees) || attendees < 1) throw new HttpError(400, 'กรอกจำนวนคนอย่างน้อย 1 คน');
  if (attendees > room.capacity) throw new HttpError(400, `${room.name} รับได้ ${room.capacity} คน`);
  return [roomId, title, attendees, date, start, end];
}

function write(fn) {
  try {
    return fn();
  } catch (err) {
    if (err.message?.includes('ROOM_TAKEN')) throw new HttpError(409, 'ช่วงเวลานี้มีคนจองแล้ว เลือกเวลาหรือห้องอื่น');
    throw err;
  }
}

const findById = (id) => db.prepare(`${SELECT} AND b.id = ?`).get(Number(id) || 0);

function findEditable(req) {
  const booking = findById(req.params.id);
  if (!booking) throw new HttpError(404, 'ไม่พบการจองนี้ อาจถูกยกเลิกไปแล้ว');
  if (booking.userId !== req.user.id && req.user.role !== 'admin') throw new HttpError(403, 'แก้ไขได้เฉพาะการจองของตัวเอง');
  if (hasEnded(booking)) throw new HttpError(400, 'การจองนี้สิ้นสุดไปแล้ว');
  return booking;
}

export const bookingsRouter = Router();
bookingsRouter.use(requireUser);

bookingsRouter.get('/', (req, res) => {
  if (!isDate(req.query.date)) throw new HttpError(400, 'วันที่ไม่ถูกต้อง');
  res.json(db.prepare(`${SELECT} AND b.date = ? ORDER BY b.start_min`).all(req.query.date));
});

bookingsRouter.get('/mine', (req, res) => {
  const { date } = officeNow();
  res.json(db.prepare(`${SELECT} AND b.user_id = ? AND b.date >= ? ORDER BY b.date, b.start_min`)
    .all(req.user.id, addDays(date, -30)));
});

bookingsRouter.get('/upcoming', requireAdmin, (_req, res) => {
  res.json(db.prepare(`${SELECT} AND b.date >= ? ORDER BY b.date, b.start_min LIMIT 500`).all(officeNow().date));
});

bookingsRouter.post('/', (req, res) => {
  const values = validate(req.body);
  const { lastInsertRowid } = write(() => db.prepare(`
    INSERT INTO bookings (room_id, title, attendees, date, start_min, end_min, user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(...values, req.user.id));
  res.status(201).json(findById(lastInsertRowid));
});

bookingsRouter.put('/:id', (req, res) => {
  const existing = findEditable(req);
  const values = validate(req.body, existing);
  write(() => db.prepare(`
    UPDATE bookings SET room_id = ?, title = ?, attendees = ?, date = ?, start_min = ?, end_min = ?
    WHERE id = ? AND cancelled_at IS NULL`).run(...values, existing.id));
  res.json(findById(existing.id));
});

bookingsRouter.delete('/:id', (req, res) => {
  const existing = findEditable(req);
  db.prepare('UPDATE bookings SET cancelled_at = CURRENT_TIMESTAMP WHERE id = ?').run(existing.id);
  res.status(204).end();
});
