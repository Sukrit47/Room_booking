import { Router } from 'express';
import { officeNow } from './config.js';
import { db } from './db.js';
import { HttpError } from './errors.js';
import { requireAdmin, requireUser } from './auth.js';

export const ROOM_TYPES = ['ห้องทำงานเดี่ยว', 'ห้องทำงานทีม', 'ห้องประชุม'];
export const EQUIPMENT = ['จอทีวี', 'โปรเจกเตอร์', 'ไวท์บอร์ด', 'กล้องประชุมออนไลน์', 'ไมโครโฟน'];

const toRoom = (r) => ({ ...r, active: !!r.active, equipment: JSON.parse(r.equipment) });

function parse(body) {
  const name = String(body?.name ?? '').trim();
  const floor = String(body?.floor ?? '').trim();
  const capacity = Number(body?.capacity);
  const equipment = Array.isArray(body?.equipment) ? EQUIPMENT.filter((e) => body.equipment.includes(e)) : [];
  if (!name || name.length > 60) throw new HttpError(400, 'กรอกชื่อห้อง (ไม่เกิน 60 ตัวอักษร)');
  if (!ROOM_TYPES.includes(body.type)) throw new HttpError(400, 'เลือกประเภทห้อง');
  if (!floor || floor.length > 20) throw new HttpError(400, 'กรอกชั้น');
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) throw new HttpError(400, 'จำนวนที่นั่งต้องเป็น 1 ถึง 1000');
  return [name, body.type, floor, capacity, JSON.stringify(equipment), body.active === false ? 0 : 1];
}

function save(fn) {
  try {
    return fn();
  } catch (err) {
    if (err.message?.includes('UNIQUE')) throw new HttpError(409, 'มีห้องชื่อนี้อยู่แล้ว');
    throw err;
  }
}

const get = (id) => toRoom(db.prepare('SELECT * FROM rooms WHERE id = ?').get(id));

export const roomsRouter = Router();
roomsRouter.use(requireUser);

roomsRouter.get('/', (req, res) => {
  const all = req.user.role === 'admin' && req.query.all === '1';
  res.json(db.prepare(`SELECT * FROM rooms ${all ? '' : 'WHERE active = 1'} ORDER BY floor, name`).all().map(toRoom));
});

roomsRouter.post('/', requireAdmin, (req, res) => {
  const values = parse(req.body);
  const { lastInsertRowid } = save(() => db.prepare(
    'INSERT INTO rooms (name, type, floor, capacity, equipment, active) VALUES (?, ?, ?, ?, ?, ?)').run(...values));
  res.status(201).json(get(lastInsertRowid));
});

roomsRouter.put('/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!db.prepare('SELECT 1 FROM rooms WHERE id = ?').get(id)) throw new HttpError(404, 'ไม่พบห้องนี้');
  const values = parse(req.body);
  if (!values[5]) {
    const now = officeNow();
    const { n } = db.prepare(`SELECT count(*) AS n FROM bookings WHERE room_id = ? AND cancelled_at IS NULL
      AND (date > ? OR (date = ? AND end_min > ?))`).get(id, now.date, now.date, now.minute);
    if (n) throw new HttpError(409, `ปิดห้องไม่ได้ ยังมีการจองค้างอยู่ ${n} รายการ ยกเลิกหรือย้ายห้องก่อน`);
  }
  save(() => db.prepare(
    'UPDATE rooms SET name = ?, type = ?, floor = ?, capacity = ?, equipment = ?, active = ? WHERE id = ?').run(...values, id));
  res.json(get(id));
});
