import 'dotenv/config';
import express from 'express';
import session from 'express-session';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
import { z } from 'zod';
import { getProvinces, getDistrictsByProvinceCode, getWardsByDistrictCode } from 'vn-local-divisions/legacy';
import { pool } from './db.js';
import { csrfToken, requireCsrf, requireAdmin, slugify } from './security.js';

const app = express();

// Express 4 không tự bắt lỗi của hàm async, nên bọc các handler async để lỗi đi vào middleware xử lý lỗi.
for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
  const original = app[method].bind(app);
  app[method] = (routePath, ...handlers) => original(routePath, ...handlers.map(h =>
    h.constructor.name === 'AsyncFunction' ? (req, res, next) => Promise.resolve(h(req, res, next)).catch(next) : h
  ));
}
const port = Number(process.env.PORT || 3000);
const demoMode = process.env.SHOP_DEMO_MODE === '1';
if (demoMode && (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1')) throw new Error('Local demo mode cannot run in production.');
if (process.env.TRUST_PROXY === '1' || process.env.VERCEL === '1') app.set('trust proxy', 1);
if (process.env.NODE_ENV === 'production' && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('Set SESSION_SECRET to a random value of at least 32 characters.');
}
app.disable('x-powered-by');
app.use(helmet({ crossOriginEmbedderPolicy: false, contentSecurityPolicy: { directives: { imgSrc: ["'self'", 'data:', 'https:'], scriptSrc: ["'self'", 'https://challenges.cloudflare.com'], frameSrc: ["'self'", 'https://challenges.cloudflare.com'], connectSrc: ["'self'", 'https://challenges.cloudflare.com'] } } }));
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

class MysqlSessionStore extends session.Store {
  get(sid, callback) {
    this._load(sid).then(value => callback(null, value), callback);
  }
  async _load(sid) {
    const [rows] = await pool.execute('SELECT sess, expires FROM sessions WHERE sid=?', [sid]);
    if (!rows[0]) return null;
    if (Number(rows[0].expires) <= Date.now()) {
      await pool.execute('DELETE FROM sessions WHERE sid=?', [sid]);
      return null;
    }
    return JSON.parse(rows[0].sess);
  }
  set(sid, sess, callback) {
    const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + (sess.cookie?.maxAge || 8 * 60 * 60 * 1000);
    pool.execute('INSERT INTO sessions(sid,expires,sess) VALUES(?,?,?) ON DUPLICATE KEY UPDATE expires=VALUES(expires),sess=VALUES(sess)', [sid, expires, JSON.stringify(sess)])
      .then(() => callback?.(null), error => callback?.(error));
  }
  touch(sid, sess, callback) {
    const expires = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + (sess.cookie?.maxAge || 8 * 60 * 60 * 1000);
    pool.execute('UPDATE sessions SET expires=? WHERE sid=?', [expires, sid]).then(() => callback?.(null), error => callback?.(error));
  }
  destroy(sid, callback) {
    pool.execute('DELETE FROM sessions WHERE sid=?', [sid]).then(() => callback?.(null), error => callback?.(error));
  }
}
const sessionStore = new MysqlSessionStore();
app.use(session({
  name: 'shop.sid', secret: process.env.SESSION_SECRET || (demoMode ? 'local-only-preview-secret-please-do-not-deploy' : undefined),
  ...(demoMode ? {} : { store: sessionStore }), resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'strict', maxAge: 8 * 60 * 60 * 1000 }
}));

const sampleProducts = [
  { id: 1, slug: 'tai-nghe-bluetooth-x1', name: 'Tai nghe Bluetooth X1 · Âm thanh sống động', description: 'Kết nối nhanh, pin bền, thiết kế gọn nhẹ dùng hằng ngày.', images: ['https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=85'], originalPrice: 405000, salePrice: 300000, active: 1, variants: [{ id: 1, size: 'Mặc định', color: 'Đen', stock: 24 }, { id: 2, size: 'Mặc định', color: 'Trắng', stock: 16 }] },
  { id: 2, slug: 'tui-deo-cheo-mini', name: 'Túi đeo chéo mini phong cách tối giản', description: 'Chất liệu nhẹ, nhiều ngăn tiện dụng, phù hợp đi chơi và đi học.', images: ['https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=900&q=85'], originalPrice: 270000, salePrice: 200000, active: 1, variants: [{ id: 3, size: 'Mặc định', color: 'Nâu', stock: 30 }, { id: 4, size: 'Mặc định', color: 'Đen', stock: 20 }] },
  { id: 3, slug: 'dong-ho-thoi-trang', name: 'Đồng hồ thời trang dây kim loại', description: 'Mặt đồng hồ thanh lịch, dây thép không gỉ, dễ phối đồ.', images: ['https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=900&q=85'], originalPrice: 560000, salePrice: 400000, active: 1, variants: [{ id: 5, size: 'Mặc định', color: 'Bạc', stock: 18 }] }
];
let demoData = { products: sampleProducts, orders: [], nextProductId: 4, nextVariantId: 6, shippingFee: 30000 };
const demoDataFile = path.resolve(process.env.SHOP_DEMO_FILE || 'data/shop-demo-data.json');
if (demoMode) {
  try { demoData = JSON.parse(await fs.readFile(demoDataFile, 'utf8')); }
  catch { await fs.mkdir(path.dirname(demoDataFile), { recursive: true }); await fs.writeFile(demoDataFile, JSON.stringify(demoData, null, 2)); }
  demoData.shippingFee = Number.isSafeInteger(demoData.shippingFee) ? demoData.shippingFee : 30000;
}
async function saveDemoData() {
  await fs.mkdir(path.dirname(demoDataFile), { recursive: true });
  await fs.writeFile(demoDataFile, JSON.stringify(demoData, null, 2), 'utf8');
}
const apiLimiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false });
const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false });
app.use('/api', apiLimiter);

