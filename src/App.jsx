import React, { useEffect, useState } from 'react';
import { Search, ShoppingBag, Zap, ShieldCheck, MessageCircle, Wallet, Banknote, Copy, Check, ImageUp, Bot, Clapperboard, Gamepad2, CreditCard, Smartphone, Sparkles } from 'lucide-react';

const api = async (path, opts = {}) => {
  const token = localStorage.getItem('token');
  const res = await fetch(path, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حدث خطأ');
  return data;
};
const STATUS = { pending: 'بانتظار الدفع', pending_confirmation: 'بانتظار تأكيد الدفع',
  paid: 'مدفوع', completed: 'مكتمل', cancelled: 'ملغي', payment_rejected: 'تم رفض إثبات الدفع' };
const PAYMENT_METHODS = { kazawallet: 'KazaWallet', shamcash: 'شام كاش' };

// فتح لقطة إثبات الدفع (محمية بالمصادقة) في تبويب جديد
const openProof = async (orderId) => {
  const token = localStorage.getItem('token');
  const res = await fetch(`/api/orders/${orderId}/payment-proof`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) { alert('تعذر فتح لقطة الإثبات'); return; }
  const url = URL.createObjectURL(await res.blob());
  window.open(url, '_blank');
};
const fileToDataUrl = (file) => new Promise((resolve, reject) => {
  if (!file) return reject(new Error('ارفع لقطة شاشة إثبات الدفع أولاً'));
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type))
    return reject(new Error('الملف يجب أن يكون صورة (PNG أو JPG أو WEBP)'));
  if (file.size > 5 * 1024 * 1024) return reject(new Error('حجم الصورة أكبر من 5MB'));
  const r = new FileReader();
  r.onload = () => resolve(r.result); r.onerror = () => reject(new Error('تعذرت قراءة الصورة'));
  r.readAsDataURL(file);
});

export default function App() {
  const [view, setView] = useState({ name: 'home' });
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  const [settings, setSettings] = useState({});
  const [categories, setCategories] = useState([]);
  const [cart, setCart] = useState(() => JSON.parse(localStorage.getItem('cart') || '[]'));
  const go = (name, extra = {}) => { setView({ name, ...extra }); window.scrollTo(0, 0); };

  useEffect(() => {
    api('/api/settings').then(setSettings).catch(() => {});
    api('/api/categories').then(setCategories).catch(() => {});
  }, [view.name]);
  useEffect(() => { localStorage.setItem('cart', JSON.stringify(cart)); }, [cart]);

  const [cartPulse, setCartPulse] = useState(0);
  const [toast, setToast] = useState(null);
  const addToCart = (p) => {
    setCart(c => {
      const found = c.find(i => i.id === p.id);
      return found ? c.map(i => i.id === p.id ? { ...i, qty: i.qty + 1 } : i)
                   : [...c, { id: p.id, name: p.name, price: p.price, qty: 1 }];
    });
    setCartPulse(n => n + 1);
    setToast({ id: Date.now(), msg: `انضاف «${p.name}» للسلة` });
  };
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2400);
    return () => clearTimeout(t);
  }, [toast]);
  const logout = () => { localStorage.removeItem('token'); localStorage.removeItem('user'); setUser(null); go('home'); };
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  return (
    <>
      {settings.announcement && <div className="topbar">{settings.announcement}</div>}
      <header><div className="nav">
        <a className="logo" href="#" onClick={e => { e.preventDefault(); go('home'); }}>{settings.store_name || 'متجري'}<span>.</span></a>
        <SearchBox go={go} />
        <div className="sp" />
        <button className="btn ghost" onClick={() => go('home')}>الرئيسية</button>
        <button className="btn ghost" onClick={() => go('cart')}><ShoppingBag size={17} className={cartPulse ? 'cart-icon-pop' : ''} key={`icon-${cartPulse}`} /> السلة <span className={`cart-dot ${cartPulse ? 'cart-dot-pop' : ''}`} key={`dot-${cartPulse}`}>{cartCount}</span></button>
        {user ? <>
          <button className="btn ghost" onClick={() => go('account')}>طلباتي</button>
          {user.role === 'admin' && <button className="btn" onClick={() => go('admin')}>لوحة الأدمن</button>}
          <span className="muted">أهلاً {user.name}</span>
          <button className="btn ghost" onClick={logout}>خروج</button>
        </> : <>
          <button className="btn ghost" onClick={() => go('login')}>تسجيل دخول</button>
          <button className="btn" onClick={() => go('register')}>حساب جديد</button>
        </>}
      </div></header>

      <main>
        {view.name === 'home' && <Home go={go} categories={categories} settings={settings} addToCart={addToCart} />}
        {view.name === 'category' && <ProductList go={go} addToCart={addToCart}
          title={view.title} query={`/api/products?category=${view.slug}`} />}
        {view.name === 'search' && <ProductList go={go} addToCart={addToCart}
          title={`نتائج البحث: ${view.q}`} query={`/api/products?q=${encodeURIComponent(view.q)}`} />}
        {view.name === 'product' && <ProductPage id={view.id} go={go} addToCart={addToCart} />}
        {view.name === 'cart' && <Cart cart={cart} setCart={setCart} go={go} user={user} settings={settings} />}
        {view.name === 'login' && <Auth mode="login" go={go} setUser={setUser} />}
        {view.name === 'register' && <Auth mode="register" go={go} setUser={setUser} />}
        {view.name === 'account' && <MyOrders />}
        {view.name === 'admin' && user?.role === 'admin' && <Admin categories={categories} />}
      </main>

      <footer>
        <b>{settings.store_name || 'متجري الرقمي'}</b> — وجهتك للخدمات الرقمية والاشتراكات وشحن الألعاب
        <div style={{ marginTop: 8 }}><a href="#" onClick={e => e.preventDefault()}>الشروط والأحكام</a></div>
      </footer>
      {toast && <div className="cart-toast" key={toast.id} role="status"><Check size={17} /> {toast.msg}</div>}
      {settings.whatsapp && <a className="wa" target="_blank" rel="noreferrer"
        href={`https://wa.me/${settings.whatsapp}`}><MessageCircle size={18} /> واتساب الإدارة</a>}
    </>
  );
}

