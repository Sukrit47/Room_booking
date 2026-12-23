import { useState } from 'react';
import { api } from '../api.js';
import { Field, FormError } from '../components/Dialog.jsx';
import { useSubmit } from '../components/useSubmit.js';
import { useApp } from '../context.js';

// ลายตารางห้อง: [แถว, เริ่ม, ยาว, เป็นของฉัน]
const PATTERN = [[1, 1, 3], [1, 6, 4], [2, 3, 5, true], [2, 10, 3], [3, 1, 2], [3, 5, 3], [4, 7, 5], [5, 2, 4], [5, 9, 2, true], [6, 4, 3], [6, 8, 5]];

export default function Auth() {
  const { setUser, config } = useApp();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const registering = mode === 'register';
  const bind = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  const { busy, error, submit } = useSubmit(async () => {
    const { user } = await api(`/auth/${mode}`, { method: 'POST', body: form });
    setUser(user);
  });

  return (
    <main className="grid min-h-dvh bg-white lg:grid-cols-[minmax(26rem,2fr)_3fr]">
      <div className="mx-auto w-full max-w-md self-center px-6 py-10">
        <h1 className="text-3xl leading-snug font-semibold">จองห้องทำงาน</h1>
        <p className="mt-1 mb-8 text-quiet">{registering ? 'สร้างบัญชีเพื่อเริ่มจองห้อง' : 'เข้าสู่ระบบเพื่อดูห้องว่างและจองห้อง'}</p>
        <form key={mode} onSubmit={submit} className="space-y-4">
          {registering && <Field label="ชื่อ"><input className="field" autoComplete="name" required maxLength={80} {...bind('name')} /></Field>}
          <Field label="อีเมล" hint={registering && config.allowedDomains.length > 0 && `ใช้อีเมล @${config.allowedDomains.join(', @')}`}>
            <input className="field" type="email" autoComplete="username" required {...bind('email')} />
          </Field>
          <Field label="รหัสผ่าน" hint={registering && '8 ตัวอักษรขึ้นไป'}>
            <input className="field" type="password" autoComplete={registering ? 'new-password' : 'current-password'} required
              minLength={registering ? 8 : undefined} maxLength={128} {...bind('password')} />
          </Field>
          <FormError>{error}</FormError>
          <button className="btn btn-primary w-full" disabled={busy}>{registering ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}</button>
        </form>
        <p className="mt-6 text-quiet">
          {registering ? 'มีบัญชีแล้ว ' : 'ยังไม่มีบัญชี '}
          <button className="min-h-11 font-medium text-pine underline underline-offset-4" onClick={() => setMode(registering ? 'login' : 'register')}>
            {registering ? 'เข้าสู่ระบบ' : 'สร้างบัญชี'}
          </button>
        </p>
        {!registering && <p className="text-sm text-quiet">ลืมรหัสผ่าน ให้ติดต่อผู้ดูแลระบบเพื่อรีเซ็ต</p>}
      </div>
      <div aria-hidden="true" className="hidden grid-cols-12 grid-rows-6 gap-2 overflow-hidden bg-pine p-10 lg:grid">
        {PATTERN.map(([row, col, span, mine]) => (
          <div key={`${row}-${col}`} className={`rounded-md ${mine ? 'bg-mine' : 'bg-white/12'}`} style={{ gridRow: row, gridColumn: `${col} / span ${span}` }} />
        ))}
      </div>
    </main>
  );
}
