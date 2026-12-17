import express from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4000;
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-in-production';
const db = new DatabaseSync(path.join(__dirname, 'store.db'));

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user', phone TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS categories(
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL,
  icon TEXT DEFAULT '🛍️', description TEXT DEFAULT '', sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS products(
  id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER REFERENCES categories(id),
  name TEXT NOT NULL, description TEXT DEFAULT '', price REAL NOT NULL DEFAULT 0,
  old_price REAL, currency TEXT DEFAULT 'USD', duration TEXT DEFAULT '',
  badge TEXT DEFAULT '', active INTEGER DEFAULT 1, stock INTEGER DEFAULT 99,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS orders(
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id),
  total REAL NOT NULL, currency TEXT DEFAULT 'USD', status TEXT DEFAULT 'pending',
  note TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS order_items(
  id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER REFERENCES orders(id),
  product_id INTEGER, name TEXT, price REAL, qty INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
`);

// ---- Migration: payment method + proof screenshot on orders ----
const orderCols = db.prepare('PRAGMA table_info(orders)').all().map(c => c.name);
if (!orderCols.includes('payment_method'))
  db.exec("ALTER TABLE orders ADD COLUMN payment_method TEXT DEFAULT ''");
if (!orderCols.includes('payment_proof'))
  db.exec("ALTER TABLE orders ADD COLUMN payment_proof TEXT DEFAULT ''");

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const PAYMENT_METHODS = ['kazawallet', 'shamcash'];
const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5MB

// Validate an image data-URL by declared type AND magic bytes; returns {ext, buffer} or throws
function parseProofImage(dataUrl) {
  if (typeof dataUrl !== 'string') throw new Error('لقطة شاشة إثبات الدفع مطلوبة');
  const m = dataUrl.match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new Error('الملف المرفوع يجب أن يكون صورة (PNG أو JPG أو WEBP)');
  const buffer = Buffer.from(m[2], 'base64');
  if (!buffer.length) throw new Error('الصورة فارغة');
  if (buffer.length > MAX_PROOF_BYTES) throw new Error('حجم الصورة أكبر من 5MB');
  const isPng = buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isGif = buffer.subarray(0, 4).toString() === 'GIF8';
  const isWebp = buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP';
  const ext = isPng ? 'png' : isJpg ? 'jpg' : isGif ? 'gif' : isWebp ? 'webp' : null;
  if (!ext) throw new Error('الملف المرفوع ليس صورة صالحة');
  return { ext, buffer };
}
function saveProof(orderId, dataUrl) {
  const { ext, buffer } = parseProofImage(dataUrl);
  const name = `order-${orderId}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), buffer);
  return name;
}

