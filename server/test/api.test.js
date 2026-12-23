import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

Object.assign(process.env, {
  DB_PATH: ':memory:', ADMIN_EMAIL: 'admin@test.co', ADMIN_PASSWORD: 'admin-pass-1',
  ALLOWED_EMAIL_DOMAINS: 'test.co', OPEN_TIME: '08:00', CLOSE_TIME: '18:00',
});
const { app } = await import('../src/app.js');
const { seed } = await import('../src/db.js');
const { addDays, officeNow } = await import('../src/config.js');

let server, base, admin, ann, bob, rooms;
const tomorrow = addDays(officeNow().date, 1);

async function call(method, url, body, cookie) {
  const res = await fetch(base + url, {
    method, headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null), cookie: res.headers.get('set-cookie')?.split(';')[0] };
}
const register = (name, email) => call('POST', '/auth/register', { name, email, password: 'password-1' });
const booking = (over) => ({ roomId: rooms[3].id, title: 'ประชุมทีม', attendees: 2, date: tomorrow, start: 600, end: 660, ...over });

before(async () => {
  await seed();
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}/api`;
  admin = (await call('POST', '/auth/login', { email: 'admin@test.co', password: 'admin-pass-1' })).cookie;
  ann = (await register('แอน', 'ann@test.co')).cookie;
  bob = (await register('บ๊อบ', 'bob@test.co')).cookie;
  rooms = (await call('GET', '/rooms', null, ann)).body;
});
after(() => server.close());

test('ต้องล็อกอินก่อน และรับเฉพาะโดเมนที่กำหนด', async () => {
  assert.equal((await call('GET', '/rooms')).status, 401);
  assert.equal((await call('POST', '/bookings', booking())).status, 401);
  assert.equal((await register('x', 'x@other.com')).status, 403);
  assert.equal((await call('POST', '/auth/login', { email: 'ann@test.co', password: 'wrong' })).status, 401);
});

test('กันจองซ้อน แต่จองต่อเวลากันได้', async () => {
  assert.equal((await call('POST', '/bookings', booking(), ann)).status, 201);
  for (const [start, end] of [[600, 660], [570, 630], [630, 690], [540, 720]])
    assert.equal((await call('POST', '/bookings', booking({ start, end }), bob)).status, 409);
  assert.equal((await call('POST', '/bookings', booking({ start: 660, end: 690 }), bob)).status, 201);
  assert.equal((await call('POST', '/bookings', booking({ roomId: rooms[2].id }), bob)).status, 201);
});

test('จองพร้อมกัน 10 คำขอ สำเร็จได้รายการเดียว', async () => {
  const results = await Promise.all(Array.from({ length: 10 }, () => call('POST', '/bookings', booking({ start: 900, end: 960 }), ann)));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
});

test('ปฏิเสธข้อมูลที่ไม่ถูกต้อง', async () => {
  for (const over of [
    { title: ' ' }, { attendees: 0 }, { attendees: 999 }, { date: '2026-02-31' }, { date: addDays(tomorrow, -3) },
    { date: addDays(tomorrow, 200) }, { start: 420 }, { end: 1110 }, { start: 610 }, { start: 720, end: 700 }, { start: '600' },
  ]) assert.equal((await call('POST', '/bookings', booking({ start: 780, end: 840, ...over }), ann)).status, 400, JSON.stringify(over));
});

test('แก้ไข/ยกเลิกได้เฉพาะเจ้าของหรือแอดมิน', async () => {
  const { body } = await call('POST', '/bookings', booking({ start: 480, end: 510 }), ann);
  assert.equal((await call('DELETE', `/bookings/${body.id}`, null, bob)).status, 403);
  assert.equal((await call('PUT', `/bookings/${body.id}`, booking({ start: 480, end: 540 }), ann)).body.end, 540);
  assert.equal((await call('PUT', `/bookings/${body.id}`, booking({ start: 480, end: 630 }), ann)).status, 409);
  assert.equal((await call('DELETE', `/bookings/${body.id}`, null, admin)).status, 204);
  assert.equal((await call('POST', '/bookings', booking({ start: 480, end: 510 }), bob)).status, 201);
});

test('จัดการห้องและผู้ใช้ได้เฉพาะแอดมิน', async () => {
  const room = { name: 'ห้องใหม่', type: 'ห้องประชุม', floor: '5', capacity: 4, equipment: ['จอทีวี', 'อื่น'] };
  assert.equal((await call('POST', '/rooms', room, ann)).status, 403);
  assert.equal((await call('GET', '/users', null, ann)).status, 403);
  assert.equal((await call('GET', '/bookings/upcoming', null, ann)).status, 403);
  const made = await call('POST', '/rooms', room, admin);
  assert.deepEqual(made.body.equipment, ['จอทีวี']);
  assert.equal((await call('POST', '/rooms', room, admin)).status, 409);
  assert.equal((await call('PUT', `/rooms/${rooms[3].id}`, { ...rooms[3], active: false }, admin)).status, 409);
  assert.equal((await call('PUT', `/rooms/${made.body.id}`, { ...room, active: false }, admin)).status, 200);
});

test('รีเซ็ตรหัสผ่านแล้ว session เดิมใช้ไม่ได้ เปลี่ยนรหัสเองได้', async () => {
  const cat = await register('แคท', 'cat@test.co');
  const { password } = (await call('POST', `/users/${cat.body.user.id}/reset-password`, {}, admin)).body;
  assert.equal((await call('GET', '/rooms', null, cat.cookie)).status, 401);
  const login = await call('POST', '/auth/login', { email: 'cat@test.co', password });
  assert.equal(login.status, 200);
  assert.equal((await call('POST', '/auth/password', { current: 'nope', next: 'password-2' }, login.cookie)).status, 400);
  assert.equal((await call('POST', '/auth/password', { current: password, next: 'password-2' }, login.cookie)).status, 204);
});