function SearchBox({ go }) {
  const [q, setQ] = useState('');
  return <form className="search" onSubmit={e => { e.preventDefault(); if (q.trim()) go('search', { q }); }}>
    <Search size={17} /><input placeholder="ابحث عن خدمة أو اشتراك..." value={q} onChange={e => setQ(e.target.value)} />
  </form>;
}

const COVERS = {
  ai: { Icon: Bot, cls: 'cover-ai' },
  streaming: { Icon: Clapperboard, cls: 'cover-streaming' },
  games: { Icon: Gamepad2, cls: 'cover-games' },
  cards: { Icon: CreditCard, cls: 'cover-cards' },
  accounts: { Icon: Smartphone, cls: 'cover-accounts' },
};

function ProductCard({ p, go, addToCart }) {
  const [added, setAdded] = useState(false);
  const { Icon, cls } = COVERS[p.category_slug] || { Icon: Sparkles, cls: 'cover-default' };
  const buy = () => {
    addToCart(p);
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
  };
  return <article className="offer-card">
    <button type="button" className={`offer-cover ${cls}`} onClick={() => go('product', { id: p.id })}
      aria-label={`تفاصيل ${p.name}`}>
      {p.image
        ? <img src={p.image} alt={p.name} />
        : <><Icon className="offer-cover-icon" size={64} strokeWidth={1.4} />
            <span className="offer-cover-cat">{p.category_name}</span></>}
      {p.badge && <span className="offer-badge">{p.badge}</span>}
    </button>
    <div className="offer-actions">
      <button type="button" className={`offer-buy ${added ? 'added' : ''}`} onClick={buy}>
        {added ? <><Check size={17} /> انضاف للسلة</> : <><ShoppingBag size={17} /> شراء</>}
      </button>
      <div className="offer-price">
        <span className="price">{p.price}$</span>
        {p.old_price && <span className="old">{p.old_price}$</span>}
      </div>
    </div>
    <div className="offer-details">
      <h3 onClick={() => go('product', { id: p.id })}>{p.name}</h3>
      <div className="muted">{p.category_name}{p.duration && ` • ${p.duration}`}</div>
      <p className="muted">{p.description}</p>
      <button type="button" className="offer-more" onClick={() => go('product', { id: p.id })}>التفاصيل ←</button>
    </div>
  </article>;
}