// ---- Seed (demo data only, editable from admin) ----
const seed = () => {
  if (db.prepare('SELECT COUNT(*) c FROM users').get().c === 0) {
    db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)')
      .run('مدير المتجر', 'admin@store.local', bcrypt.hashSync('admin123', 10), 'admin');
  }
  if (db.prepare('SELECT COUNT(*) c FROM categories').get().c === 0) {
    const cats = [
      ['اشتراكات الذكاء الاصطناعي', 'ai', '🤖', 'اشتراكات أدوات الذكاء الاصطناعي الشهرية والسنوية'],
      ['اشتراكات البث والموسيقى', 'streaming', '🎬', 'منصات مشاهدة وموسيقى بلا إعلانات'],
      ['شحن الألعاب', 'games', '🎮', 'شحن عملات وبطاقات الألعاب الشهيرة'],
      ['بطاقات ووسائل دفع', 'cards', '💳', 'بطاقات هدايا ووسائل دفع رقمية'],
      ['أرقام وحسابات', 'accounts', '📱', 'أرقام افتراضية وحسابات جاهزة'],
    ];
    const insC = db.prepare('INSERT INTO categories(name,slug,icon,description,sort) VALUES(?,?,?,?,?)');
    cats.forEach((c, i) => insC.run(c[0], c[1], c[2], c[3], i));
    const catId = (slug) => db.prepare('SELECT id FROM categories WHERE slug=?').get(slug).id;
    const products = [
      ['ai', 'اشتراك مساعد ذكاء اصطناعي — شهر', 'حساب شخصي مفعّل لمدة شهر مع ضمان كامل', 9.99, 14.99, 'شهر', 'الأكثر طلباً'],
      ['ai', 'اشتراك مساعد ذكاء اصطناعي — سنة', 'توفير أكبر مع الاشتراك السنوي', 79.99, 119.99, 'سنة', 'توفير 33%'],
      ['ai', 'أداة توليد صور احترافية — شهر', 'توليد صور بجودة عالية وبدون علامة مائية', 7.5, null, 'شهر', ''],
      ['streaming', 'اشتراك منصة مشاهدة — شهر', 'جودة عالية على جميع الأجهزة', 4.99, 6.99, 'شهر', ''],
      ['streaming', 'اشتراك موسيقى بلا إعلانات — شهر', 'استماع بلا حدود وتحميل دون اتصال', 3.49, null, 'شهر', 'جديد'],
      ['games', 'شحن 1000 عملة لعبة', 'يصل لحسابك خلال دقائق بعد تأكيد الطلب', 8.99, 10.99, 'فوري', ''],
      ['games', 'بطاقة شحن ألعاب 10$', 'كود رقمي يرسل بعد إتمام الطلب', 10.5, null, 'كود', ''],
      ['cards', 'بطاقة هدايا رقمية 25$', 'صالحة للمتاجر العالمية المدعومة', 26.5, null, 'كود', ''],
      ['accounts', 'رقم افتراضي للتفعيل', 'رقم لاستقبال رموز التفعيل لمرة واحدة', 1.99, 2.99, 'مرة واحدة', ''],
    ];
    const insP = db.prepare(`INSERT INTO products(category_id,name,description,price,old_price,duration,badge)
      VALUES(?,?,?,?,?,?,?)`);
    products.forEach(p => insP.run(catId(p[0]), p[1], p[2], p[3], p[4], p[5], p[6]));
  }
  const defaults = {
    store_name: 'متجري الرقمي', currency: 'USD',
    payment_instructions: 'بعد إنشاء الطلب تواصل معنا واتساب لإتمام الدفع (تحويل محلي أو USDT) وسنفعّل طلبك فور التأكيد.',
    whatsapp: '963900000000',
    kazawallet_account: 'k6241668',
    shamcash_address: '086499cf7899b0382a9a57ff2c3e344c',
    announcement: 'أسعار خاصة للتجار وأصحاب المحلات — تواصل معنا واتساب.',
  };
  const insS = db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)');
  Object.entries(defaults).forEach(([k, v]) => insS.run(k, v));
};
seed();

const app = express();
app.use(cors());
app.use(express.json({ limit: '8mb' })); // يتسع للقطة إثبات دفع بصيغة base64

const auth = (req, res, next) => {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  if (!t) return res.status(401).json({ error: 'يجب تسجيل الدخول' });
  try { req.user = jwt.verify(t, SECRET); next(); }
  catch { return res.status(401).json({ error: 'جلسة منتهية، سجل الدخول مجدداً' }); }
};
const adminOnly = (req, res, next) =>
  req.user.role === 'admin' ? next() : res.status(403).json({ error: 'صلاحيات المدير مطلوبة' });
const sign = (u) => jwt.sign({ id: u.id, name: u.name, email: u.email, role: u.role }, SECRET, { expiresIn: '7d' });

// ---- Public ----
app.get('/api/settings', (req, res) => {
  const rows = db.prepare('SELECT key,value FROM settings').all();
  res.json(Object.fromEntries(rows.map(r => [r.key, r.value])));
});
app.get('/api/categories', (req, res) =>
  res.json(db.prepare('SELECT * FROM categories ORDER BY sort,id').all()));
app.get('/api/products', (req, res) => {
  const { category, q } = req.query;
  let sql = `SELECT p.*, c.name category_name, c.slug category_slug FROM products p
             LEFT JOIN categories c ON c.id=p.category_id WHERE p.active=1`;
  const args = [];
  if (category) { sql += ' AND c.slug=?'; args.push(category); }
  if (q) { sql += ' AND (p.name LIKE ? OR p.description LIKE ?)'; args.push(`%${q}%`, `%${q}%`); }
  sql += ' ORDER BY p.id DESC';
  res.json(db.prepare(sql).all(...args));
});
app.get('/api/products/:id', (req, res) => {
  const p = db.prepare(`SELECT p.*, c.name category_name FROM products p
    LEFT JOIN categories c ON c.id=p.category_id WHERE p.id=? AND p.active=1`).get(req.params.id);
  if (!p) return res.status(404).json({ error: 'المنتج غير موجود' });
  res.json(p);
});

