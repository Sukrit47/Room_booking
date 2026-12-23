import { useState } from 'react';
import { CalendarDays, DoorOpen, Search, ShieldCheck, UserRound, Users } from 'lucide-react';
import { api } from '../api.js';
import BookingList from '../components/BookingList.jsx';
import Dialog, { Field, FormError } from '../components/Dialog.jsx';
import { useLoad } from '../components/useLoad.js';
import { useSubmit } from '../components/useSubmit.js';
import { useApp } from '../context.js';

const TABS = { dashboard: ['ภาพรวม', Dashboard], users: ['สมาชิก', UserList], rooms: ['ห้อง', Rooms], bookings: ['การจองทั้งหมด', AllBookings] };

export default function Admin() {
  const [tab, setTab] = useState('dashboard');
  const Panel = TABS[tab][1];
  return (
    <div className="max-w-5xl">
      <h1 className="mb-4 text-2xl font-semibold">จัดการระบบ</h1>
      <div className="mb-5 flex gap-1 border-b border-line">
        {Object.entries(TABS).map(([key, [label]]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}
            className={`-mb-px min-h-11 border-b-3 px-4 ${tab === key ? 'border-pine font-semibold' : 'border-transparent text-quiet hover:text-ink'}`}>{label}</button>
        ))}
      </div>
      <Panel />
    </div>
  );
}

