import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcrypt';
import { pool } from './db.js';
const rl = readline.createInterface({ input, output });
try {
  const username = (await rl.question('Admin username: ')).trim();
  const password = await rl.question('Strong admin password (12+ chars): ');
  if (!/^[a-zA-Z0-9_.-]{3,80}$/.test(username) || password.length < 12) {
    throw new Error('Invalid username or password too short.');
  }
  const hash = await bcrypt.hash(password, 12);
  await pool.execute('INSERT INTO admins(username,password_hash) VALUES(?,?)', [username, hash]);
  console.log('Admin created.');
} catch (e) { console.error(e.message); process.exitCode = 1; }
finally { rl.close(); await pool.end(); }
