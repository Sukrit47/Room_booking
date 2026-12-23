// วันที่เก็บเป็น 'YYYY-MM-DD' และเวลาเป็นนาทีนับจากเที่ยงคืน ตามเวลาของสำนักงาน
export const clock = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

const utc = (date) => new Date(`${date}T00:00:00Z`);
export function addDays(date, n) {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 7 วัน จันทร์ถึงอาทิตย์ ของสัปดาห์ที่มีวันนั้น */
export function weekOf(date) {
  const monday = addDays(date, -((utc(date).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}
const formatter = (options) => {
  const f = new Intl.DateTimeFormat('th-TH', { timeZone: 'UTC', ...options });
  return (date) => f.format(utc(date));
};
export const longDate = formatter({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const weekday = formatter({ weekday: 'short' });
export const weekdayShort = formatter({ weekday: 'narrow' });
export const monthName = formatter({ month: 'short' });

export function range(from, to, step) {
  const out = [];
  for (let t = from; t <= to; t += step) out.push(t);
  return out;
}
export function duration(min) {
  const h = Math.floor(min / 60);
  return [h && `${h} ชั่วโมง`, min % 60 && `${min % 60} นาที`].filter(Boolean).join(' ');
}
