import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { db, type Method } from '../db';
import { L, dateTime, money } from '../i18n';
import { returnSale, saleDue } from '../logic';
import { Empty, MethodPick, Modal, match, print, toast, useAction } from '../ui';
import { PayBox } from './Customers';

export default function Sales({ param, clear }: { param?: string; clear: () => void }) {
  const [q, setQ] = useState(''), [open, setOpen] = useState<string>(), [cap, setCap] = useState(100);
  useEffect(() => { if (param) { setOpen(param); clear(); } }, [param]);
  const d = useLiveQuery(async () => { const names = new Map((await db.customers.toArray()).map((c) => [c.id, c.name])); return (await db.sales.orderBy('date').reverse().toArray()).map((s) => ({ ...s, who: names.get(s.customerId ?? '') ?? '' })); });
  if (!d) return null;
  const list = d.filter((s) => match(q, s.number, s.who, ...s.items.flatMap((i) => [i.name, i.imei])));
  return <><div className="head"><h1>{L('Historique des ventes', 'Sales history')}</h1></div>
    <div className="bar"><input id="sal-q" type="search" className="grow" placeholder={L('Numéro, article, IMEI, client', 'Number, item, IMEI, customer')} aria-label={L('Rechercher', 'Search')} value={q} onChange={(e) => setQ(e.target.value)} /></div>
    {list.length ? <div className="scroll"><table><thead><tr><th>N°</th><th>{L('Articles', 'Items')}</th><th className="hide">{L('Date', 'Date')}</th><th className="num hide">{L('Bénéfice', 'Profit')}</th><th className="num">Total</th></tr></thead><tbody>{list.slice(0, cap).map((s) => <tr key={s.id} className="click" onClick={() => setOpen(s.type === 'return' ? s.refSaleId : s.id)}>
      <td><button className="link">{s.number}</button></td><td>{s.type === 'return' && <span className="tag cancelled">{L('Retour', 'Return')}</span>} {s.items.map((i) => `${Math.abs(i.qty)} × ${i.name}`).join(', ')}<small>{[s.who, saleDue(s) > 0 && `${L('reste dû', 'still owed')} ${money(saleDue(s))}`].filter(Boolean).join(' · ')}</small></td><td className="hide">{dateTime(s.date)}</td><td className="num hide">{money(s.total - s.cost)}</td><td className="num"><b className={s.total < 0 ? 'neg' : ''}>{money(s.total)}</b></td></tr>)}</tbody></table>
      {list.length > cap && <button className="btn" onClick={() => setCap(cap + 100)}>{L('Afficher plus', 'Show more')}</button>}</div> : <Empty>{L('Aucune vente à afficher.', 'No sales to show.')}</Empty>}
    {open && <Receipt id={open} onClose={() => setOpen(undefined)} />}</>;
}
export function Receipt({ id, onClose, fresh }: { id: string; onClose: () => void; fresh?: boolean }) {
  const d = useLiveQuery(async () => { const s = (await db.sales.get(id))!; return { s, shop: (await db.settings.get('main'))!, c: s.customerId ? await db.customers.get(s.customerId) : undefined }; }, [id]);
  const [back, setBack] = useState(false), [pay, setPay] = useState(false);
  if (!d) return null;
  const { s, shop, c } = d, due = saleDue(s);
  const paper = <div className="receipt"><strong>{shop.shop}</strong><span>{shop.address}</span><span>{shop.phone}</span><hr /><span>{L('Vente n°', 'Sale no.')} {s.number} · {dateTime(s.date)}</span>{c && <span>{c.name} {c.phone}</span>}<hr />
    {s.items.map((i, n) => <div key={n}><span>{i.qty} × {i.name}{i.imei && <small>IMEI {i.imei}</small>}</span><span>{money(i.qty * i.price)}</span></div>)}<hr />
    {s.discount > 0 && <div><span>{L('Remise', 'Discount')}</span><span>−{money(s.discount)}</span></div>}{s.returned > 0 && <div><span>{L('Retourné', 'Returned')}</span><span>−{money(s.returned)}</span></div>}
    <div><strong>Total</strong><strong>{money(s.total - s.returned)}</strong></div>{due > 0 && <><div><span>{L('Payé', 'Paid')}</span><span>{money(s.paid)}</span></div><div><span>{L('Reste dû', 'Balance due')}</span><span>{money(due)}</span></div></>}<hr /><span>{L('Merci de votre visite', 'Thank you')}</span></div>;
  return <Modal title={fresh ? L('Vente enregistrée', 'Sale recorded') : `${L('Vente n°', 'Sale no.')} ${s.number}`} onClose={onClose}>{paper}
    <div className="row"><button className="btn primary" onClick={() => print(paper, 'margin:4mm')}><Printer size={17} />{L('Imprimer le reçu', 'Print receipt')}</button>
      {due > 0 && <button className="btn" onClick={() => setPay(true)}>{L('Encaisser', 'Collect')} {money(due)}</button>}
      {!fresh && s.items.some((i) => i.returnedQty < i.qty) && <button className="btn" onClick={() => setBack(true)}>{L('Retour client', 'Customer return')}</button>}
      {fresh && <button className="btn" onClick={onClose}>{L('Vente suivante', 'Next sale')}</button>}</div>
    {pay && <PayBox kind="sale" id={s.id} due={due} onClose={() => setPay(false)} />}{back && <Return id={s.id} onClose={() => setBack(false)} />}</Modal>;
}
function Return({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useLiveQuery(() => db.sales.get(id)), [q, setQ] = useState<number[]>([]), [m, setM] = useState<Method>('cash'), [re, setRe] = useState(true), { run, error } = useAction();
  if (!s) return null;
  return <Modal title={L('Retour client', 'Customer return')} onClose={onClose}><div className="grid">
    {s.items.map((i, n) => i.returnedQty < i.qty && <label key={n} className="field span"><span>{i.name}</span><select value={q[n] ?? 0} onChange={(e) => { const c = [...q]; c[n] = +e.target.value; setQ(c); }}>{Array.from({ length: i.qty - i.returnedQty + 1 }, (_, k) => <option key={k} value={k}>{k ? `${L('Retourner', 'Return')} ${k}` : L('Garder', 'Keep')}</option>)}</select></label>)}
    <label className="check span"><input type="checkbox" checked={re} onChange={(e) => setRe(e.target.checked)} />{L("Remettre en stock (décochez si l'article est abîmé)", 'Put back in stock (untick if damaged)')}</label>
    <div className="field span"><span>{L('Rembourser par', 'Refund by')}</span><MethodPick value={m} onChange={setM} /></div>{error}
    <footer className="span"><button className="btn primary" onClick={run(async () => { const n = await returnSale(id, q, m, re); toast(n ? `${L('À rembourser', 'Refund')} ${money(n)}` : L('Retour enregistré, dette réduite', 'Return recorded, debt reduced')); onClose(); })}>{L('Enregistrer le retour', 'Record return')}</button></footer></div></Modal>;
}