// ---- Auth ----
app.post('/api/auth/register', (req, res) => {
  const { name, email, password, phone } = req.body || {};
  if (!name || !email || !password || password.length < 6)
    return res.status(400).json({ error: 'الاسم والبريد وكلمة سر من 6 أحرف على الأقل مطلوبة' });
  if (db.prepare('SELECT id FROM users WHERE email=?').get(email))
    return res.status(409).json({ error: 'البريد مسجل مسبقاً' });
  const r = db.prepare('INSERT INTO users(name,email,password,phone) VALUES(?,?,?,?)')
    .run(name, email, bcrypt.hashSync(password, 10), phone || '');
  const u = db.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(r.lastInsertRowid);
  res.json({ token: sign(u), user: u });
});
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email || '');
  if (!u || !bcrypt.compareSync(password || '', u.password))
    return res.status(401).json({ error: 'بريد أو كلمة سر غير صحيحة' });
  res.json({ token: sign(u), user: { id: u.id, name: u.name, email: u.email, role: u.role } });
});
app.get('/api/me', auth, (req, res) =>
  res.json(db.prepare('SELECT id,name,email,role,phone,created_at FROM users WHERE id=?').get(req.user.id)));

// ---- Orders (user) ----
app.post('/api/orders', auth, (req, res) => {
  const items = req.body?.items || [];
  if (!items.length) return res.status(400).json({ error: 'السلة فارغة' });
  const method = req.body?.payment_method;
  if (!PAYMENT_METHODS.includes(method))
    return res.status(400).json({ error: 'اختر طريقة الدفع (KazaWallet أو شام كاش)' });
  let proof;
  try { proof = parseProofImage(req.body?.payment_proof); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  let total = 0; const lines = [];
  for (const it of items) {
    const p = db.prepare('SELECT * FROM products WHERE id=? AND active=1').get(it.product_id);
    if (!p) return res.status(400).json({ error: 'منتج غير متاح في السلة' });
    const qty = Math.max(1, parseInt(it.qty) || 1);
    total += p.price * qty;
    lines.push({ product_id: p.id, name: p.name, price: p.price, qty });
  }
  const r = db.prepare('INSERT INTO orders(user_id,total,note,payment_method,status) VALUES(?,?,?,?,?)')
    .run(req.user.id, total, req.body.note || '', method, 'pending_confirmation');
  const orderId = Number(r.lastInsertRowid);
  const ins = db.prepare('INSERT INTO order_items(order_id,product_id,name,price,qty) VALUES(?,?,?,?,?)');
  lines.forEach(l => ins.run(orderId, l.product_id, l.name, l.price, l.qty));
  const proofName = `order-${orderId}-${crypto.randomBytes(8).toString('hex')}.${proof.ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, proofName), proof.buffer);
  db.prepare('UPDATE orders SET payment_proof=? WHERE id=?').run(proofName, orderId);
  res.json({ id: orderId, total, status: 'pending_confirmation', payment_method: method });
});
// إعادة رفع إثبات الدفع (مثلاً بعد رفضه) لطلب الزبون نفسه
app.post('/api/orders/:id/payment-proof', auth, (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
  if (!order || (order.user_id !== req.user.id && req.user.role !== 'admin'))
    return res.status(404).json({ error: 'الطلب غير موجود' });
  if (['paid', 'completed', 'cancelled'].includes(order.status))
    return res.status(400).json({ error: 'لا يمكن رفع إثبات لطلب منتهٍ' });
  const method = req.body?.payment_method || order.payment_method;
  if (!PAYMENT_METHODS.includes(method))
    return res.status(400).json({ error: 'اختر طريقة الدفع (KazaWallet أو شام كاش)' });
  let proofName;
  try { proofName = saveProof(order.id, req.body?.payment_proof); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  if (order.payment_proof) fs.rmSync(path.join(UPLOAD_DIR, order.payment_proof), { force: true });
  db.prepare("UPDATE orders SET payment_proof=?, payment_method=?, status='pending_confirmation' WHERE id=?")
    .run(proofName, method, order.id);
  res.json({ ok: true, status: 'pending_confirmation' });
});
// عرض لقطة إثبات الدفع — لصاحب الطلب أو الأدمن فقط
app.get('/api/orders/:id/payment-proof', auth, (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id=?').get(req.params.id);
  if (!order || (order.user_id !== req.user.id && req.user.role !== 'admin') || !order.payment_proof)
    return res.status(404).json({ error: 'لا توجد لقطة إثبات لهذا الطلب' });
  const file = path.join(UPLOAD_DIR, path.basename(order.payment_proof));
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'ملف الإثبات غير موجود' });
  res.sendFile(file);
});
app.get('/api/my/orders', auth, (req, res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC').all(req.user.id);
  orders.forEach(o => o.items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id));
  res.json(orders);
});

// ---- Admin ----
app.get('/api/admin/stats', auth, adminOnly, (req, res) => {
  const one = (sql) => db.prepare(sql).get();
  res.json({
    users: one('SELECT COUNT(*) c FROM users').c,
    products: one('SELECT COUNT(*) c FROM products').c,
    categories: one('SELECT COUNT(*) c FROM categories').c,
    orders: one('SELECT COUNT(*) c FROM orders').c,
    pending_orders: one("SELECT COUNT(*) c FROM orders WHERE status IN ('pending','pending_confirmation')").c,
    awaiting_confirmation: one("SELECT COUNT(*) c FROM orders WHERE status='pending_confirmation'").c,
    revenue: one("SELECT COALESCE(SUM(total),0) s FROM orders WHERE status IN ('paid','completed')").s,
  });
});
app.get('/api/admin/products', auth, adminOnly, (req, res) =>
  res.json(db.prepare(`SELECT p.*, c.name category_name FROM products p
    LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.id DESC`).all()));
app.post('/api/admin/products', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  if (!b.name || b.price == null) return res.status(400).json({ error: 'الاسم والسعر مطلوبان' });
  const r = db.prepare(`INSERT INTO products(category_id,name,description,price,old_price,duration,badge,active,stock)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(b.category_id || null, b.name, b.description || '', b.price,
    b.old_price || null, b.duration || '', b.badge || '', b.active === 0 ? 0 : 1, b.stock ?? 99);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/admin/products/:id', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  db.prepare(`UPDATE products SET category_id=?,name=?,description=?,price=?,old_price=?,
    duration=?,badge=?,active=?,stock=? WHERE id=?`).run(b.category_id || null, b.name,
    b.description || '', b.price, b.old_price || null, b.duration || '', b.badge || '',
    b.active ? 1 : 0, b.stock ?? 99, req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/products/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM products WHERE id=?').run(req.params.id); res.json({ ok: true });
});
app.post('/api/admin/categories', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  if (!b.name) return res.status(400).json({ error: 'الاسم مطلوب' });
  const slug = (b.slug || b.name).trim().toLowerCase().replace(/\s+/g, '-');
  try {
    const r = db.prepare('INSERT INTO categories(name,slug,icon,description,sort) VALUES(?,?,?,?,?)')
      .run(b.name, slug, b.icon || '🛍️', b.description || '', b.sort || 0);
    res.json({ id: Number(r.lastInsertRowid) });
  } catch { res.status(409).json({ error: 'الرابط المختصر مستخدم مسبقاً' }); }
});
app.put('/api/admin/categories/:id', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  db.prepare('UPDATE categories SET name=?,icon=?,description=?,sort=? WHERE id=?')
    .run(b.name, b.icon || '🛍️', b.description || '', b.sort || 0, req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/categories/:id', auth, adminOnly, (req, res) => {
  db.prepare('UPDATE products SET category_id=NULL WHERE category_id=?').run(req.params.id);
  db.prepare('DELETE FROM categories WHERE id=?').run(req.params.id); res.json({ ok: true });
});
app.get('/api/admin/orders', auth, adminOnly, (req, res) => {
  const orders = db.prepare(`SELECT o.*, u.name user_name, u.email user_email FROM orders o
    LEFT JOIN users u ON u.id=o.user_id ORDER BY o.id DESC`).all();
  orders.forEach(o => o.items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(o.id));
  res.json(orders);
});
app.put('/api/admin/orders/:id/status', auth, adminOnly, (req, res) => {
  const allowed = ['pending', 'pending_confirmation', 'paid', 'completed', 'cancelled', 'payment_rejected'];
  if (!allowed.includes(req.body?.status)) return res.status(400).json({ error: 'حالة غير صالحة' });
  db.prepare('UPDATE orders SET status=? WHERE id=?').run(req.body.status, req.params.id);
  res.json({ ok: true });
});
app.get('/api/admin/users', auth, adminOnly, (req, res) =>
  res.json(db.prepare('SELECT id,name,email,role,phone,created_at FROM users ORDER BY id DESC').all()));
app.put('/api/admin/users/:id/role', auth, adminOnly, (req, res) => {
  if (!['user', 'admin'].includes(req.body?.role)) return res.status(400).json({ error: 'دور غير صالح' });
  db.prepare('UPDATE users SET role=? WHERE id=?').run(req.body.role, req.params.id);
  res.json({ ok: true });
});
app.put('/api/admin/settings', auth, adminOnly, (req, res) => {
  const up = db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  Object.entries(req.body || {}).forEach(([k, v]) => up.run(k, String(v)));
  res.json({ ok: true });
});

// Serve built frontend in production
const dist = path.join(__dirname, '..', 'dist');
app.use(express.static(dist));
app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html'), (e) => {
  if (e) res.status(200).send('Mini Store API يعمل. شغّل الواجهة بـ npm run dev أو ابنها بـ npm run build');
}));

app.listen(PORT, () => console.log(`API on http://localhost:${PORT}`));