function Home({ go, categories, settings, addToCart }) {
  const [products, setProducts] = useState([]);
  useEffect(() => { api('/api/products').then(setProducts).catch(() => {}); }, []);
  return <>
    <section className="hero">
      <div className="eyebrow">خدمات رقمية واشتراكات</div>
      <h1>أهلاً بك في <em>{settings.store_name || 'متجرنا الرقمي'}</em></h1>
      <p>اشتراكات رقمية، شحن ألعاب وتطبيقات، بطاقات وحسابات — تفعيل سريع ودعم واتساب</p>
      <div className="perks">
        <span className="perk"><Zap size={15} /> تفعيل سريع</span>
        <span className="perk"><ShieldCheck size={15} /> دفع محلي آمن</span>
        <span className="perk"><MessageCircle size={15} /> دعم واتساب</span>
      </div>
    </section>
    <h2 className="sec">التصنيفات</h2>
    <div className="grid">
      {categories.map(c => <div key={c.id} className="card cat"
        onClick={() => go('category', { slug: c.slug, title: c.name })}>
        <div className="icon">{c.icon}</div><h3>{c.name}</h3>
        <div className="muted">{c.description}</div>
      </div>)}
    </div>
    <h2 className="sec">أحدث الخدمات والاشتراكات</h2>
    <div className="grid products">{products.map(p => <ProductCard key={p.id} p={p} go={go} addToCart={addToCart} />)}</div>
  </>;
}

function ProductList({ title, query, go, addToCart }) {
  const [products, setProducts] = useState(null);
  useEffect(() => { api(query).then(setProducts).catch(() => setProducts([])); }, [query]);
  return <>
    <h2 className="sec">{title}</h2>
    {products === null ? <p>جارٍ التحميل...</p> :
      products.length === 0 ? <p className="muted">لا توجد نتائج مطابقة لبحثك</p> :
      <div className="grid products">{products.map(p => <ProductCard key={p.id} p={p} go={go} addToCart={addToCart} />)}</div>}
  </>;
}

function ProductPage({ id, go, addToCart }) {
  const [p, setP] = useState(null);
  useEffect(() => { api(`/api/products/${id}`).then(setP).catch(() => {}); }, [id]);
  if (!p) return <p>جارٍ التحميل...</p>;
  return <div className="product-hero">
    {p.badge && <span className="badge">{p.badge}</span>}
    <h2>{p.name}</h2>
    <div className="muted">{p.category_name} {p.duration && `• المدة: ${p.duration}`}</div>
    <p>{p.description}</p>
    <div><span className="price">{p.price}$</span>{p.old_price && <span className="old">{p.old_price}$</span>}</div>
    <button className="btn" onClick={() => { addToCart(p); go('cart'); }}>أضف للسلة وإتمام الطلب</button>
  </div>;
}

function CopyValue({ value, label }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = value; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };
  return <div className="pay-value">
    <div><div className="muted">{label}</div><b dir="ltr">{value}</b></div>
    <button type="button" className="btn ghost sm" onClick={copy}>{copied ? <><Check size={15} /> تم النسخ</> : <><Copy size={15} /> نسخ</>}</button>
  </div>;
}

function PaymentInstructions({ method, settings, total }) {
  if (method === 'kazawallet') return <div className="pay-box">
    <b>الدفع عبر محفظة KazaWallet</b>
    <p style={{ margin: '6px 0' }}>أرسل مبلغ <b>{total.toFixed(2)}$</b> إلى رقم الحساب التالي،
      ثم ارفع لقطة شاشة لعملية الإرسال لتأكيد طلبك:</p>
    <CopyValue label="رقم حساب KazaWallet" value={settings.kazawallet_account || 'k6241668'} />
  </div>;
  return <div className="pay-box">
    <b>الدفع عبر شام كاش</b>
    <p style={{ margin: '6px 0' }}>أرسل مبلغ <b>{total.toFixed(2)}$</b> إلى العنوان التالي
      أو امسح الباركود، ثم ارفع لقطة شاشة لعملية الإرسال لتأكيد طلبك:</p>
    <CopyValue label="عنوان شام كاش" value={settings.shamcash_address || '086499cf7899b0382a9a57ff2c3e344c'} />
    <img className="pay-qr" src="/sham-cash-qr.jpg" alt="باركود شام كاش" />
  </div>;
}

