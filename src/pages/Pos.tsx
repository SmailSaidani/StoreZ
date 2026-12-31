import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { db, type Category, type Method, type Product, type Unit } from '../db';
import { L, catName, categories, money, r } from '../i18n';
import { checkout, lookup, type CartLine } from '../logic';
import { Empty, Field, MethodPick, Modal, Num, match, toast, useAction } from '../ui';
import { ScanButton, useScan } from '../scan';
import { CustomerPick } from './Customers';
import { Receipt } from './Sales';
import type { Go } from '../App';

// kept outside the component so switching page does not lose the cart
let saved: { lines: CartLine[]; discount: number; customer?: string } = { lines: [], discount: 0 };

export default function Pos({ go }: { go: Go }) {
  const [cart, setCartState] = useState(saved), [q, setQ] = useState(''), [cat, setCat] = useState<Category | ''>(''), [pick, setPick] = useState<Product>(), [paying, setPaying] = useState(false), [done, setDone] = useState<string>();
  const setCart = (f: (c: typeof saved) => typeof saved) => setCartState((c) => (saved = f(c)));
  const setLine = (n: number, ch: Partial<CartLine>) => setCart((c) => ({ ...c, lines: c.lines.map((l, i) => (i === n ? { ...l, ...ch } : l)) }));
  const products = useLiveQuery(async () => (await db.products.where('stock').equals('shop').toArray()).filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name)));
  const add = (p: Product, u?: Unit) => {
    if (!p.qty) return toast(`${p.name} : ${L('rupture de stock', 'out of stock')}`);
    if (p.serial && !u) return setPick(p);
    setCart((c) => {
      if (u) return c.lines.some((l) => l.unitId === u.id) ? c : { ...c, lines: [...c.lines, { productId: p.id, unitId: u.id, imei: u.imei, name: p.name, qty: 1, price: u.price || p.price }] };
      const n = c.lines.findIndex((l) => l.productId === p.id);
      if (n < 0) return { ...c, lines: [...c.lines, { productId: p.id, name: p.name, qty: 1, price: p.price }] };
      return { ...c, lines: c.lines.map((l, i) => (i === n ? { ...l, qty: Math.min(l.qty + 1, p.qty) } : l)) };
    });
  };
  useScan(async (code) => {
    const f = await lookup(code);
    if (f && 'product' in f) { add(f.product, f.unit); toast(f.product.name); }
    else if (f) go('repairs', f.repair.id);
    else toast(`${L('Code inconnu', 'Unknown code')} : ${code}`);
  });
  // phones only: the shortcut disappears once the cart itself is on screen
  const [seen, setSeen] = useState(false);
  useEffect(() => { const el = document.getElementById('cart'); if (!el) return; const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting)); io.observe(el); return () => io.disconnect(); }, [!products]);
  if (!products) return null;
  const used = categories.filter((c) => products.some((p) => p.category === c));
  const list = products.filter((p) => (!cat || p.category === cat) && match(q, p.name, p.brand, p.fits, p.barcode));
  const gross = r(cart.lines.reduce((a, l) => a + r(l.qty * l.price), 0)), total = Math.max(0, r(gross - cart.discount));
  return <div className="till">
    <section>
      <h1>{L('Vente', 'New sale')}</h1>
      <div className="bar"><input id="pos-q" type="search" className="grow" placeholder={L('Rechercher ou scanner', 'Search or scan')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('Rechercher', 'Search')} /><ScanButton /></div>
      <div className="chips"><button aria-pressed={!cat} onClick={() => setCat('')}>{L('Tout', 'All')}</button>{used.map((c) => <button key={c} aria-pressed={cat === c} onClick={() => setCat(c)}>{catName(c)}</button>)}</div>
      {list.length ? <div className="tiles">{list.slice(0, 120).map((p) => <button key={p.id} className={`tile c-${p.category}`} disabled={!p.qty} onClick={() => add(p)}><b>{p.name}</b><small>{p.fits || p.brand}</small><span><strong>{money(p.price)}</strong><small>{p.qty ? `${p.qty} ${L('en stock', 'left')}` : L('Rupture', 'Sold out')}</small></span></button>)}</div>
        : <Empty>{products.length ? L('Aucun produit ne correspond.', 'No product matches.') : <button className="btn primary" onClick={() => go('inventory')}>{L('Ajouter des produits', 'Add products')}</button>}</Empty>}
    </section>
    <aside className="cart" id="cart"><h2>{L('Panier', 'Cart')} {cart.lines.length > 0 && <button className="link" onClick={() => setCart(() => ({ lines: [], discount: 0 }))}>{L('Vider', 'Clear')}</button>}</h2>
      {cart.lines.length ? <ul>{cart.lines.map((l, n) => { const max = products.find((p) => p.id === l.productId)?.qty ?? 0; return <li key={l.unitId ?? l.productId}>
        <div><b>{l.name}</b>{l.imei && <small className="mono">{l.imei}</small>}</div><button className="btn icon ghost" aria-label={`${L('Retirer', 'Remove')} ${l.name}`} onClick={() => setCart((c) => ({ ...c, lines: c.lines.filter((_, i) => i !== n) }))}><Trash2 size={17} /></button>
        <div className="qty">{!l.unitId && <><button aria-label={L('Moins', 'Less')} disabled={l.qty <= 1} onClick={() => setLine(n, { qty: l.qty - 1 })}><Minus size={15} /></button><span>{l.qty}</span><button aria-label={L('Plus', 'More')} disabled={l.qty >= max} onClick={() => setLine(n, { qty: l.qty + 1 })}><Plus size={15} /></button></>}<span className="x">×</span><Num aria-label={`${L('Prix', 'Price')} ${l.name}`} value={l.price} onChange={(price) => setLine(n, { price })} /></div><b className="num">{money(l.qty * l.price)}</b></li>; })}</ul>
        : <Empty>{L('Scannez un article ou touchez-le dans la liste.', 'Scan an item or tap it in the list.')}</Empty>}
      <div className="sum"><label htmlFor="disc">{L('Remise', 'Discount')}</label><Num id="disc" value={cart.discount} onChange={(discount) => setCart((c) => ({ ...c, discount }))} /></div>
      <div className="sum total"><span>Total</span><b>{money(total)}</b></div>
      <button className="btn primary big" disabled={!cart.lines.length} onClick={() => setPaying(true)}>{L('Encaisser', 'Take payment')}</button>
    </aside>
    {cart.lines.length > 0 && !seen && <button className="btn primary big jump" onClick={() => document.getElementById('cart')!.scrollIntoView()}><span>{L('Voir le panier', 'View cart')} ({cart.lines.reduce((a, l) => a + l.qty, 0)})</span><b>{money(total)}</b></button>}
    {pick && <UnitPick p={pick} taken={cart.lines.map((l) => l.unitId)} onClose={() => setPick(undefined)} onPick={(u) => { add(pick, u); setPick(undefined); }} />}
    {paying && <Pay total={total} cart={cart} setCustomer={(customer) => setCart((c) => ({ ...c, customer }))} onClose={() => setPaying(false)} onDone={(id) => { setPaying(false); setCart(() => ({ lines: [], discount: 0 })); setDone(id); }} />}
    {done && <Receipt id={done} fresh onClose={() => setDone(undefined)} />}
  </div>;
}
function UnitPick({ p, taken, onClose, onPick }: { p: Product; taken: (string | undefined)[]; onClose: () => void; onPick: (u: Unit) => void }) {
  const units = useLiveQuery(async () => (await db.units.where('productId').equals(p.id).toArray()).filter((u) => u.status === 'in' && !taken.includes(u.id)));
  return <Modal title={`${L('Quel', 'Which')} ${p.name} ?`} onClose={onClose} onScan={(c) => { const u = units?.find((x) => x.imei === c); if (u) onPick(u); }}>
    {units?.length ? <ul className="list">{units.map((u) => <li key={u.id}><button onClick={() => onPick(u)}><span><b className="mono">{u.imei}</b><small>{u.condition === 'used' ? L('Occasion', 'Used') : L('Neuf', 'New')}{u.note && ` · ${u.note}`}</small></span><b>{money(u.price || p.price)}</b></button></li>)}</ul> : units && <Empty>{L('Tous sont déjà dans le panier.', 'All of them are already in the cart.')}</Empty>}</Modal>;
}
function Pay({ total, cart, setCustomer, onClose, onDone }: { total: number; cart: typeof saved; setCustomer: (id?: string) => void; onClose: () => void; onDone: (id: string) => void }) {
  const [given, setGiven] = useState(total), [m, setM] = useState<Method>('cash'), { run, error } = useAction();
  const paid = Math.min(given, total), change = r(given - total);
  return <Modal title={`${L('Encaisser', 'Take payment')} ${money(total)}`} onClose={onClose}><div className="grid">
    <div className="span"><MethodPick value={m} onChange={setM} /></div>
    <Field label={L('Montant reçu', 'Amount received')} span hint={change > 0 ? <b className="pos">{L('Monnaie à rendre', 'Change to give')} {money(change)}</b> : change < 0 ? <b className="warn">{L('Reste dû', 'Still owed')} {money(-change)} — {L('un client est nécessaire', 'a customer is needed')}</b> : null}><Num autoFocus value={given} onChange={setGiven} /></Field>
    <div className="field span"><label htmlFor="pay-c">{L('Client (facultatif si tout est payé)', 'Customer (optional when fully paid)')}</label><CustomerPick id="pay-c" value={cart.customer} onChange={setCustomer} /></div>
    {error}<footer className="span"><button className="btn primary big" onClick={run(async () => onDone(await checkout({ lines: cart.lines, discount: cart.discount, paid, method: m, customerId: cart.customer })))}>{L('Valider la vente', 'Complete sale')}</button></footer></div></Modal>;
}