const voucherKey=process.env.SESSION_SECRET||'local-only-preview-voucher-secret';
const visitIdSchema=z.string().regex(/^[A-Za-z0-9_-]{20,80}$/);
function signShippingVoucher(payload){return crypto.createHmac('sha256',voucherKey).update(payload).digest('base64url');}
function issueShippingVoucher(visitId){
  const draw=crypto.createHmac('sha256',voucherKey).update(`ship-v1:${visitId}`).digest();
  const percent=(draw[0]&1)?100:80;
  const voucher={visitId,percent,code:`SHIP${percent}-${draw.toString('hex').slice(0,6).toUpperCase()}`,expiresAt:Date.now()+24*60*60*1000};
  const payload=Buffer.from(JSON.stringify(voucher)).toString('base64url');
  return {...voucher,token:`${payload}.${signShippingVoucher(payload)}`};
}
function verifyShippingVoucher(visitId,token){
  if(!visitId||typeof token!=='string'||token.length>1000)return null;
  const [payload,signature,...rest]=token.split('.');if(!payload||!signature||rest.length)return null;
  const expected=Buffer.from(signShippingVoucher(payload)),provided=Buffer.from(signature);
  if(expected.length!==provided.length||!crypto.timingSafeEqual(expected,provided))return null;
  try{const voucher=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));if(voucher.visitId!==visitId||![80,100].includes(voucher.percent)||!/^SHIP(?:80|100)-[A-F0-9]{6}$/.test(voucher.code)||voucher.expiresAt<Date.now())return null;return voucher;}catch{return null;}
}
async function getShippingFee(){
  if(demoMode)return demoData.shippingFee;
  const [[row]]=await pool.execute("SELECT setting_value FROM store_settings WHERE setting_key='shipping_fee'");
  return Math.max(0,Number(row?.setting_value??30000));
}
app.get('/api/store-settings',async(req,res)=>res.json({shippingFee:await getShippingFee()}));
app.post('/api/shipping-voucher/issue',rateLimit({windowMs:15*60_000,limit:30}),async(req,res)=>{
  const parsed=z.object({visitId:visitIdSchema}).safeParse(req.body);if(!parsed.success)return res.status(400).json({error:'Phiên mua sắm không hợp lệ.'});
  res.set('Cache-Control','no-store');res.json(issueShippingVoucher(parsed.data.visitId));
});

