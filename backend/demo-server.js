import 'dotenv/config';
import crypto from 'node:crypto';

process.env.SHOP_DEMO_MODE = '1';
process.env.NODE_ENV = 'development';
process.env.COOKIE_SECURE = 'false';
process.env.SESSION_SECRET ||= crypto.randomBytes(32).toString('hex');
await import('./server.js');
