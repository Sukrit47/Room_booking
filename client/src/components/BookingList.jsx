import { useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../context.js';
import { clock, longDate } from '../time.js';
import BookingDialog from './BookingDialog.jsx';

/** รายการจองจัดกลุ่มตามวัน */
export default function BookingList({ bookings, showOwner, readOnly, onChanged }) {
  const { notify } = useApp();
  const [draft, setDraft] = useState(null);
  const [rooms, setRooms] = useState([]);
  const edit = async (b) => {
    try { setRooms(await api('/rooms')); setDraft(b); } catch (e) { notify(e.message); }
  };
  return (
    <>
      {[...Map.groupBy(bookings, (b) => b.date)].map(([date, list]) => (
        <section key={date} className="mb-6">
          <h3 className="mb-2 font-semibold">{longDate(date)}</h3>
          <ul className="divide-y divide-line rounded-lg bg-white">
            {list.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
                <span className="w-28 font-medium tabular-nums">{clock(b.start)}–{clock(b.end)}</span>
                <span className="w-40">{b.roomName} <span className="text-quiet">ชั้น {b.roomFloor}</span></span>
                <span className="min-w-40 flex-1 wrap-anywhere">{b.title}{showOwner && <span className="block text-sm text-quiet">{b.userName}</span>}</span>
                {!readOnly && <button className="btn btn-plain" aria-label={`แก้ไขการจอง ${b.title}`} onClick={() => edit(b)}>แก้ไข</button>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {draft && <BookingDialog draft={draft} rooms={rooms} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); onChanged(); }} />}
    </>
  );
}