function Cart({ cart, setCart, go, user, settings }) {
  const [note, setNote] = useState('');
  const [method, setMethod] = useState('kazawallet');
  const [proofFile, setProofFile] = useState(null);
  const [proofPreview, setProofPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const total = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const pickProof = (file) => {
    setProofFile(file || null); setErr('');
    setProofPreview(file ? URL.createObjectURL(file) : '');
  };
  const checkout = async () => {
    setErr('');
    if (!user) return go('login');
    setBusy(true);
    try {
      const payment_proof = await fileToDataUrl(proofFile);
      const r = await api('/api/orders', { method: 'POST', body: JSON.stringify({
        items: cart.map(i => ({ product_id: i.id, qty: i.qty })), note,
        payment_method: method, payment_proof }) });
      setCart([]);
      setMsg(`تم إنشاء طلبك رقم #${r.id} بمبلغ ${r.total}$ عبر ${PAYMENT_METHODS[method]} — ` +
        'طلبك الآن بانتظار تأكيد الدفع، وسنفعّله فور مراجعة لقطة الإثبات.');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  if (msg) return <div className="form"><div className="ok">{msg}</div>
    <button className="btn" onClick={() => go('account')}>عرض طلباتي</button></div>;
  return <>
    <h2 className="sec">سلة التسوق</h2>
    {err && <div className="err">{err}</div>}
    {cart.length === 0 ? <p className="muted">سلتك فارغة</p> : <>
      <div className="table-wrap"><table><thead><tr><th>المنتج</th><th>السعر</th><th>الكمية</th><th></th></tr></thead>
        <tbody>{cart.map(i => <tr key={i.id}><td>{i.name}</td><td>{i.price}$</td>
          <td><input type="number" min="1" style={{ width: 70 }} value={i.qty}
            onChange={e => setCart(cart.map(x => x.id === i.id ? { ...x, qty: Math.max(1, +e.target.value || 1) } : x))} /></td>
          <td><button className="btn red sm" onClick={() => setCart(cart.filter(x => x.id !== i.id))}>حذف</button></td>
        </tr>)}</tbody></table></div>
      <div className="form" style={{ marginInline: 0, maxWidth: 640 }}>
        <b>المجموع المطلوب: {total.toFixed(2)}$</b>
        <textarea placeholder="ملاحظات الطلب (حسابك/رقمك للتفعيل...)" value={note} onChange={e => setNote(e.target.value)} />
        <b>طريقة الدفع</b>
        <div className="row">
          {Object.entries(PAYMENT_METHODS).map(([k, label]) =>
            <label key={k} className={`pay-method ${method === k ? 'on' : ''}`}>
              <input type="radio" name="pay-method" style={{ width: 'auto' }}
                checked={method === k} onChange={() => setMethod(k)} />
              {k === 'kazawallet' ? <Wallet size={18} /> : <Banknote size={18} />} {label}
            </label>)}
        </div>
        <PaymentInstructions method={method} settings={settings} total={total} />
        <label><b style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><ImageUp size={17} /> لقطة شاشة إثبات الدفع *</b>
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={e => pickProof(e.target.files[0])} />
        </label>
        {proofPreview && <img className="proof-preview" src={proofPreview} alt="معاينة إثبات الدفع" />}
        <button className="btn green" disabled={busy} onClick={checkout}>
          {busy ? 'جارٍ الإرسال...' : user ? 'تأكيد الطلب وإرسال إثبات الدفع' : 'سجل الدخول لإتمام الطلب'}</button>
      </div>
    </>}
  </>;
}

function Auth({ mode, go, setUser }) {
  const [f, setF] = useState({ name: '', email: '', password: '', phone: '' });
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try {
      const r = await api(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify(f) });
      localStorage.setItem('token', r.token); localStorage.setItem('user', JSON.stringify(r.user));
      setUser(r.user); go(r.user.role === 'admin' ? 'admin' : 'home');
    } catch (e2) { setErr(e2.message); }
  };
  return <form className="form" onSubmit={submit}>
    <h2 style={{ margin: 0 }}>{mode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}</h2>
    {err && <div className="err">{err}</div>}
    {mode === 'register' && <>
      <input placeholder="الاسم الكامل" required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
      <input placeholder="رقم الواتساب (اختياري)" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
    </>}
    <input type="email" placeholder="البريد الإلكتروني" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
    <input type="password" placeholder="كلمة السر" required value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
    <button className="btn">{mode === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
    <button type="button" className="btn ghost" onClick={() => go(mode === 'login' ? 'register' : 'login')}>
      {mode === 'login' ? 'ليس لديك حساب؟ أنشئ حساباً' : 'لديك حساب؟ سجل الدخول'}</button>
  </form>;
}

function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('');
  const load = () => api('/api/my/orders').then(setOrders).catch(() => {});
  useEffect(load, []);
  const reupload = async (order, file) => {
    setErr(''); setMsg('');
    try {
      const payment_proof = await fileToDataUrl(file);
      await api(`/api/orders/${order.id}/payment-proof`, { method: 'POST',
        body: JSON.stringify({ payment_proof, payment_method: order.payment_method }) });
      setMsg(`تم رفع إثبات دفع جديد للطلب #${order.id} — بانتظار تأكيد الدفع`);
      load();
    } catch (e) { setErr(e.message); }
  };
  return <>
    <h2 className="sec">طلباتي</h2>
    {msg && <div className="ok">{msg}</div>}
    {err && <div className="err">{err}</div>}
    {orders.length === 0 ? <p className="muted">لا طلبات بعد</p> :
      <div className="table-wrap"><table><thead><tr><th>#</th><th>المنتجات</th><th>المجموع</th><th>طريقة الدفع</th><th>الحالة</th><th>إثبات الدفع</th><th>التاريخ</th></tr></thead>
        <tbody>{orders.map(o => <tr key={o.id}><td>{o.id}</td>
          <td>{o.items.map(i => `${i.name} ×${i.qty}`).join('، ')}</td>
          <td>{o.total}$</td>
          <td>{PAYMENT_METHODS[o.payment_method] || '-'}</td>
          <td><span className={`status st-${o.status}`}>{STATUS[o.status] || o.status}</span></td>
          <td><div className="row">
            {o.payment_proof && <button className="btn ghost sm" onClick={() => openProof(o.id)}>عرض اللقطة</button>}
            {['pending', 'payment_rejected'].includes(o.status) &&
              <label className="btn ghost sm" style={{ cursor: 'pointer' }}>رفع إثبات
                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" style={{ display: 'none' }}
                  onChange={e => e.target.files[0] && reupload(o, e.target.files[0])} />
              </label>}
          </div></td>
          <td>{o.created_at}</td></tr>)}</tbody></table></div>}
  </>;
}

// ---------------- Admin ----------------
function Admin({ categories }) {
  const [tab, setTab] = useState('stats');
  return <>
    <h2 className="sec">لوحة تحكم الأدمن</h2>
    <div className="tabs">
      {[['stats', 'الإحصائيات'], ['products', 'المنتجات'], ['categories', 'التصنيفات'],
        ['orders', 'الطلبات'], ['users', 'المستخدمون'], ['settings', 'الإعدادات']]
        .map(([k, label]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>)}
    </div>
    {tab === 'stats' && <AdminStats />}
    {tab === 'products' && <AdminProducts categories={categories} />}
    {tab === 'categories' && <AdminCategories />}
    {tab === 'orders' && <AdminOrders />}
    {tab === 'users' && <AdminUsers />}
    {tab === 'settings' && <AdminSettings />}
  </>;
}

function AdminStats() {
  const [s, setS] = useState(null);
  useEffect(() => { api('/api/admin/stats').then(setS).catch(() => {}); }, []);
  if (!s) return <p>جارٍ التحميل...</p>;
  return <div className="stats">
    <div className="stat"><b>{s.orders}</b>طلب</div>
    <div className="stat"><b>{s.pending_orders}</b>طلب بانتظار الدفع</div>
    <div className="stat"><b>{s.awaiting_confirmation ?? 0}</b>بانتظار تأكيد الدفع</div>
    <div className="stat"><b>{s.revenue}$</b>إيرادات مؤكدة</div>
    <div className="stat"><b>{s.products}</b>منتج</div>
    <div className="stat"><b>{s.categories}</b>تصنيف</div>
    <div className="stat"><b>{s.users}</b>مستخدم</div>
  </div>;
}

function AdminProducts({ categories }) {
  const [items, setItems] = useState([]);
  const [f, setF] = useState({ name: '', description: '', price: '', old_price: '', duration: '', badge: '', category_id: '', active: 1 });
  const load = () => api('/api/admin/products').then(setItems).catch(() => {});
  useEffect(load, []);
  const save = async (e) => {
    e.preventDefault();
    const body = { ...f, price: +f.price, old_price: f.old_price ? +f.old_price : null,
      category_id: f.category_id ? +f.category_id : null, active: f.active ? 1 : 0 };
    if (f.id) await api(`/api/admin/products/${f.id}`, { method: 'PUT', body: JSON.stringify(body) });
    else await api('/api/admin/products', { method: 'POST', body: JSON.stringify(body) });
    setF({ name: '', description: '', price: '', old_price: '', duration: '', badge: '', category_id: '', active: 1 });
    load();
  };
  return <>
    <form className="form" style={{ maxWidth: 'none', marginInline: 0 }} onSubmit={save}>
      <b>{f.id ? 'تعديل منتج' : 'إضافة منتج / خدمة'}</b>
      <div className="row">
        <input className="grow" placeholder="الاسم" required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <select style={{ width: 220 }} value={f.category_id} onChange={e => setF({ ...f, category_id: e.target.value })}>
          <option value="">بدون تصنيف</option>
          {categories.map(c => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
        </select>
      </div>
      <textarea placeholder="الوصف" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} />
      <div className="row">
        <input type="number" step="0.01" placeholder="السعر $" required value={f.price} onChange={e => setF({ ...f, price: e.target.value })} />
        <input type="number" step="0.01" placeholder="السعر قبل الخصم" value={f.old_price || ''} onChange={e => setF({ ...f, old_price: e.target.value })} />
        <input placeholder="المدة (شهر/سنة...)" value={f.duration} onChange={e => setF({ ...f, duration: e.target.value })} />
        <input placeholder="شارة (الأكثر طلباً...)" value={f.badge} onChange={e => setF({ ...f, badge: e.target.value })} />
        <label className="row"><input type="checkbox" style={{ width: 'auto' }} checked={!!f.active}
          onChange={e => setF({ ...f, active: e.target.checked ? 1 : 0 })} /> مفعّل</label>
      </div>
      <button className="btn">{f.id ? 'حفظ التعديل' : 'إضافة المنتج'}</button>
    </form>
    <div className="table-wrap"><table><thead><tr><th>المنتج</th><th>التصنيف</th><th>السعر</th><th>الحالة</th><th></th></tr></thead>
      <tbody>{items.map(p => <tr key={p.id}><td>{p.name}</td><td>{p.category_name || '-'}</td>
        <td>{p.price}$</td><td>{p.active ? 'مفعّل' : 'موقوف'}</td>
        <td><div className="row">
          <button className="btn ghost sm" onClick={() => setF({ ...p, old_price: p.old_price || '' })}>تعديل</button>
          <button className="btn red sm" onClick={async () => { if (confirm('حذف المنتج؟')) { await api(`/api/admin/products/${p.id}`, { method: 'DELETE' }); load(); } }}>حذف</button>
        </div></td></tr>)}</tbody></table></div>
  </>;
}

function AdminCategories() {
  const [items, setItems] = useState([]);
  const [f, setF] = useState({ name: '', icon: '🛍️', description: '' });
  const load = () => api('/api/categories').then(setItems).catch(() => {});
  useEffect(load, []);
  const save = async (e) => {
    e.preventDefault();
    if (f.id) await api(`/api/admin/categories/${f.id}`, { method: 'PUT', body: JSON.stringify(f) });
    else await api('/api/admin/categories', { method: 'POST', body: JSON.stringify(f) });
    setF({ name: '', icon: '🛍️', description: '' }); load();
  };
  return <>
    <form className="form" style={{ maxWidth: 'none', marginInline: 0 }} onSubmit={save}>
      <b>{f.id ? 'تعديل تصنيف' : 'إضافة تصنيف'}</b>
      <div className="row">
        <input style={{ width: 80 }} value={f.icon} onChange={e => setF({ ...f, icon: e.target.value })} />
        <input className="grow" placeholder="اسم التصنيف" required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} />
        <input className="grow" placeholder="الوصف" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} />
      </div>
      <button className="btn">{f.id ? 'حفظ' : 'إضافة'}</button>
    </form>
    <div className="table-wrap"><table><thead><tr><th></th><th>التصنيف</th><th>الوصف</th><th></th></tr></thead>
      <tbody>{items.map(c => <tr key={c.id}><td>{c.icon}</td><td>{c.name}</td><td>{c.description}</td>
        <td><div className="row">
          <button className="btn ghost sm" onClick={() => setF(c)}>تعديل</button>
          <button className="btn red sm" onClick={async () => { if (confirm('حذف التصنيف؟')) { await api(`/api/admin/categories/${c.id}`, { method: 'DELETE' }); load(); } }}>حذف</button>
        </div></td></tr>)}</tbody></table></div>
  </>;
}

function AdminOrders() {
  const [orders, setOrders] = useState([]);
  const load = () => api('/api/admin/orders').then(setOrders).catch(() => {});
  useEffect(load, []);
  const setStatus = async (id, status) => {
    await api(`/api/admin/orders/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }); load();
  };
  return <div className="table-wrap"><table><thead><tr><th>#</th><th>الزبون</th><th>المنتجات</th><th>المجموع</th><th>طريقة الدفع</th><th>إثبات الدفع</th><th>ملاحظة</th><th>الحالة / التأكيد</th></tr></thead>
    <tbody>{orders.map(o => <tr key={o.id}
      className={o.status === 'pending_confirmation' ? 'awaiting' : ''}><td>{o.id}</td>
      <td>{o.user_name}<div className="muted">{o.user_email}</div></td>
      <td>{o.items.map(i => `${i.name} ×${i.qty}`).join('، ')}</td>
      <td>{o.total}$</td>
      <td>{PAYMENT_METHODS[o.payment_method] || '-'}</td>
      <td>{o.payment_proof
        ? <button className="btn ghost sm" onClick={() => openProof(o.id)}>عرض اللقطة</button>
        : <span className="muted">لا إثبات</span>}</td>
      <td>{o.note || '-'}</td>
      <td>
        <span className={`status st-${o.status}`}>{STATUS[o.status] || o.status}</span>
        {o.status === 'pending_confirmation' && <div className="row" style={{ marginTop: 6 }}>
          <button className="btn green sm" onClick={() => setStatus(o.id, 'paid')}>✅ تأكيد الدفع</button>
          <button className="btn red sm" onClick={() => setStatus(o.id, 'payment_rejected')}>رفض الإثبات</button>
        </div>}
        <select style={{ width: 170, marginTop: 6 }} value={o.status} onChange={e => setStatus(o.id, e.target.value)}>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </td></tr>)}</tbody></table></div>;
}

function AdminUsers() {
  const [users, setUsers] = useState([]);
  const load = () => api('/api/admin/users').then(setUsers).catch(() => {});
  useEffect(load, []);
  return <div className="table-wrap"><table><thead><tr><th>الاسم</th><th>البريد</th><th>الهاتف</th><th>الدور</th><th>التسجيل</th></tr></thead>
    <tbody>{users.map(u => <tr key={u.id}><td>{u.name}</td><td dir="ltr">{u.email}</td><td>{u.phone || '-'}</td>
      <td><select style={{ width: 120 }} value={u.role} onChange={async e => {
        await api(`/api/admin/users/${u.id}/role`, { method: 'PUT', body: JSON.stringify({ role: e.target.value }) }); load();
      }}><option value="user">مستخدم</option><option value="admin">أدمن</option></select></td>
      <td>{u.created_at}</td></tr>)}</tbody></table></div>;
}

function AdminSettings() {
  const [f, setF] = useState({});
  const [msg, setMsg] = useState('');
  useEffect(() => { api('/api/settings').then(setF).catch(() => {}); }, []);
  const save = async (e) => {
    e.preventDefault();
    await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(f) });
    setMsg('تم حفظ الإعدادات ✅');
  };
  const field = (key, label, area) => <label>{label}
    {area ? <textarea value={f[key] || ''} onChange={e => setF({ ...f, [key]: e.target.value })} />
          : <input value={f[key] || ''} onChange={e => setF({ ...f, [key]: e.target.value })} />}
  </label>;
  return <form className="form" style={{ maxWidth: 640, marginInline: 0 }} onSubmit={save}>
    {msg && <div className="ok">{msg}</div>}
    {field('store_name', 'اسم المتجر')}
    {field('announcement', 'شريط الإعلان العلوي', true)}
    {field('whatsapp', 'رقم واتساب الإدارة (بصيغة دولية)')}
    {field('kazawallet_account', 'رقم حساب KazaWallet لاستقبال الدفع')}
    {field('shamcash_address', 'عنوان شام كاش لاستقبال الدفع')}
    {field('payment_instructions', 'تعليمات دفع إضافية (اختياري)', true)}
    <button className="btn">حفظ الإعدادات</button>
  </form>;
}
