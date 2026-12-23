import { useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../context.js';
import { addDays, clock, duration, longDate, range } from '../time.js';
import Dialog, { Field, FormError } from './Dialog.jsx';
import { useSubmit } from './useSubmit.js';

/** draft มี id = แก้ไขการจองเดิม, ไม่มี id = จองใหม่ */
export default function BookingDialog({ draft, rooms, onClose, onSaved }) {
  const { config, now, notify } = useApp();
  const editing = Boolean(draft.id);
  const [form, setForm] = useState({
    roomId: draft.roomId, date: draft.date, start: draft.start, end: draft.end,
    title: draft.title ?? '', attendees: draft.attendees ?? 1,
  });
  const [confirming, setConfirming] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const room = rooms.find((r) => r.id === form.roomId);

  const save = useSubmit(async () => {
    await api(editing ? `/bookings/${draft.id}` : '/bookings', {
      method: editing ? 'PUT' : 'POST', body: { ...form, attendees: Number(form.attendees) },
    });
    notify(editing ? 'บันทึกการจองแล้ว' : `จอง${room.name}แล้ว ${clock(form.start)}–${clock(form.end)}`);
    onSaved(form.date);
  });
  const cancel = useSubmit(async () => {
    await api(`/bookings/${draft.id}`, { method: 'DELETE' });
    notify('ยกเลิกการจองแล้ว');
    onSaved(form.date);
  });

  const setStart = (start) => set({ start, end: Math.min(config.close, start + (form.end - form.start)) });

  return (
    <Dialog title={editing ? 'แก้ไขการจอง' : 'จองห้อง'} onClose={onClose}>
      <form onSubmit={save.submit} className="space-y-4">
        <Field label="ห้อง" hint={room && [room.type, `ชั้น ${room.floor}`, ...room.equipment].join(', ')}>
          <select className="field" value={form.roomId} onChange={(e) => set({ roomId: Number(e.target.value) })}>
            {rooms.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.capacity} คน)</option>)}
          </select>
        </Field>
        <Field label="วันที่" hint={form.date && longDate(form.date)}>
          <input className="field" type="date" required min={now.date} max={addDays(now.date, config.maxDays)}
            value={form.date} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="เริ่ม">
            <select className="field" value={form.start} onChange={(e) => setStart(Number(e.target.value))}>
              {range(config.open, config.close - config.slot, config.slot).map((t) => <option key={t} value={t}>{clock(t)}</option>)}
            </select>
          </Field>
          <Field label="ถึง" hint={duration(form.end - form.start)}>
            <select className="field" value={form.end} onChange={(e) => set({ end: Number(e.target.value) })}>
              {range(form.start + config.slot, config.close, config.slot).map((t) => <option key={t} value={t}>{clock(t)}</option>)}
            </select>
          </Field>
        </div>
        <Field label="ใช้ห้องทำอะไร">
          <input className="field" required maxLength={120} autoFocus={!editing} placeholder="เช่น ประชุมทีมขาย" value={form.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label="จำนวนคน" hint={room && `ห้องนี้รับได้ ${room.capacity} คน`}>
          <input className="field" type="number" inputMode="numeric" required min={1} max={room?.capacity} value={form.attendees} onChange={(e) => set({ attendees: e.target.value })} />
        </Field>
        <FormError>{save.error || cancel.error}</FormError>
        <button className="btn btn-primary w-full" disabled={save.busy || cancel.busy}>{editing ? 'บันทึกการจอง' : 'จองห้อง'}</button>
        {editing && (confirming ? (
          <div className="rounded-md border border-line p-3">
            <p className="mb-2">ยกเลิกการจองนี้ใช่ไหม ห้องจะว่างให้คนอื่นจองทันที</p>
            <div className="flex gap-2">
              <button type="button" className="btn btn-danger" disabled={cancel.busy} onClick={cancel.submit}>ยกเลิกการจอง</button>
              <button type="button" className="btn btn-plain" onClick={() => setConfirming(false)}>เก็บไว้</button>
            </div>
          </div>
        ) : <button type="button" className="btn btn-danger w-full" onClick={() => setConfirming(true)}>ยกเลิกการจอง</button>)}
      </form>
    </Dialog>
  );
}
