import { useState } from 'react';

/** ห่อการส่งฟอร์ม: กันกดซ้ำและเก็บข้อความผิดพลาด */
export function useSubmit(fn) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event?.preventDefault();
    setBusy(true);
    setError('');
    try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return { busy, error, submit };
}
