# ระบบจองห้องทำงาน

- **Front-end:** React 19, Tailwind CSS 4, Vite
- **Back-end:** Node.js, Express 5
- **ฐานข้อมูล:** SQLite ที่มากับ Node.js ไม่ต้องติดตั้งเพิ่ม (ไฟล์ `server/data/booking.db`)

## เริ่มใช้งาน

ต้องมี Node.js 22.22 ขึ้นไป

```bash
npm install
npm run dev
```

เปิด http://localhost:5173

รันครั้งแรกระบบสร้างบัญชีแอดมิน `admin@example.com` และแสดงรหัสผ่านใน console **ครั้งเดียว**
ถ้าต้องการกำหนดเอง ให้คัดลอก `.env.example` เป็น `.env` แล้วใส่ `ADMIN_EMAIL` และ `ADMIN_PASSWORD` ก่อนรันครั้งแรก

ถ้าไม่ได้จดรหัสไว้และยังไม่มีข้อมูลสำคัญ ให้ลบโฟลเดอร์ `server/data` แล้วรันใหม่

## ขึ้นเซิร์ฟเวอร์จริง

```bash
npm install
npm run build
npm start
```

เปิด http://localhost:3001 เซิร์ฟเวอร์เดียวให้บริการทั้งหน้าเว็บและ API

## Deploy ด้วย Cloudflare Workers + D1

Backend สำหรับ Cloudflare อยู่ในโฟลเดอร์ `worker` และใช้ D1 แทน SQLite ใน `server/data`.

1. ติดตั้ง Wrangler และล็อกอิน

```bash
npm install
npx wrangler login
```

2. สร้างฐานข้อมูล D1 แล้วนำ `database_id` ที่ได้ไปใส่ใน `wrangler.toml`

```bash
npm run db:create
```

3. สร้างตารางบน D1 และตั้งรหัสผ่านแอดมินเป็น secret

```bash
npm run db:migrate
npx wrangler secret put ADMIN_PASSWORD
```

4. Deploy API

```bash
npm run deploy:api
```

5. Deploy Frontend ด้วย Cloudflare Pages โดยตั้งค่า:

```text
Build command: npm run build
Build output directory: client/dist
Environment variable: VITE_API_URL=https://room-booking-api.<บัญชี>.workers.dev
```

ถ้าใช้ custom domain ของ Pages ให้ตั้ง `FRONTEND_ORIGIN` เป็น URL นั้นใน Worker variables เพื่อเปิด CORS เฉพาะเว็บของคุณ

ก่อนเปิดให้คนอื่นใช้:

1. วางหลัง reverse proxy ที่มี HTTPS แล้วตั้ง `COOKIE_SECURE=true` และ `TRUST_PROXY=1`
2. ตั้ง `ALLOWED_EMAIL_DOMAINS` เป็นโดเมนขององค์กร ระบบ**ยังไม่ได้ส่งอีเมลยืนยัน** จึงกรองได้แค่รูปแบบอีเมล ไม่ได้พิสูจน์ว่าเป็นเจ้าของอีเมลจริง
3. สำรองไฟล์ในโฟลเดอร์ `server/data` เป็นประจำ (หยุดเซิร์ฟเวอร์ก่อนคัดลอก)

## ปรับแต่ง

| ต้องการ | แก้ที่ |
|---|---|
| เวลาเปิดปิด จำนวนวันจองล่วงหน้า พอร์ต | `.env` |
| ห้อง | เมนู จัดการระบบ ในหน้าเว็บ |
| ประเภทห้องและรายการอุปกรณ์ | `server/src/rooms.js` |
| สีและฟอนต์ | `client/src/index.css` |

## ทดสอบ

```bash
npm test
```

## API

| Method | Path | ใช้ทำอะไร |
|---|---|---|
| POST | `/api/auth/register`, `/login`, `/logout`, `/password` | บัญชีผู้ใช้ |
| GET | `/api/auth/me`, `/api/config` | ผู้ใช้ปัจจุบัน และค่าตั้งระบบ |
| GET | `/api/rooms` | รายการห้อง |
| POST, PUT | `/api/rooms`, `/api/rooms/:id` | เพิ่ม แก้ไขห้อง (แอดมิน) |
| GET | `/api/bookings?date=YYYY-MM-DD` | การจองของวันนั้น |
| GET | `/api/bookings/mine` | การจองของฉัน |
| GET | `/api/bookings/upcoming` | การจองทั้งหมดตั้งแต่วันนี้ (แอดมิน) |
| POST, PUT, DELETE | `/api/bookings`, `/api/bookings/:id` | จอง แก้ไข ยกเลิก |
| GET, PUT, POST | `/api/users`, `/:id/role`, `/:id/reset-password` | จัดการผู้ใช้ (แอดมิน) |
| GET | `/api/users/summary` | สรุปข้อมูล Dashboard (แอดมิน) |

`start` และ `end` เป็นจำนวนนาทีนับจากเที่ยงคืน เช่น 09:00 = 540
