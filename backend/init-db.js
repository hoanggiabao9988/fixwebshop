import fs from 'node:fs/promises';
import 'dotenv/config';
import { pool } from './db.js';
const sql = await fs.readFile(new URL('../database/schema.sql', import.meta.url), 'utf8');
const statements = sql.split(';').map(s => s.trim()).filter(Boolean);
for (const statement of statements) await pool.query(statement);
for (const [column, definition] of [['image_url','MEDIUMTEXT NULL']]) {
  const [[row]] = await pool.execute('SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?', ['variants', column]);
  if (!Number(row.n)) await pool.query(`ALTER TABLE variants ADD COLUMN ${column} ${definition}`);
}
for (const [column, definition] of [['shipping_fee','BIGINT UNSIGNED NOT NULL DEFAULT 30000'],['shipping_voucher_code','VARCHAR(40) NULL'],['shipping_discount','BIGINT UNSIGNED NOT NULL DEFAULT 0']]) {
  const [[row]] = await pool.execute('SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?', ['orders', column]);
  if (!Number(row.n)) await pool.query(`ALTER TABLE orders ADD COLUMN ${column} ${definition}`);
}
await pool.execute("INSERT INTO store_settings(setting_key,setting_value) VALUES('shipping_fee','30000') ON DUPLICATE KEY UPDATE setting_key=VALUES(setting_key)");console.log('Database schema initialized.');
await pool.end();
