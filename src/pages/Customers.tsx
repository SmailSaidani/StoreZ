import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { db, type Customer, type Method } from '../db';
import { L, day, money, statusName } from '../i18n';
import { addPayment, debts, repairDue, saleDue, saveCustomer } from '../logic';
import { Empty, Field, MethodPick, Modal, Num, match, toast, useAction } from '../ui';
import type { Go } from '../App';

export function CustomerForm({ c, name, onClose, onSaved }: { c?: Customer; name?: string; onClose: () => void; onSaved: (id: string) => void }) {
  const [f, setF] = useState(c ?? { name: name ?? '', phone: '', note: '' }), { run, error } = useAction();
  return <Modal title={c ? L('Modifier le client', 'Edit customer') : L('Nouveau client', 'New customer')} onClose={onClose}>
    <form className="grid" onSubmit={run(async () => onSaved(await saveCustomer({ name: f.name, phone: f.phone, note: f.note }, c?.id)))}>
      <Field label={L('Nom', 'Name')} span><input autoFocus required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label={L('Téléphone', 'Phone')} span><input type="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label={L('Note', 'Note')} span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      {error}<footer className="span"><button className="btn primary">{L('Enregistrer', 'Save')}</button></footer></form></Modal>;
}
/** Search box that finds a customer by name or phone, or creates one on the spot. */
export function CustomerPick({ value, onChange, id }: { value?: string; onChange: (id?: string) => void; id: string }) {
  const all = useLiveQuery(() => db.customers.toArray()) ?? [];
  const [q, setQ] = useState(''), [make, setMake] = useState(false), cur = all.find((c) => c.id === value);
  if (cur) return <div className="picked"><span><b>{cur.name}</b> {cur.phone}</span><button type="button" className="link" onClick={() => onChange(undefined)}>{L('Changer', 'Change')}</button></div>;
  const hits = q ? all.filter((c) => match(q, c.name, c.phone)).slice(0, 5) : [];
  return <div className="pick"><div className="row"><input id={id} className="grow" autoComplete="off" placeholder={L('Nom ou téléphone', 'Name or phone')} value={q} onChange={(e) => setQ(e.target.value)} /><button type="button" className="btn" onClick={() => setMake(true)}><Plus size={17} />{L('Nouveau', 'New')}</button></div>
    {hits.length > 0 && <ul className="list">{hits.map((c) => <li key={c.id}><button type="button" onClick={() => { onChange(c.id); setQ(''); }}><span><b>{c.name}</b><small>{c.phone}</small></span></button></li>)}</ul>}
    {make && <CustomerForm name={q} onClose={() => setMake(false)} onSaved={(i) => { setMake(false); setQ(''); onChange(i); }} />}</div>;
}
export default function Customers({ param, clear, go }: { param?: string; clear: () => void; go: Go }) {
  const [q, setQ] = useState(''), [open, setOpen] = useState<string>(), [make, setMake] = useState(false), [owing, setOwing] = useState(false);
  useEffect(() => { if (param) { setOpen(param); clear(); } }, [param]);
  const d = useLiveQuery(async () => { const due = new Map<string, number>(); for (const x of await debts()) if (x.customerId) due.set(x.customerId, (due.get(x.customerId) ?? 0) + x.due); return { all: (await db.customers.toArray()).sort((a, b) => a.name.localeCompare(b.name)), due }; });
  if (!d) return null;
  const list = d.all.filter((c) => match(q, c.name, c.phone) && (!owing || d.due.has(c.id)));
  return <><div className="head"><h1>{L('Clients', 'Customers')}</h1><button className="btn primary" onClick={() => setMake(true)}><Plus size={18} />{L('Ajouter un client', 'Add a customer')}</button></div>
    <div className="bar"><input id="cus-q" type="search" className="grow" placeholder={L('Nom ou téléphone', 'Name or phone')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={L('Rechercher', 'Search')} /><label className="check"><input type="checkbox" checked={owing} onChange={(e) => setOwing(e.target.checked)} />{L('Avec un solde dû', 'With a balance due')}</label></div>
    {list.length ? <ul className="list">{list.slice(0, 200).map((c) => <li key={c.id}><button onClick={() => setOpen(c.id)}><span><b>{c.name}</b><small>{c.phone}</small></span>{d.due.has(c.id) && <b className="neg">{L('doit', 'owes')} {money(d.due.get(c.id)!)}</b>}</button></li>)}</ul> : <Empty>{L('Aucun client à afficher.', 'No customers to show.')}</Empty>}
    {make && <CustomerForm onClose={() => setMake(false)} onSaved={(i) => { setMake(false); setOpen(i); }} />}
    {open && <Card id={open} onClose={() => setOpen(undefined)} go={go} />}</>;
}
function Card({ id, onClose, go }: { id: string; onClose: () => void; go: Go }) {
  const d = useLiveQuery(async () => ({ c: await db.customers.get(id), sales: (await db.sales.where('customerId').equals(id).toArray()).filter((s) => s.type === 'sale').reverse(), repairs: (await db.repairs.where('customerId').equals(id).toArray()) }), [id]);
  const [edit, setEdit] = useState(false), [pay, setPay] = useState<{ kind: 'sale' | 'repair'; id: string; due: number }>();
  if (!d?.c) return null;
  const row = (kind: 'sale' | 'repair', x: { id: string; number: number }, name: string, sub: string, total: number, due: number) => <li key={x.id}><div><button className="link" onClick={() => go(kind === 'sale' ? 'sales' : 'repairs', x.id)}><span><b>{name}</b><small>{sub}</small></span></button><span className="row"><b>{money(total)}</b>{due > 0 && <button className="btn" onClick={() => setPay({ kind, id: x.id, due })}>{L('Encaisser', 'Collect')} {money(due)}</button>}</span></div></li>;
  return <Modal title={d.c.name} onClose={onClose} wide><div className="row"><span className="grow">{d.c.phone || L('Pas de téléphone', 'No phone number')}{d.c.note && <small className="muted"> · {d.c.note}</small>}</span><button className="btn" onClick={() => setEdit(true)}>{L('Modifier', 'Edit')}</button></div>
    <h3>{L('Réparations', 'Repairs')}</h3>{d.repairs.length ? <ul className="list">{d.repairs.map((x) => row('repair', x, x.device, `${day(x.createdAt)} · ${statusName(x.status)}`, x.price, x.status === 'closed' ? repairDue(x) : 0))}</ul> : <Empty>{L('Aucune réparation.', 'No repairs.')}</Empty>}
    <h3>{L('Achats', 'Purchases')}</h3>{d.sales.length ? <ul className="list">{d.sales.map((s) => row('sale', s, s.items.map((i) => i.name).join(', '), day(s.date), s.total - s.returned, saleDue(s)))}</ul> : <Empty>{L('Aucun achat.', 'No purchases.')}</Empty>}
    {edit && <CustomerForm c={d.c} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />}{pay && <PayBox {...pay} onClose={() => setPay(undefined)} />}</Modal>;
}
export function PayBox({ kind, id, due, title, onClose }: { kind: 'sale' | 'repair'; id: string; due: number; title?: string; onClose: () => void }) {
  const [v, setV] = useState(due), [m, setM] = useState<Method>('cash'), { run, error } = useAction();
  return <Modal title={title ?? L('Encaisser un paiement', 'Collect a payment')} onClose={onClose}><form className="grid" onSubmit={run(async () => { await addPayment(kind, id, v, m); toast(L('Paiement enregistré', 'Payment recorded')); onClose(); })}>
    <Field label={L('Montant', 'Amount')} hint={`${L('Reste dû', 'Balance due')} ${money(due)}`} span><Num autoFocus value={v} onChange={setV} /></Field><div className="span"><MethodPick value={m} onChange={setM} /></div>{error}<footer className="span"><button className="btn primary">{L('Encaisser', 'Collect')} {money(v)}</button></footer></form></Modal>;
}
