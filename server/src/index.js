import './env.js'; // ต้องโหลดก่อนไฟล์อื่น
import { app } from './app.js';
import { config } from './config.js';
import { seed } from './db.js';

await seed();
app.listen(config.port, (err) => {
  if (err) throw err;
  console.log(`API พร้อมใช้งานที่ http://localhost:${config.port}`);
});
