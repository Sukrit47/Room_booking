import { Link } from 'react-router';
import BookingList from '../components/BookingList.jsx';
import { FormError } from '../components/Dialog.jsx';
import { useLoad } from '../components/useLoad.js';
import { useApp } from '../context.js';

export default function MyBookings() {
  const { now } = useApp();
  const { data, error, reload } = useLoad('/bookings/mine');
  const ended = (b) => b.date < now.date || (b.date === now.date && b.end <= now.minute);
  const upcoming = data?.filter((b) => !ended(b));
  const past = data?.filter(ended).reverse();
  return (
    <div className="max-w-4xl">
      <h1 className="mb-5 text-2xl font-semibold">การจองของฉัน</h1>
      <FormError>{error}</FormError>
      {upcoming?.length === 0 && (
        <div className="mb-6 rounded-lg bg-white p-10 text-center">
          <p className="mb-4">ยังไม่มีการจองที่กำลังจะถึง</p>
          <Link to="/" className="btn btn-primary">ดูห้องว่าง</Link>
        </div>
      )}
      {upcoming && <BookingList bookings={upcoming} onChanged={reload} />}
      {past?.length > 0 && (
        <details>
          <summary className="min-h-11 py-2 font-medium">ที่ผ่านมาใน 30 วัน ({past.length})</summary>
          <div className="mt-2"><BookingList bookings={past} readOnly /></div>
        </details>
      )}
    </div>
  );
}