app.get('/api/addresses/provinces',(req,res)=>{
  res.set('Cache-Control','public, max-age=86400');
  res.json(getProvinces().map(({code,shortName,unit})=>({code,name:shortName,unit})));
});
app.get('/api/addresses/provinces/:code/districts',(req,res)=>{
  res.set('Cache-Control','public, max-age=86400');
  res.json(getDistrictsByProvinceCode(req.params.code).map(({code,shortName,unit})=>({code,name:shortName,unit})));
});
app.get('/api/addresses/districts/:code/wards',(req,res)=>{
  res.set('Cache-Control','public, max-age=86400');
  res.json(getWardsByDistrictCode(req.params.code).map(({code,shortName,unit})=>({code,name:shortName,unit})));
});

const productInput = z.object({
  name: z.string().trim().min(2).max(180),
  slug: z.string().trim().max(180).optional(),
  description: z.string().max(10000).optional().default(''),
  images: z.array(z.string().max(600000).refine(url=>url.startsWith('https://')||/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url),{message:'Ảnh phải là HTTPS hoặc ảnh tải lên hợp lệ'})).max(8).default([]),
  salePrice: z.number().int().positive().max(1_000_000_000),
  discountPercent: z.number().int().min(0).max(90).default(0),
  active: z.boolean().default(true),
  variants: z.array(z.object({
    size: z.string().max(40).default(''), color: z.string().max(60).default(''), image: z.string().max(600000).optional().default(''),
    stock: z.number().int().min(0).max(100000)
  })).max(100)
}).transform(v => ({ ...v, originalPrice: Math.round(v.salePrice * (1 + v.discountPercent / 100)) }));

app.get('/api/products', async (req,res) => {
  if (demoMode) return res.json(demoData.products.filter(p=>p.active).map(p=>({...p,discountPercent:Math.round((p.originalPrice/p.salePrice-1)*100)})));
  const [rows] = await pool.query('SELECT id,slug,name,description,images,original_price originalPrice,sale_price salePrice FROM products WHERE active=1 ORDER BY created_at DESC');
  const [variants] = await pool.query('SELECT product_id productId,size,color,stock,image_url image FROM variants ORDER BY id');
  res.json(rows.map(r => ({...r, variants:variants.filter(v=>v.productId===r.id), discountPercent: Math.round((r.originalPrice/r.salePrice-1)*100)})));
});
app.get('/api/products/:slug', async (req,res) => {
  if (demoMode) {
    const p=demoData.products.find(x=>x.slug===req.params.slug&&x.active);
    if(!p)return res.status(404).json({error:'Product not found'});
    return res.json({...p,discountPercent:Math.round((p.originalPrice/p.salePrice-1)*100)});
  }
  const [[p]] = await pool.execute('SELECT id,slug,name,description,images,original_price originalPrice,sale_price salePrice FROM products WHERE slug=? AND active=1', [req.params.slug]);
  if (!p) return res.status(404).json({error:'Product not found'});
  const [variants] = await pool.execute('SELECT id,size,color,stock,image_url image FROM variants WHERE product_id=? ORDER BY id', [p.id]);
  res.json({...p, variants, discountPercent: Math.round((p.originalPrice/p.salePrice-1)*100)});
});

