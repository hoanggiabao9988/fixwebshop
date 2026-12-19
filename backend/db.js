import mysql from 'mysql2/promise';
import 'dotenv/config';

const missingDbEnv = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'].filter(k => !process.env[k]);
if (missingDbEnv.length) {
  console.error(`[db] Thiếu biến môi trường: ${missingDbEnv.join(', ')}. Hãy khai báo trong Vercel → Settings → Environment Variables rồi Redeploy.`);
}
if (process.env.VERCEL === '1' && ['127.0.0.1', 'localhost'].includes(process.env.DB_HOST)) {
  console.error('[db] DB_HOST đang là localhost. Vercel không truy cập được localhost; hãy dùng host MySQL từ xa.');
}

export const pool = mysql.createPool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME, waitForConnections: true,
  ssl: process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  connectionLimit: 10, queueLimit: 0, charset: 'utf8mb4',
  enableKeepAlive: true
});
