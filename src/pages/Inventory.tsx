import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Plus, Printer } from 'lucide-react';
import { db, type Category, type Product, type Stock } from '../db';
import { L, catName, categories, dateTime, money, r } from '../i18n';
import { addUnit, archiveProduct, imeiOk, newBarcode, receive, recount, removeUnit, saveProduct, type ProductInput } from '../logic';
import { Barcode, Confirm, Empty, Field, Modal, Num, match, print, toast, useAction } from '../ui';
import { ScanButton } from '../scan';

const reasons = (k: string) => ({ opening: L('Stock initial', 'Opening stock'), purchase: L('Réception', 'Received'), sale: L('Vente', 'Sale'), return: L('Retour', 'Return'),
  repair: L('Réparation', 'Repair'), 'repair-back': L('Retour de réparation', 'Back from repair'), count: L('Correction', 'Correction') })[k] ?? k;

/** fixed = 'repair' when shown inside the Repairs page; otherwise this is the general inventory with both stocks. */
export default function Inventory({ param, fixed, clear }: { param?: string; fixed?: Stock; clear?: () => void }) {
  const [q, setQ] = useState(''), [stock, setStock] = useState<Stock | 'all'>(fixed ?? 'all'), [cat, setCat] = useState<Category | ''>(''), [low, setLow] = useState(false);
  const [open, setOpen] = useState<string>(), [edit, setEdit] = useState<{ p?: Product; code?: string }>(), [cap, setCap] = useState(150);
  useEffect(() => { if (!param) return; if (param.startsWith('new:')) setEdit({ code: param.slice(4) }); else setOpen(param); clear?.(); }, [param]);
  const d = useLiveQuery(async () => ({ all: (await db.products.toArray()).filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name)), units: await db.units.where('status').equals('in').toArray() }));
  if (!d) return null;
  const scope = d.all.filter((p) => stock === 'all' || p.stock === stock);
  const unitCost = new Map<string, number>(); for (const u of d.units) unitCost.set(u.productId, (unitCost.get(u.productId) ?? 0) + u.cost);
  const value = r(scope.reduce((a, p) => a + (p.serial ? unitCost.get(p.id) ?? 0 : p.qty * p.cost), 0));
  const list = scope.filter((p) => (!cat || p.category === cat) && (!low || (p.minQty > 0 && p.qty <= p.minQty)) && (!q || match(q, p.name, p.brand, p.fits, p.barcode, catName(p.category), ...(p.serial ? d.units.filter((u) => u.productId === p.id).map((u) => u.imei) : []))));
  return <>
    {!fixed && <div className="head"><h1>{L('Inventaire', 'Inventory')}</h1><button className="btn primary" onClick={() => setEdit({})}><Plus size={18} />{L('Ajouter un produit', 'Add a product')}</button></div>}
    <div className="bar">
      {!fixed && <div className="seg">{([['all', L('Tout', 'All')], ['shop', L('Boutique', 'Shop')], ['repair', L('Réparation', 'Repair')]] as const).map(([k, n]) => <button key={k} aria-pressed={stock === k} onClick={() => setStock(k)}>{n}</button>)}</div>}
      <input id="inv-q" type="search" className="grow" placeholder={L('Nom, modèle, code-barres, IMEI', 'Name, model, barcode, IMEI')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('Rechercher', 'Search')} />
      <ScanButton />
      <select value={cat} onChange={(e) => setCat(e.target.value as Category)} aria-label={L('Catégorie', 'Category')}><option value="">{L('Toutes catégories', 'All categories')}</option>{categories.map((c) => <option key={c} value={c}>{catName(c)}</option>)}</select>
      <label className="check"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} />{L('Stock bas', 'Low stock')}</label>
      {fixed && <button className="btn primary" onClick={() => setEdit({})}><Plus size={18} />{L('Ajouter une pièce', 'Add a part')}</button>}
    </div>
    <p className="muted">{list.length} {L('produits', 'products')} · {scope.reduce((a, p) => a + p.qty, 0)} {L('pièces en stock', 'pieces in stock')} · {L("valeur d'achat", 'cost value')} <b>{money(value)}</b></p>
    {list.length ? <div className="scroll"><table>
      <thead><tr><th>{L('Produit', 'Product')}</th><th className="hide">{L('Catégorie', 'Category')}</th>{stock === 'all' && <th className="hide">{L('Stock', 'Stock')}</th>}<th className="num hide">{L('Achat', 'Cost')}</th><th className="num">{L('Vente', 'Price')}</th><th className="num">{L('Qté', 'Qty')}</th></tr></thead>
      <tbody>{list.slice(0, cap).map((p) => <tr key={p.id} className="click" onClick={() => setOpen(p.id)}>
        <td><button className="link">{p.name}</button><small>{[p.brand, p.fits].filter(Boolean).join(' · ')}</small></td><td className="hide">{catName(p.category)}</td>
        {stock === 'all' && <td className="hide"><span className={`tag ${p.stock === 'repair' ? 'progress' : ''}`}>{p.stock === 'repair' ? L('Réparation', 'Repair') : L('Boutique', 'Shop')}</span></td>}
        <td className="num hide">{p.serial ? L('par IMEI', 'by IMEI') : money(p.cost)}</td><td className="num">{p.price ? money(p.price) : '—'}</td><td className="num"><b className={!p.qty ? 'neg' : p.minQty && p.qty <= p.minQty ? 'warn' : ''}>{p.qty}</b></td></tr>)}</tbody></table>
      {list.length > cap && <button className="btn" onClick={() => setCap(cap + 150)}>{L('Afficher plus', 'Show more')}</button>}</div>
      : <Empty>{d.all.length ? L('Aucun produit ne correspond.', 'No product matches.') : L('Ajoutez votre premier produit, ou scannez son code-barres.', 'Add your first product, or scan its barcode.')}</Empty>}
    {open && <Detail id={open} onClose={() => setOpen(undefined)} onEdit={(p) => { setOpen(undefined); setEdit({ p }); }} />}
    {edit && <Editor {...edit} stock={fixed ?? (stock === 'repair' ? 'repair' : 'shop')} onClose={() => setEdit(undefined)} onSaved={(id, serial) => { setEdit(undefined); if (serial) setOpen(id); }} />}
  </>;
}

