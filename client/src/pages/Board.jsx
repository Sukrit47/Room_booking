import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Users } from 'lucide-react';
import { api } from '../api.js';
import BookingDialog from '../components/BookingDialog.jsx';
import { useApp } from '../context.js';
import { addDays, clock, longDate, monthName, range, weekday, weekdayShort, weekOf } from '../time.js';

export default function Board() {
  const { user, config, now } = useApp();
  const { open, close, slot } = config;
  const [date, setDate] = useState(now.date);
  const [rooms, setRooms] = useState(null);
  const [bookings, setBookings] = useState({ date: null, list: [] });
  const [error, setError] = useState('');
  const [filter, setFilter] = useState({ type: '', people: '', equipment: '' });
  const [draft, setDraft] = useState(null);
  const [drag, setDrag] = useState(null);
  const latest = useRef(date);
  latest.current = date;

  const load = useCallback(async () => {
    try {
      const [r, list] = await Promise.all([api('/rooms'), api(`/bookings?date=${date}`)]);
      if (latest.current !== date) return; // เปลี่ยนวันไปแล้วระหว่างรอ
      setRooms(r);
      setBookings({ date, list });
      setError('');
    } catch (e) { setError(e.message); }
  }, [date]);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30_000);
    window.addEventListener('focus', load);
    return () => { clearInterval(timer); window.removeEventListener('focus', load); };
  }, [load]);

  const lastDate = addDays(now.date, config.maxDays);
  const loaded = bookings.date === date;
  const byRoom = (id) => (loaded ? bookings.list.filter((b) => b.roomId === id) : []);
  // ช่องที่กำลังดำเนินอยู่ยังจองได้
  const firstOpen = date < now.date ? close : date === now.date ? Math.max(open, now.minute - (now.minute % slot)) : open;
  const isFree = (list, t) => loaded && date <= lastDate && t >= firstOpen && !list.some((b) => b.start <= t && b.end > t);

  const openDraft = useCallback((roomId, start, end) => {
    if (end === undefined) {
      const next = bookings.list.filter((b) => b.roomId === roomId && b.start > start).map((b) => b.start);
      end = Math.min(start + 60, close, ...next);
    }
    setDraft({ roomId, date, start, end });
  }, [bookings, close, date]);

  useEffect(() => {
    if (!drag) return undefined;
    const finish = () => {
      setDrag(null);
      const [a, b] = [Math.min(drag.from, drag.to), Math.max(drag.from, drag.to)];
      openDraft(drag.roomId, a, a === b ? undefined : b + slot);
    };
    const abort = () => setDrag(null);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', abort);
    return () => { window.removeEventListener('pointerup', finish); window.removeEventListener('pointercancel', abort); };
  }, [drag, openDraft, slot]);

  const extend = (roomId, list, t) => {
    if (!drag || drag.roomId !== roomId || t === drag.to) return;
    const step = t > drag.from ? slot : -slot; // หยุดเมื่อชนรายการที่จองแล้ว
    let to = drag.from;
    while (to !== t && isFree(list, to + step)) to += step;
    setDrag({ ...drag, to });
  };

  // จอแคบ: เลื่อนตารางไปที่ช่วงเวลาปัจจุบันเมื่อเปิดหน้า
  const scroller = useRef();
  const ready = rooms !== null;
  useEffect(() => {
    const el = scroller.current;
    if (!el || date !== now.date) return;
    const track = el.querySelector('[data-track]');
    el.scrollLeft = (track.offsetWidth * (firstOpen - open)) / (close - open);
    // ตั้งใจให้ทำงานเฉพาะตอนเปิดหน้าหรือเปลี่ยนวัน
  }, [ready, date]);

  const slots = range(open, close - slot, slot);
  const pct = (t) => `${((t - open) / (close - open)) * 100}%`;
  const showNow = date === now.date && now.minute >= open && now.minute <= close;
  const visible = rooms?.filter((r) => (!filter.type || r.type === filter.type)
    && (!filter.people || r.capacity >= Number(filter.people))
    && (!filter.equipment || r.equipment.includes(filter.equipment)));

  function status(list) {
    if (!loaded || date !== now.date || now.minute < open || now.minute >= close) return null;
    const current = list.find((b) => b.start <= now.minute && b.end > now.minute);
    if (current) {
      let end = current.end;
      for (const b of list) if (b.start === end) end = b.end;
      return <span className="text-quiet">ไม่ว่างถึง {clock(end)}</span>;
    }
    const next = list.find((b) => b.start > now.minute);
    return <span className="font-medium text-[#14705f]">{next ? `ว่างถึง ${clock(next.start)}` : 'ว่างทั้งวันที่เหลือ'}</span>;
  }

  const arrow = 'grid size-11 shrink-0 place-content-center rounded-md hover:bg-white disabled:opacity-30';

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="mr-auto text-2xl font-semibold">{longDate(date)}</h1>
        {date !== now.date && <button className="btn btn-plain" onClick={() => setDate(now.date)}>ไปวันนี้</button>}
        <input type="date" aria-label="เลือกวันที่" className="field w-auto!" value={date} max={lastDate} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </div>

      <div className="mb-5 flex items-center gap-1">
        <button className={arrow} aria-label="สัปดาห์ก่อน" onClick={() => setDate(addDays(date, -7))}><ChevronLeft /></button>
        <div className="grid flex-1 grid-cols-7 gap-1">
          {weekOf(date).map((d) => (
            <button key={d} aria-label={longDate(d)} onClick={() => setDate(d)} aria-current={d === date ? 'date' : undefined} disabled={d > lastDate}
              className={`min-h-14 rounded-md px-1 leading-snug disabled:opacity-30 ${d === date ? 'bg-pine text-white' : `hover:bg-white ${d < now.date ? 'text-quiet' : ''}`}`}>
              <span className="block text-sm"><span className="sm:hidden">{weekdayShort(d)}</span><span className="hidden sm:inline">{weekday(d)}</span></span>
              <span className={`block text-sm sm:text-base ${d === now.date ? 'font-bold underline underline-offset-4' : 'font-medium'}`}>{Number(d.slice(8))}<span className="hidden sm:inline"> {monthName(d)}</span></span>
            </button>
          ))}
        </div>
        <button className={arrow} aria-label="สัปดาห์ถัดไป" disabled={date >= lastDate}
          onClick={() => setDate(addDays(date, 7) > lastDate ? lastDate : addDays(date, 7))}><ChevronRight /></button>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:flex">
        <select aria-label="ประเภทห้อง" className="field sm:w-48!" value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })}>
          <option value="">ทุกประเภทห้อง</option>{config.roomTypes.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select aria-label="จำนวนคน" className="field sm:w-40!" value={filter.people} onChange={(e) => setFilter({ ...filter, people: e.target.value })}>
          <option value="">กี่คนก็ได้</option>{[2, 4, 6, 8, 10, 15, 20].map((n) => <option key={n} value={n}>{n} คนขึ้นไป</option>)}
        </select>
        <select aria-label="อุปกรณ์" className="field col-span-2 sm:w-56!" value={filter.equipment} onChange={(e) => setFilter({ ...filter, equipment: e.target.value })}>
          <option value="">อุปกรณ์อะไรก็ได้</option>{config.equipment.map((t) => <option key={t}>{t}</option>)}
        </select>
        <div className="col-span-2 flex items-center gap-4 text-sm sm:ml-auto">
          <span className="flex items-center gap-2"><i className="size-4 rounded-sm bg-mine" />ฉันจอง</span>
          <span className="flex items-center gap-2"><i className="size-4 rounded-sm bg-taken" />มีคนจองแล้ว</span>
          <span className="flex items-center gap-2"><i className="size-4 rounded-sm border border-line bg-white" />ว่าง</span>
        </div>
      </div>

      {error && <p role="alert" className="mb-4 rounded-md bg-alert/10 px-4 py-3 text-alert">{error}</p>}

      {visible?.length === 0 ? (
        <div className="rounded-lg bg-white p-10 text-center">
          <p className="mb-4">{rooms.length ? 'ไม่มีห้องที่ตรงกับตัวกรอง' : 'ยังไม่มีห้องให้จอง ผู้ดูแลเพิ่มห้องได้ที่ จัดการระบบ'}</p>
          {rooms.length > 0 && <button className="btn btn-plain" onClick={() => setFilter({ type: '', people: '', equipment: '' })}>ล้างตัวกรอง</button>}
        </div>
      ) : visible && (
        <div ref={scroller} className="overflow-x-auto rounded-lg bg-white" tabIndex={0} role="region" aria-label="ตารางการใช้ห้อง">
          <div className="min-w-[68rem]">
            <div className="flex border-b border-line">
              <div className="sticky left-0 z-20 w-32 shrink-0 bg-white sm:w-60" />
              <div data-track className="relative h-9 flex-1">
                {slots.filter((t) => t % 60 === 0).map((t) => (
                  <span key={t} className="absolute bottom-1 pl-1.5 text-sm text-quiet tabular-nums" style={{ left: pct(t) }}>{clock(t)}</span>
                ))}
              </div>
            </div>
            {visible.map((room) => {
              const list = byRoom(room.id);
              const firstFree = slots.find((t) => isFree(list, t));
              return (
                <div key={room.id} className="flex border-b border-line last:border-0">
                  <div className="sticky left-0 z-20 w-32 shrink-0 border-r border-line bg-white p-3 sm:w-60 sm:px-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <h2 className="font-semibold">{room.name}</h2>
                      <span className="flex items-center gap-1 text-sm text-quiet"><Users size={14} aria-hidden="true" />{room.capacity}<span className="sr-only"> คน</span></span>
                    </div>
                    <p className="text-sm text-quiet">{room.type}<span className="hidden sm:inline"> ชั้น {room.floor}</span></p>
                    <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
                      {status(list) ?? <span />}
                      {firstFree !== undefined && (
                        <button className="-mx-2 min-h-9 rounded px-2 font-medium text-pine underline underline-offset-4 hover:bg-wall"
                          aria-label={`จอง${room.name}`} onClick={() => openDraft(room.id, firstFree)}>จอง</button>
                      )}
                    </div>
                  </div>
                  <div className="relative flex-1">
                    <div className="absolute inset-0 flex select-none">
                      {slots.map((t) => {
                        const free = isFree(list, t);
                        const picked = drag?.roomId === room.id && t >= Math.min(drag.from, drag.to) && t <= Math.max(drag.from, drag.to);
                        return (
                          <button key={t} type="button" tabIndex={-1} disabled={!free} aria-label={`จอง${room.name} ${clock(t)}`}
                            className={`flex-1 border-l ${t % 60 ? 'border-line/50' : 'border-line'} ${picked ? 'bg-mine/60' : free ? 'hover:bg-mine/30' : 'bg-wall/70'}`}
                            onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button === 0) { e.preventDefault(); setDrag({ roomId: room.id, from: t, to: t }); } }}
                            onPointerEnter={() => extend(room.id, list, t)}
                            onClick={(e) => { if (e.nativeEvent.pointerType !== 'mouse') openDraft(room.id, t); }} />
                        );
                      })}
                    </div>
                    {list.map((b) => {
                      const mine = b.userId === user.id;
                      const editable = (mine || user.role === 'admin') && (date > now.date || (date === now.date && b.end > now.minute));
                      const text = `${clock(b.start)}–${clock(b.end)}`;
                      const Tag = editable ? 'button' : 'div';
                      return (
                        <Tag key={b.id} title={`${b.title}\n${text}\n${b.userName}`} onClick={editable ? () => setDraft(b) : undefined}
                          className={`absolute inset-y-1.5 z-10 flex flex-col justify-start overflow-hidden rounded-md px-2 py-1 text-left text-sm leading-snug ${mine ? 'bg-mine' : 'bg-taken'} ${editable ? 'hover:brightness-95' : ''}`}
                          style={{ left: `calc(${pct(b.start)} + 2px)`, width: `calc(${((b.end - b.start) / (close - open)) * 100}% - 3px)` }}>
                          <span className="block w-full truncate font-semibold">{b.title}</span>
                          <span className="block w-full truncate tabular-nums">{text}</span>
                          <span className="block w-full truncate">{b.userName}</span>
                        </Tag>
                      );
                    })}
                    {showNow && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-alert" style={{ left: pct(now.minute) }} />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <p className="mt-3 text-sm text-quiet">คลิกช่องว่างเพื่อจอง หรือลากเมาส์เพื่อเลือกช่วงเวลา คลิกการจองของคุณเพื่อแก้ไขหรือยกเลิก</p>

      {draft && <BookingDialog draft={draft} rooms={rooms} onClose={() => setDraft(null)}
        onSaved={(d) => { setDraft(null); if (d === date) load(); else setDate(d); }} />}
    </>
  );
}