app.get('/api/csrf', (req,res) => res.json({ token: csrfToken(req) }));
app.get('/api/turnstile-config',(req,res)=>res.json({siteKey:process.env.TURNSTILE_SITE_KEY||'',enabled:Boolean(process.env.TURNSTILE_SITE_KEY&&process.env.TURNSTILE_SECRET_KEY)}));
app.post('/api/admin/login', authLimiter, async (req,res) => {
  const origin=req.get('origin');
  if(req.get('sec-fetch-site')==='cross-site')return res.status(403).json({error:'Yêu cầu đăng nhập không cùng nguồn.'});
  if(origin){try{if(new URL(origin).origin!==`${req.protocol}://${req.get('host')}`)return res.status(403).json({error:'Yêu cầu đăng nhập không cùng nguồn.'});}catch{return res.status(403).json({error:'Nguồn đăng nhập không hợp lệ.'});}}
  const parsed = z.object({username:z.string().min(3).max(80),password:z.string().min(1).max(200),turnstileToken:z.string().min(10).max(4096)}).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:'Invalid credentials'});
  if(!process.env.TURNSTILE_SECRET_KEY)return res.status(503).json({error:'Cloudflare Turnstile chưa được cấu hình.'});
  try{const verification=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({secret:process.env.TURNSTILE_SECRET_KEY,response:parsed.data.turnstileToken,remoteip:req.ip})});const result=await verification.json();if(!verification.ok||!result.success)return res.status(403).json({error:'Xác minh Cloudflare chưa thành công. Hãy thử lại.'});}catch{return res.status(503).json({error:'Không kết nối được Cloudflare để xác minh.'});}
  if (demoMode) {
    const username=process.env.DEMO_ADMIN_USER||'admin', password=process.env.DEMO_ADMIN_PASSWORD||'local-demo-2026';
    const provided=Buffer.from(String(parsed.data.password)), expected=Buffer.from(password);
    const ok=parsed.data.username===username&&provided.length===expected.length&&crypto.timingSafeEqual(provided,expected);
    if(!ok)return res.status(401).json({error:'Sai tài khoản hoặc mật khẩu'});
    await new Promise((resolve,reject)=>req.session.regenerate(e=>e?reject(e):resolve()));
    req.session.admin={id:1,username}; return res.json({ok:true});
  }
  const [[admin]] = await pool.execute('SELECT id,username,password_hash FROM admins WHERE username=?', [parsed.data.username]);
  const ok = admin && await bcrypt.compare(parsed.data.password, admin.password_hash);
  if (!ok) return res.status(401).json({error:'Invalid username or password'});
  await new Promise((resolve,reject)=>req.session.regenerate(e=>e?reject(e):resolve()));
  req.session.admin = {id:admin.id, username:admin.username};
  res.json({ok:true});
});
app.post('/api/admin/logout', requireAdmin, requireCsrf, (req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/admin/me', requireAdmin, (req,res)=>res.json(req.session.admin));
app.get('/api/admin/settings',requireAdmin,async(req,res)=>res.json({shippingFee:await getShippingFee()}));
app.patch('/api/admin/settings/shipping',requireAdmin,requireCsrf,async(req,res)=>{
  const parsed=z.object({shippingFee:z.number().int().min(0).max(1_000_000)}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Phí vận chuyển phải từ 0 đến 1.000.000đ.'});
  if(demoMode){demoData.shippingFee=parsed.data.shippingFee;await saveDemoData();return res.json({ok:true,shippingFee:demoData.shippingFee});}
  await pool.execute("INSERT INTO store_settings(setting_key,setting_value) VALUES('shipping_fee',?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)",[String(parsed.data.shippingFee)]);
  res.json({ok:true,shippingFee:parsed.data.shippingFee});
});

app.get('/api/admin/products', requireAdmin, async (req,res)=>{
  if (demoMode) return res.json(demoData.products);
  const [rows] = await pool.query('SELECT id,slug,name,description,images,original_price originalPrice,sale_price salePrice,active FROM products ORDER BY created_at DESC');
  const [variants] = await pool.query('SELECT id,product_id productId,size,color,stock,image_url image FROM variants ORDER BY id');
  res.json(rows.map(p=>({...p,variants:variants.filter(v=>v.productId===p.id)})));
});
app.post('/api/admin/products', requireAdmin, requireCsrf, async (req,res)=>{
  const parsed = productInput.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:parsed.error.issues[0].message});
  const d=parsed.data, slug=slugify(d.slug || d.name) + '-' + crypto.randomBytes(3).toString('hex');
  if (demoMode) {
    const id=demoData.nextProductId++, variants=d.variants.map(v=>({...v,id:demoData.nextVariantId++}));
    demoData.products.unshift({id,slug,name:d.name,description:d.description,images:d.images,originalPrice:d.originalPrice,salePrice:d.salePrice,active:d.active?1:0,variants});
    await saveDemoData(); return res.status(201).json({id,slug});
  }
  const conn=await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [r]=await conn.execute('INSERT INTO products(slug,name,description,images,original_price,sale_price,active) VALUES(?,?,?,?,?,?,?)',
      [slug,d.name,d.description,JSON.stringify(d.images),d.originalPrice,d.salePrice,d.active?1:0]);
    for(const v of d.variants) await conn.execute('INSERT INTO variants(product_id,size,color,stock,image_url) VALUES(?,?,?,?,?)',[r.insertId,v.size,v.color,v.stock,v.image||null]);
    await conn.commit();
    await pool.execute('INSERT INTO admin_audit(admin_id,action,target_type,target_id) VALUES(?,?,?,?)',[req.session.admin.id,'product.create','product',String(r.insertId)]);
    res.status(201).json({id:r.insertId,slug});
  } catch(e){await conn.rollback(); console.error(e);res.status(500).json({error:'Could not save product'});}
  finally{conn.release();}
});
app.patch('/api/admin/products/:id', requireAdmin, requireCsrf, async (req,res)=>{
  const parsed=productInput.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:parsed.error.issues[0].message});
  const d=parsed.data, id=Number(req.params.id);
  if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({error:'Invalid id'});
  if (demoMode) {
    const p=demoData.products.find(x=>x.id===id); if(!p)return res.status(404).json({error:'Not found'});
    Object.assign(p,{name:d.name,description:d.description,images:d.images,originalPrice:d.originalPrice,salePrice:d.salePrice,active:d.active?1:0,variants:d.variants.map(v=>({...v,id:demoData.nextVariantId++}))});
    await saveDemoData(); return res.json({ok:true});
  }
  const conn=await pool.getConnection();
  try{
    await conn.beginTransaction();
    const [r]=await conn.execute('UPDATE products SET name=?,description=?,images=?,original_price=?,sale_price=?,active=? WHERE id=?',
      [d.name,d.description,JSON.stringify(d.images),d.originalPrice,d.salePrice,d.active?1:0,id]);
    if(!r.affectedRows){await conn.rollback();return res.status(404).json({error:'Not found'});}
    await conn.execute('DELETE FROM variants WHERE product_id=?',[id]);
    for(const v of d.variants)await conn.execute('INSERT INTO variants(product_id,size,color,stock,image_url) VALUES(?,?,?,?,?)',[id,v.size,v.color,v.stock,v.image||null]);
    await conn.commit();res.json({ok:true});
  }catch(e){await conn.rollback();console.error(e);res.status(500).json({error:'Could not update product'});}
  finally{conn.release();}
});
app.delete('/api/admin/products/:id', requireAdmin, requireCsrf, async(req,res)=>{
  if (demoMode) { const p=demoData.products.find(x=>x.id===Number(req.params.id)); if(p){p.active=0;await saveDemoData();} return res.json({ok:!!p}); }
  const [r]=await pool.execute('UPDATE products SET active=0 WHERE id=?',[Number(req.params.id)]);
  res.json({ok:!!r.affectedRows});
});