function Dashboard() {
  const { data, error } = useLoad('/users/summary');
  const cards = data && [
    ['สมาชิกทั้งหมด', data.users, <Users key="users" />, 'ผู้ใช้ทั่วไปและผู้ดูแล'],
    ['ผู้ดูแลระบบ', data.admins, <ShieldCheck key="admins" />, 'บัญชีที่มีสิทธิ์จัดการระบบ'],
    ['ห้องที่เปิดใช้งาน', `${data.activeRooms}/${data.rooms}`, <DoorOpen key="rooms" />, 'ห้องที่พร้อมให้จอง'],
    ['การจองวันนี้', data.todayBookings, <CalendarDays key="today" />, `${data.upcomingBookings} รายการตั้งแต่วันนี้`],
  ];
  return (
    <>
      <FormError>{error}</FormError>
      {!data ? <p className="rounded-lg bg-white p-8 text-center text-quiet">กำลังโหลดข้อมูลภาพรวม</p> : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map(([label, value, icon, hint]) => (
              <div key={label} className="rounded-lg bg-white p-4">
                <div className="mb-3 flex items-center justify-between text-pine"><span className="text-sm text-quiet">{label}</span>{icon}</div>
                <p className="text-3xl font-semibold tabular-nums">{value}</p>
                <p className="mt-1 text-sm text-quiet">{hint}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="rounded-lg bg-white">
              <h2 className="border-b border-line px-4 py-3 font-semibold">สมาชิกที่สมัครล่าสุด</h2>
              {data.recentUsers.length ? <ul className="divide-y divide-line">{data.recentUsers.map((u) => (
                <li key={u.id} className="flex items-center gap-3 px-4 py-3">
                  <UserRound size={18} className="text-quiet" />
                  <span className="min-w-0 flex-1"><b className="block truncate">{u.name}</b><span className="block truncate text-sm text-quiet">{u.email}</span></span>
                  <span className="text-sm text-quiet">{u.role === 'admin' ? 'ผู้ดูแล' : 'ผู้ใช้'}</span>
                </li>
              ))}</ul> : <p className="p-5 text-quiet">ยังไม่มีสมาชิก</p>}
            </section>
            <section className="rounded-lg bg-white">
              <h2 className="border-b border-line px-4 py-3 font-semibold">การจองที่กำลังจะมาถึง</h2>
              {data.upcoming.length ? <ul className="divide-y divide-line">{data.upcoming.map((b) => (
                <li key={b.id} className="px-4 py-3"><div className="flex justify-between gap-3"><b className="truncate">{b.title}</b><span className="shrink-0 text-sm tabular-nums text-quiet">{b.date}</span></div><p className="text-sm text-quiet">{b.roomName} · {b.userName}</p></li>
              ))}</ul> : <p className="p-5 text-quiet">ยังไม่มีการจอง</p>}
            </section>
          </div>
        </>
      )}
    </>
  );
}

function Rooms() {
  const { data, error, reload } = useLoad('/rooms?all=1');
  const [editing, setEditing] = useState(null);
  return (
    <>
      <button className="btn btn-primary mb-4" onClick={() => setEditing({})}>เพิ่มห้อง</button>
      <FormError>{error}</FormError>
      <ul className="divide-y divide-line rounded-lg bg-white">
        {data?.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
            <span className="w-36 font-semibold">{r.name}</span>
            <span className="w-32">{r.type}</span>
            <span className="w-28 text-quiet">ชั้น {r.floor}, {r.capacity} คน</span>
            <span className="min-w-40 flex-1 text-sm text-quiet">{r.equipment.join(', ')}</span>
            {!r.active && <span className="text-sm font-medium text-alert">ปิดให้บริการ</span>}
            <button className="btn btn-plain" aria-label={`แก้ไข${r.name}`} onClick={() => setEditing(r)}>แก้ไข</button>
          </li>
        ))}
      </ul>
      {editing && <RoomDialog room={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function RoomDialog({ room, onClose, onSaved }) {
  const { config, notify } = useApp();
  const [form, setForm] = useState({ name: '', type: config.roomTypes[0], floor: '', capacity: 4, equipment: [], active: true, ...room });
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const { busy, error, submit } = useSubmit(async () => {
    await api(room.id ? `/rooms/${room.id}` : '/rooms', { method: room.id ? 'PUT' : 'POST', body: { ...form, capacity: Number(form.capacity) } });
    notify(room.id ? 'บันทึกห้องแล้ว' : 'เพิ่มห้องแล้ว');
    onSaved();
  });
  const toggle = (item) => set({ equipment: form.equipment.includes(item) ? form.equipment.filter((e) => e !== item) : [...form.equipment, item] });
  return (
    <Dialog title={room.id ? `แก้ไข${room.name}` : 'เพิ่มห้อง'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="ชื่อห้อง"><input className="field" required maxLength={60} value={form.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="ประเภท">
          <select className="field" value={form.type} onChange={(e) => set({ type: e.target.value })}>{config.roomTypes.map((t) => <option key={t}>{t}</option>)}</select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="ชั้น"><input className="field" required maxLength={20} value={form.floor} onChange={(e) => set({ floor: e.target.value })} /></Field>
          <Field label="จำนวนที่นั่ง"><input className="field" type="number" required min={1} max={1000} value={form.capacity} onChange={(e) => set({ capacity: e.target.value })} /></Field>
        </div>
        <fieldset>
          <legend className="mb-1 font-medium">อุปกรณ์</legend>
          <div className="flex flex-wrap gap-x-5">
            {config.equipment.map((item) => (
              <label key={item} className="flex min-h-10 items-center gap-2">
                <input type="checkbox" className="size-5 accent-pine" checked={form.equipment.includes(item)} onChange={() => toggle(item)} />{item}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex min-h-10 items-center gap-2 border-t border-line pt-3">
          <input type="checkbox" className="size-5 accent-pine" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />เปิดให้จอง
        </label>
        <FormError>{error}</FormError>
        <button className="btn btn-primary w-full" disabled={busy}>{room.id ? 'บันทึกห้อง' : 'เพิ่มห้อง'}</button>
      </form>
    </Dialog>
  );
}

function AllBookings() {
  const { data, error, reload } = useLoad('/bookings/upcoming');
  return (
    <>
      <FormError>{error}</FormError>
      {data?.length === 0 && <p className="rounded-lg bg-white p-10 text-center">ยังไม่มีการจองตั้งแต่วันนี้เป็นต้นไป</p>}
      {data && <BookingListWithEnded data={data} reload={reload} />}
    </>
  );
}

function BookingListWithEnded({ data, reload }) {
  const { now } = useApp();
  return <BookingList showOwner onChanged={reload} bookings={data.filter((b) => b.date > now.date || b.end > now.minute)} />;
}

function UserList() {
  const { user: me, notify } = useApp();
  const [query, setQuery] = useState('');
  const { data, error, reload } = useLoad(`/users${query ? `?q=${encodeURIComponent(query)}` : ''}`);
  const [reset, setReset] = useState(null);
  const setRole = async (u, role) => {
    try { await api(`/users/${u.id}/role`, { method: 'PUT', body: { role } }); notify(`เปลี่ยนสิทธิ์ของ ${u.name} แล้ว`); } catch (e) { notify(e.message); }
    reload();
  };
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <label className="relative min-w-60 flex-1"><Search size={18} className="pointer-events-none absolute left-3 top-3 text-quiet" /><input className="field pl-10!" placeholder="ค้นหาชื่อหรืออีเมล" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <button className="btn btn-plain" onClick={reload}>ค้นหา</button>
      </div>
      <FormError>{error}</FormError>
      <ul className="divide-y divide-line rounded-lg bg-white">
        {data?.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <span className="min-w-48 flex-1 wrap-anywhere"><b className="font-semibold">{u.name}</b><span className="block text-sm text-quiet">{u.email}</span></span>
            <span className="text-sm text-quiet">จองแล้ว {u.bookingCount} ครั้ง</span>
            {u.id === me.id ? <span className="text-quiet">บัญชีของคุณ</span> : (
              <>
                <select className="field w-36!" aria-label={`สิทธิ์ของ ${u.name}`} value={u.role} onChange={(e) => setRole(u, e.target.value)}>
                  <option value="user">ผู้ใช้</option><option value="admin">ผู้ดูแล</option>
                </select>
                <button className="btn btn-plain" onClick={() => setReset(u)}>รีเซ็ตรหัสผ่าน</button>
              </>
            )}
          </li>
        ))}
      </ul>
      {reset && <ResetDialog user={reset} onClose={() => setReset(null)} />}
    </>
  );
}

function ResetDialog({ user, onClose }) {
  const [password, setPassword] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    setPassword((await api(`/users/${user.id}/reset-password`, { method: 'POST', body: {} })).password);
  });
  return (
    <Dialog title="รีเซ็ตรหัสผ่าน" onClose={onClose}>
      {password ? (
        <>
          <p>รหัสผ่านชั่วคราวของ {user.name}</p>
          <p className="my-3 rounded-md bg-wall p-3 text-xl font-semibold select-all">{password}</p>
          <p className="text-quiet">แสดงครั้งเดียว ส่งให้เจ้าของบัญชี แล้วให้เปลี่ยนรหัสหลังเข้าสู่ระบบโดยกดที่ชื่อตัวเอง</p>
        </>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p>{user.name} จะออกจากระบบทุกเครื่อง และต้องใช้รหัสผ่านชั่วคราวที่ระบบสร้างให้</p>
          <FormError>{error}</FormError>
          <button className="btn btn-primary w-full" disabled={busy}>รีเซ็ตรหัสผ่าน</button>
        </form>
      )}
    </Dialog>
  );
}
