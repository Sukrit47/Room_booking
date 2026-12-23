import { useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../context.js';
import Dialog, { Field, FormError } from './Dialog.jsx';
import { useSubmit } from './useSubmit.js';

export default function PasswordDialog({ onClose }) {
  const { user, notify } = useApp();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { busy, error, submit } = useSubmit(async () => {
    await api('/auth/password', { method: 'POST', body: { current, next } });
    notify('เปลี่ยนรหัสผ่านแล้ว');
    onClose();
  });
  return (
    <Dialog title="เปลี่ยนรหัสผ่าน" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <input type="hidden" autoComplete="username" value={user.email} readOnly />
        <Field label="รหัสผ่านปัจจุบัน">
          <input className="field" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="รหัสผ่านใหม่" hint="8 ตัวอักษรขึ้นไป">
          <input className="field" type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <FormError>{error}</FormError>
        <button className="btn btn-primary w-full" disabled={busy}>เปลี่ยนรหัสผ่าน</button>
      </form>
    </Dialog>
  );
}