const orderInput=z.object({
  customerName:z.string().trim().min(2).max(120),phone:z.string().trim().regex(/^[0-9+ .()-]{9,20}$/),
  provinceCode:z.string().regex(/^\d{2}$/),districtCode:z.string().regex(/^\d{3}$/),
  wardCode:z.string().regex(/^\d{5}$/),addressDetail:z.string().trim().min(3).max(255),
  shippingVisitId:visitIdSchema,shippingVoucherToken:z.string().min(20).max(1000),
  note:z.string().max(500).optional().default(''),paymentMethod:z.enum(['cod','bank_transfer']).default('cod'),
  items:z.array(z.object({productId:z.number().int().positive(),variantId:z.number().int().positive().nullable(),quantity:z.number().int().min(1).max(20)})).min(1).max(20)
});
app.post('/api/orders', rateLimit({windowMs:60_000,limit:8}), async(req,res)=>{
  const parsed=orderInput.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Please check the order information'});
  const raw=parsed.data, province=getProvinces().find(x=>x.code===raw.provinceCode), district=getDistrictsByProvinceCode(raw.provinceCode).find(x=>x.code===raw.districtCode), ward=getWardsByDistrictCode(raw.districtCode).find(x=>x.code===raw.wardCode);
  if(!province||!district||!ward)return res.status(400).json({error:'Vui lòng chọn tỉnh, huyện và xã/phường hợp lệ.'});
  const shippingVoucher=verifyShippingVoucher(raw.shippingVisitId,raw.shippingVoucherToken);
  if(!shippingVoucher)return res.status(400).json({error:'Voucher freeship của phiên này không hợp lệ. Tải lại trang để nhận voucher mới.'});
  const d={...raw,province:province.shortName,district:district.shortName,ward:ward.shortName};
  if (demoMode) {
    const lines=[],stockChanges=new Map(); let subtotal=0;
    for(const item of d.items){
      const p=demoData.products.find(x=>x.id===item.productId&&x.active);
      if(!p)return res.status(400).json({error:'A product is unavailable'});
      const variant=item.variantId?p.variants.find(v=>v.id===item.variantId):null;
      const alreadyReserved=variant?(stockChanges.get(variant.id)||0):0;
      if(item.variantId&&(!variant||variant.stock-alreadyReserved<item.quantity))return res.status(400).json({error:'Insufficient stock for a selected variant'});
      if(variant)stockChanges.set(variant.id,alreadyReserved+item.quantity);
      subtotal+=p.salePrice*item.quantity;
      lines.push({productName:p.name,size:variant?.size||'',color:variant?.color||'',quantity:item.quantity,unitPrice:p.salePrice});
    }
    const shippingFee=demoData.shippingFee,shippingDiscount=Math.floor(shippingFee*shippingVoucher.percent/100);
    for(const [variantId,quantity] of stockChanges){const variant=demoData.products.flatMap(p=>p.variants).find(v=>v.id===variantId);variant.stock-=quantity;}
    const total=subtotal+shippingFee-shippingDiscount;
    const code='DH'+Date.now().toString().slice(-8)+crypto.randomBytes(2).toString('hex').toUpperCase();
    demoData.orders.unshift({id:Date.now(),orderCode:code,customerName:d.customerName,phone:d.phone,province:d.province,district:d.district,ward:d.ward,addressDetail:d.addressDetail,note:d.note,paymentMethod:d.paymentMethod,status:'pending',subtotal,shippingFee,shippingVoucherCode:shippingVoucher.code,shippingDiscount,total,createdAt:new Date().toISOString(),items:lines});
    await saveDemoData(); return res.status(201).json({orderCode:code,subtotal,total,shippingFee,shippingDiscount});
  }
  const conn=await pool.getConnection();
  try{
    await conn.beginTransaction();
    let subtotal=0, itemRows=[];
    for(const item of d.items){
      const [[p]]=await conn.execute('SELECT id,name,sale_price FROM products WHERE id=? AND active=1 FOR UPDATE',[item.productId]);
      if(!p)throw new Error('A product is unavailable');
      let variant=null;
      if(item.variantId){
        [[variant]]=await conn.execute('SELECT id,size,color,stock FROM variants WHERE id=? AND product_id=? FOR UPDATE',[item.variantId,p.id]);
        if(!variant||variant.stock<item.quantity)throw new Error('Insufficient stock for a selected variant');
        await conn.execute('UPDATE variants SET stock=stock-? WHERE id=?',[item.quantity,variant.id]);
      }
      subtotal+=Number(p.sale_price)*item.quantity;
      itemRows.push({p,item,variant});
    }
    const shippingFee=await getShippingFee(),shippingDiscount=Math.floor(shippingFee*shippingVoucher.percent/100);
    const total=subtotal+shippingFee-shippingDiscount;
    const code='DH'+Date.now().toString().slice(-8)+crypto.randomBytes(2).toString('hex').toUpperCase();
    const [r]=await conn.execute(`INSERT INTO orders(order_code,customer_name,phone,province,district,ward,address_detail,note,payment_method,subtotal,shipping_fee,shipping_voucher_code,shipping_discount,total)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,[code,d.customerName,d.phone,d.province,d.district,d.ward,d.addressDetail,d.note,d.paymentMethod,subtotal,shippingFee,shippingVoucher.code,shippingDiscount,total]);
    for(const x of itemRows)await conn.execute(`INSERT INTO order_items(order_id,product_id,variant_id,product_name,size,color,quantity,unit_price)
      VALUES(?,?,?,?,?,?,?,?)`,[r.insertId,x.p.id,x.variant?.id||null,x.p.name,x.variant?.size||'',x.variant?.color||'',x.item.quantity,x.p.sale_price]);
    await conn.commit();res.status(201).json({orderCode:code,subtotal,total,shippingFee,shippingDiscount});
  }catch(e){await conn.rollback();res.status(400).json({error:e.message==='Insufficient stock for a selected variant'||e.message==='A product is unavailable'?e.message:'Unable to place order'});}
  finally{conn.release();}
});
app.get('/api/orders/track', rateLimit({windowMs:60_000,limit:10}), async(req,res)=>{
  const code=String(req.query.code||''), phone=String(req.query.phone||'');
  if(!/^DH[A-Z0-9]{8,20}$/.test(code)||phone.length<9||phone.length>20)return res.status(400).json({error:'Invalid lookup'});
  if (demoMode) { const o=demoData.orders.find(x=>x.orderCode===code&&x.phone===phone); return o?res.json(o):res.status(404).json({error:'Order not found'}); }
  const [[o]]=await pool.execute('SELECT order_code orderCode,status,created_at createdAt,subtotal,shipping_fee shippingFee,shipping_voucher_code shippingVoucherCode,shipping_discount shippingDiscount,total FROM orders WHERE order_code=? AND phone=?',[code,phone]);
  if(!o)return res.status(404).json({error:'Order not found'});
  const [items]=await pool.execute('SELECT product_name productName,size,color,quantity,unit_price unitPrice FROM order_items WHERE order_id=(SELECT id FROM orders WHERE order_code=?)',[code]);
  res.json({...o,items});
});
function normalizeVietnamPhone(value){
  let digits=String(value||'').replace(/\D/g,'');
  if(digits.startsWith('0084'))digits='0'+digits.slice(4);
  else if(digits.startsWith('84')&&digits.length>=11)digits='0'+digits.slice(2);
  return digits;
}
function publicOrderSummary(order){
  return {orderCode:order.orderCode,status:order.status,createdAt:order.createdAt,subtotal:order.subtotal,shippingFee:order.shippingFee,shippingVoucherCode:order.shippingVoucherCode||null,shippingDiscount:order.shippingDiscount||0,total:order.total,items:(order.items||[]).map(item=>({productName:item.productName,size:item.size||'',color:item.color||'',quantity:item.quantity,unitPrice:item.unitPrice}))};
}
app.post('/api/orders/by-phone',rateLimit({windowMs:15*60_000,limit:5,message:{error:'Bạn thử tra cứu quá nhiều lần. Hãy đợi một lúc rồi thử lại.'}}),async(req,res)=>{
  const parsed=z.object({phone:z.string().trim().regex(/^[0-9+ .()-]{9,20}$/)}).safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Vui lòng nhập số điện thoại đã đặt hàng.'});
  const national=normalizeVietnamPhone(parsed.data.phone);
  if(national.length<9||national.length>12)return res.status(400).json({error:'Số điện thoại không hợp lệ.'});
  const international=national.startsWith('0')?'84'+national.slice(1):national;
  if(demoMode){
    const found=demoData.orders.filter(order=>normalizeVietnamPhone(order.phone)===national).slice(0,20).map(publicOrderSummary);
    return res.json({orders:found});
  }
  const [rows]=await pool.execute(`SELECT id,order_code orderCode,status,created_at createdAt,subtotal,shipping_fee shippingFee,shipping_voucher_code shippingVoucherCode,shipping_discount shippingDiscount,total FROM orders WHERE REGEXP_REPLACE(phone,'[^0-9]','') IN (?,?) ORDER BY created_at DESC LIMIT 20`,[national,international]);
  const orders=[];
  for(const order of rows){
    const [items]=await pool.execute('SELECT product_name productName,size,color,quantity,unit_price unitPrice FROM order_items WHERE order_id=?',[order.id]);
    orders.push(publicOrderSummary({...order,items}));
  }
  res.json({orders});
});
const statuses=['pending','confirmed','packing','shipping','completed','cancelled','failed'];
app.get('/api/admin/orders', requireAdmin, async(req,res)=>{
  if (demoMode) return res.json(demoData.orders);
  const [orders]=await pool.query('SELECT id,order_code orderCode,customer_name customerName,phone,province,district,ward,address_detail addressDetail,note,payment_method paymentMethod,status,subtotal,shipping_fee shippingFee,shipping_voucher_code shippingVoucherCode,shipping_discount shippingDiscount,total,created_at createdAt FROM orders ORDER BY created_at DESC LIMIT 500');
  res.json(orders);
});
app.patch('/api/admin/orders/:id/status', requireAdmin, requireCsrf, async(req,res)=>{
  const status=z.enum(statuses).safeParse(req.body.status);
  if(!status.success)return res.status(400).json({error:'Invalid status'});
  if (demoMode) { const o=demoData.orders.find(x=>x.id===Number(req.params.id)); if(o){o.status=status.data;await saveDemoData();} return res.json({ok:!!o}); }
  const [r]=await pool.execute('UPDATE orders SET status=? WHERE id=?',[status.data,Number(req.params.id)]);
  res.json({ok:!!r.affectedRows});
});

const frontendDir = fileURLToPath(new URL('../frontend', import.meta.url));
const layoutItem=z.discriminatedUnion('type',[
  z.object({type:z.literal('product'),productId:z.number().int().positive()}),
  z.object({type:z.literal('image'),src:z.string().max(600000).refine(s=>s.startsWith('https://')||/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)),alt:z.string().max(160).default(''),href:z.string().max(500).refine(s=>!s||s.startsWith('https://')||/^\/(?!\/)/.test(s)).default('')})
]);
const layoutInput=z.array(z.object({
  type:z.enum(['banner','grid','row']),title:z.string().max(100).default(''),
  columns:z.number().int().min(1).max(3).default(2),autoScroll:z.boolean().default(false),items:z.array(layoutItem).max(12).default([])
})).max(15);
app.get('/api/storefront-layout',async(req,res)=>{
  if(demoMode)return res.json(demoData.storefrontLayout??null);
  const [[row]]=await pool.execute('SELECT layout_json FROM storefront_layout WHERE id=1');
  res.json(row?.layout_json??null);
});
app.put('/api/admin/storefront-layout',requireAdmin,requireCsrf,async(req,res)=>{
  const parsed=layoutInput.safeParse(req.body);
  if(!parsed.success)return res.status(400).json({error:'Bố cục hoặc ảnh chưa hợp lệ.'});
  if(demoMode){demoData.storefrontLayout=parsed.data;await saveDemoData();}
  else await pool.execute('INSERT INTO storefront_layout(id,layout_json) VALUES(1,?) ON DUPLICATE KEY UPDATE layout_json=VALUES(layout_json)',[JSON.stringify(parsed.data)]);
  res.json({ok:true});
});
app.get('/admin/design',(req,res)=>req.session?.admin?res.sendFile(path.join(frontendDir,'design.html')):res.redirect('/admin/login'));
app.use(express.static(frontendDir,{extensions:['html']}));
app.get('/admin/login',(req,res)=>res.sendFile(path.join(frontendDir,'admin-login.html')));
app.get('/admin',(req,res)=>req.session?.admin?res.sendFile(path.join(frontendDir,'admin.html')):res.redirect('/admin/login'));
app.get('/admin.js',(req,res)=>req.session?.admin?res.sendFile(path.join(frontendDir,'admin.js')):res.sendStatus(404));
app.get('/product/:slug',(req,res)=>res.sendFile(path.join(frontendDir,'product.html')));
app.get('/cart',(req,res)=>res.sendFile(path.join(frontendDir,'cart.html')));
app.get('/checkout',(req,res)=>res.sendFile(path.join(frontendDir,'checkout.html')));
app.get('/track',(req,res)=>res.sendFile(path.join(frontendDir,'track.html')));
app.get('*',(req,res)=>res.sendFile(path.join(frontendDir,'index.html')));

// Middleware xử lý lỗi: trả JSON gọn thay vì 500 trắng, và ghi chi tiết vào log của Vercel.
app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Dữ liệu gửi lên không hợp lệ.' });
  console.error('Unhandled error:', err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Lỗi máy chủ. Vui lòng thử lại sau.' });
});

export default app;
if (process.env.VERCEL !== '1') app.listen(port, demoMode ? '127.0.0.1' : undefined, ()=>console.log(demoMode?`Local preview: http://127.0.0.1:${port}`:`Shop running on port ${port}`));
