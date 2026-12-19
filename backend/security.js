import crypto from 'node:crypto';

export function csrfToken(req) {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
  return req.session.csrf;
}
export function requireCsrf(req, res, next) {
  const token = req.get('x-csrf-token') || req.body?._csrf;
  const expected = req.session?.csrf || '';
  const a = Buffer.from(String(token || ''));
  const b = Buffer.from(String(expected || ''));
  if (a.length !== b.length || a.length === 0 || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: 'CSRF validation failed' });
  }
  next();
}
export function requireAdmin(req, res, next) {
  if (!req.session?.admin) return res.status(401).json({ error: 'Unauthorized' });
  next();
}
export function slugify(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/đ/g,'d').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,160);
}
