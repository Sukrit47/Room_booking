export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    const base = import.meta.env.VITE_API_URL || '';
    res = await fetch(`${base}/api${path}`, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบเครือข่ายแล้วลองใหม่');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('session-expired'));
    throw new Error(data?.error || 'เซิร์ฟเวอร์ขัดข้อง ลองใหม่อีกครั้ง');
  }
  return data;
}
