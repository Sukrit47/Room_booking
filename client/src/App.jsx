import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Route, Routes } from 'react-router';
import { LogOut } from 'lucide-react';
import { api } from './api.js';
import { AppContext } from './context.js';
import Admin from './pages/Admin.jsx';
import Auth from './pages/Auth.jsx';
import Board from './pages/Board.jsx';
import MyBookings from './pages/MyBookings.jsx';
import PasswordDialog from './components/PasswordDialog.jsx';

export default function App() {
  const [user, setUser] = useState();
  const [config, setConfig] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const timer = useRef();

  const notify = useCallback((message) => {
    clearTimeout(timer.current);
    setToast(message);
    timer.current = setTimeout(() => setToast(''), 4000);
  }, []);

  const loadConfig = useCallback(() => api('/config').then(setConfig), []);

  useEffect(() => {
    Promise.all([loadConfig(), api('/auth/me').then((r) => setUser(r.user))]).catch((e) => setError(e.message));
    const tick = setInterval(() => loadConfig().catch(() => {}), 60_000); // ให้เส้นเวลาปัจจุบันเดินตามเซิร์ฟเวอร์
    const expired = () => setUser(null);
    window.addEventListener('session-expired', expired);
    return () => { clearInterval(tick); window.removeEventListener('session-expired', expired); };
  }, [loadConfig]);

  if (error) return (
    <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
      <p>{error}</p>
      <button className="btn btn-primary" onClick={() => window.location.reload()}>ลองใหม่</button>
    </main>
  );
  if (!config || user === undefined) return <p className="p-8 text-quiet" role="status">กำลังโหลด</p>;

  const logout = async () => {
    try { await api('/auth/logout', { method: 'POST' }); setUser(null); } catch (e) { notify(e.message); }
  };
  const nav = ({ isActive }) =>
    `flex min-h-11 items-center rounded-md px-3 whitespace-nowrap ${isActive ? 'bg-white/15 font-semibold' : 'text-white/85 hover:bg-white/10'}`;

  return (
    <AppContext value={{ user, setUser, config, now: config.now, notify }}>
      {!user ? <Auth /> : (
        <>
          <header className="bg-pine text-white">
            <div className="mx-auto flex max-w-[90rem] flex-wrap items-center gap-x-6 px-4 py-2 sm:px-6">
              <span className="py-2 text-lg font-semibold">จองห้องทำงาน</span>
              <nav className="order-last -mx-3 flex w-full gap-1 sm:order-none sm:mx-0 sm:w-auto">
                <NavLink to="/" className={nav} end>ตารางห้อง</NavLink>
                <NavLink to="/my" className={nav}>การจองของฉัน</NavLink>
                {user.role === 'admin' && <NavLink to="/admin" className={nav}>จัดการระบบ</NavLink>}
              </nav>
              <div className="ml-auto flex items-center gap-1">
                <button className="min-h-11 max-w-44 truncate rounded-md px-3 hover:bg-white/10" title="เปลี่ยนรหัสผ่าน"
                  onClick={() => setPasswordOpen(true)}>{user.name}</button>
                <button className="grid size-11 place-content-center rounded-md hover:bg-white/10" aria-label="ออกจากระบบ" title="ออกจากระบบ" onClick={logout}>
                  <LogOut size={20} />
                </button>
              </div>
            </div>
          </header>
          <main className="mx-auto max-w-[90rem] px-4 py-6 sm:px-6">
            <Routes>
              <Route path="/" element={<Board />} />
              <Route path="/my" element={<MyBookings />} />
              {user.role === 'admin' && <Route path="/admin" element={<Admin />} />}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          {passwordOpen && <PasswordDialog onClose={() => setPasswordOpen(false)} />}
        </>
      )}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-50 flex justify-center">
        {toast && <p className="rounded-md bg-ink px-5 py-3 text-white">{toast}</p>}
      </div>
    </AppContext>
  );
}