function Editor({ p, code, stock, onClose, onSaved }: { p?: Product; code?: string; stock: Stock; onClose: () => void; onSaved: (id: string, serial: boolean) => void }) {
  const [f, setF] = useState<ProductInput>(p ?? { name: '', category: stock === 'repair' ? 'part' : 'antichoc', stock, brand: '', fits: '', barcode: code ?? '', cost: 0, price: 0, minQty: 0, serial: false, supplier: '' });
  const [qty, setQty] = useState(0), { run, error } = useAction();
  const set = (c: Partial<ProductInput>) => setF((o) => ({ ...o, ...c }));
  const margin = r(f.price - f.cost);
  return <Modal title={p ? L('Modifier le produit', 'Edit product') : L('Nouveau produit', 'New product')} onClose={onClose} wide>
    <form className="grid" onSubmit={run(async () => {
      const { name, category, stock, brand, fits, barcode, cost, price, minQty, serial, supplier } = f;
      const id = await saveProduct({ name, category, stock, brand, fits, barcode, cost, price, minQty, serial, supplier }, p?.id, qty);
      toast(L('Produit enregistré', 'Product saved')); onSaved(id, serial && !p);
    })}>
      <Field label={L('Nom', 'Name')} span><input autoFocus required value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={L('Ex. Coque anti-choc transparente', 'E.g. Clear shockproof case')} /></Field>
      <Field label={L('Catégorie', 'Category')}><select value={f.category} onChange={(e) => { const c = e.target.value as Category; set({ category: c, ...(p ? {} : { serial: c === 'phone', stock: c === 'part' ? 'repair' : 'shop' }) }); }}>{categories.map((c) => <option key={c} value={c}>{catName(c)}</option>)}</select></Field>
      <Field label={L('Rangé dans', 'Kept in')}><select value={f.stock} onChange={(e) => set({ stock: e.target.value as Stock })}><option value="shop">{L('Stock boutique', 'Shop stock')}</option><option value="repair">{L('Stock réparation', 'Repair stock')}</option></select></Field>
      <Field label={L('Marque', 'Brand')}><input value={f.brand} onChange={(e) => set({ brand: e.target.value })} /></Field>
      <Field label={L('Compatible avec', 'Fits')}><input value={f.fits} onChange={(e) => set({ fits: e.target.value })} placeholder="iPhone 13, 14" /></Field>
      <div className="field span"><label htmlFor="p-code">{L('Code-barres', 'Barcode')}</label><div className="row"><input id="p-code" className="grow" data-scan value={f.barcode} onChange={(e) => set({ barcode: e.target.value })} placeholder={L('Scannez ou générez', 'Scan or generate')} />
        <ScanButton onCode={(barcode) => set({ barcode })} /><button type="button" className="btn" onClick={run(async () => set({ barcode: await newBarcode() }))}>{L('Générer', 'Generate')}</button></div></div>
      {!f.serial && <Field label={L("Prix d'achat", 'Purchase price')}><Num value={f.cost} onChange={(cost) => set({ cost })} /></Field>}
      <Field label={L('Prix de vente', 'Selling price')} hint={!f.serial && f.price > 0 && <>{L('Marge', 'Margin')} <b className={margin < 0 ? 'neg' : ''}>{money(margin)}</b></>}><Num value={f.price} onChange={(price) => set({ price })} /></Field>
      {!p && !f.serial && <Field label={L('Quantité en stock', 'Quantity in stock')}><Num int value={qty} onChange={setQty} /></Field>}
      <Field label={L('Alerte stock bas à', 'Low-stock alert at')}><Num int value={f.minQty} onChange={(minQty) => set({ minQty })} /></Field>
      <Field label={L('Fournisseur', 'Supplier')}><input value={f.supplier} onChange={(e) => set({ supplier: e.target.value })} /></Field>
      <label className="check span"><input type="checkbox" checked={f.serial} onChange={(e) => set({ serial: e.target.checked })} />{L('Suivre chaque pièce par son IMEI', 'Track each piece by its IMEI')}</label>
      {error}<footer className="span"><button className="btn primary">{L('Enregistrer', 'Save')}</button></footer>
    </form></Modal>;
}

function Detail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (p: Product) => void }) {
  const d = useLiveQuery(async () => ({ p: await db.products.get(id), units: (await db.units.where('productId').equals(id).toArray()).filter((u) => u.status === 'in'), moves: (await db.movements.where('productId').equals(id).sortBy('date')).reverse().slice(0, 12) }), [id]);
  const [tab, setTab] = useState<'in' | 'count' | 'label' | ''>('');
  const { run, error } = useAction();
  if (!d?.p) return null;
  const p = d.p;
  return <Modal title={p.name} onClose={onClose} wide>
    <dl className="facts"><div><dt>{L('En stock', 'In stock')}</dt><dd>{p.qty}</dd></div><div><dt>{L('Prix de vente', 'Selling price')}</dt><dd>{money(p.price)}</dd></div>
      {!p.serial && <><div><dt>{L("Coût d'achat moyen", 'Average cost')}</dt><dd>{money(p.cost)}</dd></div><div><dt>{L('Marge', 'Margin')}</dt><dd>{money(p.price - p.cost)}</dd></div></>}</dl>
    <p className="muted">{[catName(p.category), p.stock === 'repair' ? L('Stock réparation', 'Repair stock') : L('Stock boutique', 'Shop stock'), p.brand, p.fits, p.supplier && `${L('Fournisseur', 'Supplier')} : ${p.supplier}`].filter(Boolean).join(' · ')}</p>
    <div className="row">
      <button className="btn" aria-pressed={tab === 'in'} onClick={() => setTab(tab === 'in' ? '' : 'in')}>{p.serial ? L('Ajouter un IMEI', 'Add an IMEI') : L('Recevoir du stock', 'Receive stock')}</button>
      {!p.serial && <button className="btn" aria-pressed={tab === 'count'} onClick={() => setTab(tab === 'count' ? '' : 'count')}>{L('Corriger la quantité', 'Correct quantity')}</button>}
      <button className="btn" aria-pressed={tab === 'label'} onClick={() => setTab(tab === 'label' ? '' : 'label')}><Printer size={17} />{L('Étiquettes', 'Labels')}</button>
      <button className="btn" onClick={() => onEdit(p)}>{L('Modifier', 'Edit')}</button>
      <Confirm ask={L('Confirmer la suppression', 'Confirm delete')} onYes={run(async () => { await archiveProduct(p.id); onClose(); })}>{L('Supprimer', 'Delete')}</Confirm>
    </div>{error}
    {tab === 'in' && (p.serial ? <UnitForm p={p} /> : <ReceiveForm p={p} done={() => setTab('')} />)}
    {tab === 'count' && <CountForm p={p} done={() => setTab('')} />}
    {tab === 'label' && <Labels p={p} />}
    {p.serial && <><h3>{L('Appareils en stock', 'Devices in stock')}</h3>{d.units.length ? <ul className="list">{d.units.map((u) => <li key={u.id}><div><span><b className="mono">{u.imei}</b><small>{u.condition === 'used' ? L('Occasion', 'Used') : L('Neuf', 'New')} · {L('achat', 'cost')} {money(u.cost)} · {L('vente', 'price')} {money(u.price || p.price)}{u.note && ` · ${u.note}`}</small></span>
      <Confirm ask={L('Confirmer', 'Confirm')} onYes={run(() => removeUnit(u.id))}>{L('Retirer', 'Remove')}</Confirm></div></li>)}</ul> : <Empty>{L('Ajoutez chaque téléphone avec son IMEI.', 'Add each phone with its IMEI.')}</Empty>}</>}
    <h3>{L('Derniers mouvements', 'Latest movements')}</h3>
    {d.moves.length ? <ul className="list">{d.moves.map((m) => <li key={m.id}><div><span>{reasons(m.reason)}{m.ref && ` ${m.ref.length < 8 ? 'n° ' : ''}${m.ref}`}<small>{dateTime(m.date)}</small></span><b className={m.delta < 0 ? 'neg' : 'pos'}>{m.delta > 0 ? '+' : ''}{m.delta}</b></div></li>)}</ul> : <Empty>{L('Aucun mouvement.', 'No movements yet.')}</Empty>}
  </Modal>;
}
const Till = ({ on, set }: { on: boolean; set: (b: boolean) => void }) => <label className="check span"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />{L('Payé avec les espèces de la caisse', 'Paid with cash from the till')}</label>;
function ReceiveForm({ p, done }: { p: Product; done: () => void }) {
  const [qty, setQty] = useState(0), [cost, setCost] = useState(p.cost), [till, setTill] = useState(false), { run, error } = useAction();
  return <form className="grid panel" onSubmit={run(async () => { await receive(p.id, qty, cost, till); toast(L('Stock ajouté', 'Stock added')); done(); })}>
    <Field label={L('Quantité reçue', 'Quantity received')}><Num int autoFocus value={qty} onChange={setQty} /></Field><Field label={L("Prix d'achat unitaire", 'Unit purchase price')}><Num value={cost} onChange={setCost} /></Field>
    <Till on={till} set={setTill} />{error}<footer className="span"><button className="btn primary">{L('Ajouter au stock', 'Add to stock')}</button></footer></form>;
}
function CountForm({ p, done }: { p: Product; done: () => void }) {
  const [qty, setQty] = useState(p.qty), { run, error } = useAction();
  return <form className="grid panel" onSubmit={run(async () => { await recount(p.id, qty); toast(L('Quantité corrigée', 'Quantity corrected')); done(); })}>
    <Field label={L('Quantité réelle en rayon', 'Actual quantity on the shelf')}><Num int autoFocus value={qty} onChange={setQty} /></Field>{error}<footer className="span"><button className="btn primary">{L('Corriger', 'Correct')}</button></footer></form>;
}
function UnitForm({ p }: { p: Product }) {
  const blank = { imei: '', condition: 'new' as 'new' | 'used', note: '', cost: 0, price: p.price };
  const [f, setF] = useState(blank), [till, setTill] = useState(false), { run, error } = useAction();
  return <form className="grid panel" onSubmit={run(async () => { await addUnit(p.id, f, till); toast(L('Téléphone ajouté', 'Phone added')); setF({ ...f, imei: '', note: '' }); })}>
    <div className="field span"><label htmlFor="u-imei">IMEI</label><div className="row"><input id="u-imei" className="grow" data-scan autoFocus value={f.imei} onChange={(e) => setF({ ...f, imei: e.target.value })} /><ScanButton onCode={(imei) => setF({ ...f, imei })} /></div>
      {f.imei.length >= 15 && !imeiOk(f.imei.trim()) && <small className="warn">{L("Cet IMEI n'a pas un format valide. Vérifiez-le.", 'This is not a valid IMEI. Please check it.')}</small>}</div>
    <Field label={L('État', 'Condition')}><select value={f.condition} onChange={(e) => setF({ ...f, condition: e.target.value as 'new' })}><option value="new">{L('Neuf', 'New')}</option><option value="used">{L('Occasion', 'Used')}</option></select></Field>
    <Field label={L("Prix d'achat", 'Purchase price')}><Num value={f.cost} onChange={(cost) => setF({ ...f, cost })} /></Field>
    <Field label={L('Prix de vente', 'Selling price')}><Num value={f.price} onChange={(price) => setF({ ...f, price })} /></Field>
    <Field label={L('Note (couleur, batterie, vendeur)', 'Note (colour, battery, seller)')}><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
    <Till on={till} set={setTill} />{error}<footer className="span"><button className="btn primary">{L('Ajouter au stock', 'Add to stock')}</button></footer></form>;
}
function Labels({ p }: { p: Product }) {
  const [n, setN] = useState(Math.min(Math.max(p.qty, 1), 100)), [fmt, setFmt] = useState<'a4' | 'roll'>('a4'), { run, error } = useAction();
  const label = <div className="label"><b>{p.name}</b><Barcode code={p.barcode} height={34} /><strong>{money(p.price)}</strong></div>;
  if (!p.barcode) return <div className="panel"><p>{L("Ce produit n'a pas encore de code-barres.", 'This product has no barcode yet.')}</p><button className="btn primary" onClick={run(async () => { await db.products.update(p.id, { barcode: await newBarcode(), updatedAt: Date.now() }); })}>{L('Générer un code-barres', 'Generate a barcode')}</button>{error}</div>;
  return <div className="panel labels">{label}<div className="grid">
    <Field label={L("Nombre d'étiquettes", 'Number of labels')}><Num int value={n} onChange={(x) => setN(Math.min(x, 500))} /></Field>
    <Field label={L('Format', 'Format')}><select value={fmt} onChange={(e) => setFmt(e.target.value as 'a4')}><option value="a4">{L('Feuille A4', 'A4 sheet')}</option><option value="roll">{L('Rouleau 50 × 30 mm', 'Roll 50 × 30 mm')}</option></select></Field>
    <footer className="span"><button className="btn primary" disabled={!n} onClick={() => print(<div className={`sheet ${fmt}`}>{Array.from({ length: n }, (_, i) => <div key={i} className="cell">{label}</div>)}</div>, fmt === 'a4' ? 'size:A4;margin:8mm' : 'size:50mm 30mm;margin:0')}><Printer size={17} />{L('Imprimer', 'Print')}</button></footer></div></div>;
}
