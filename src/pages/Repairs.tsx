import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Plus, Printer, Trash2 } from 'lucide-react';
import { db, type Method, type Repair, type RepairStatus } from '../db';
import { L, day, money, r, statusName } from '../i18n';
import { addDays, addPart, cancelRepair, closeRepair, createRepair, lookup, now, removePart, reopenRepair, repairCost, repairDue, startOfDay, ticketCode, updateRepair, type RepairInput } from '../logic';
import { Barcode, Confirm, Empty, Field, MethodPick, Modal, Num, match, print, toast, useAction } from '../ui';
import { ScanButton } from '../scan';
import { CustomerPick, PayBox } from './Customers';
import Inventory from './Inventory';

const openSteps: RepairStatus[] = ['received', 'diagnosis', 'waiting', 'progress', 'ready'];
export default function Repairs({ param, clear }: { param?: string; clear: () => void }) {
  const [tab, setTab] = useState<'open' | 'done' | 'parts'>('open'), [q, setQ] = useState(''), [open, setOpen] = useState<string>(), [make, setMake] = useState(false);
  useEffect(() => { if (param) { param === 'new' ? setMake(true) : setOpen(param); clear(); } }, [param]);
  const d = useLiveQuery(async () => { const c = new Map((await db.customers.toArray()).map((x) => [x.id, x])); return (await db.repairs.toArray()).map((x) => ({ ...x, c: c.get(x.customerId) })); });
  if (!d) return null;
  const hits = d.filter((x) => match(q, x.number, x.device, x.issue, x.imei, x.c?.name, x.c?.phone)), done = hits.filter((x) => !openSteps.includes(x.status)).sort((a, b) => b.closedAt! - a.closedAt!);
  const late = (x: Repair) => x.dueAt && x.dueAt < startOfDay(now()) && x.status !== 'ready';
  return <><div className="head"><h1>{L('Réparations', 'Repairs')}</h1><button className="btn primary" onClick={() => setMake(true)}><Plus size={18} />{L('Ouvrir un ticket', 'Open a ticket')}</button></div>
    <div className="bar"><div className="seg">{([['open', L('En cours', 'Open')], ['done', L('Terminées', 'Finished')], ['parts', L('Stock pièces', 'Parts stock')]] as const).map(([k, n]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{n}</button>)}</div>
      {tab !== 'parts' && <><input id="rep-q" type="search" className="grow" placeholder={L('Client, appareil, n° de ticket', 'Customer, device, ticket no.')} aria-label={L('Rechercher', 'Search')} value={q} onChange={(e) => setQ(e.target.value)} /><ScanButton /></>}</div>
    {tab === 'parts' && <Inventory fixed="repair" />}
    {tab === 'open' && (d.some((x) => openSteps.includes(x.status)) ? <div className="board">{openSteps.map((s) => { const l = hits.filter((x) => x.status === s); return <section key={s} className={l.length ? '' : 'none'}><h2>{statusName(s)} <em>{l.length}</em></h2>{l.map((x) => <button key={x.id} className="ticket" onClick={() => setOpen(x.id)}><span className="stub">{x.number}</span><span><b>{x.device}</b><span>{x.issue}</span><small>{x.c?.name}</small><small className="foot"><b>{x.price ? money(x.price) : L('À chiffrer', 'To quote')}</b>{x.dueAt && <span className={late(x) ? 'neg' : ''}>{late(x) ? L('en retard', 'late') : `${L('pour le', 'due')} ${day(x.dueAt)}`}</span>}</small></span></button>)}</section>; })}</div>
      : <Empty>{L('Aucun appareil en réparation. Ouvrez un ticket quand un client arrive.', 'No devices in repair. Open a ticket when a customer comes in.')}</Empty>)}
    {tab === 'done' && (done.length ? <div className="scroll"><table><thead><tr><th>{L('Ticket', 'Ticket')}</th><th className="hide">{L('Clôturé le', 'Closed on')}</th><th className="num hide">{L('Coût', 'Cost')}</th><th className="num">{L('Prix', 'Price')}</th><th className="num">{L('Bénéfice', 'Profit')}</th></tr></thead><tbody>{done.slice(0, 200).map((x) => <tr key={x.id} className="click" onClick={() => setOpen(x.id)}><td><button className="link">{x.number} · {x.device}</button><small>{x.c?.name}</small></td><td className="hide">{day(x.closedAt!)}</td>{x.status === 'cancelled' ? <td className="num" colSpan={3}><span className="tag cancelled">{statusName('cancelled')}</span></td> : <><td className="num hide">{money(repairCost(x))}</td><td className="num">{money(x.price)}</td><td className="num"><b className={x.price < repairCost(x) ? 'neg' : 'pos'}>{money(x.price - repairCost(x))}</b></td></>}</tr>)}</tbody></table></div> : <Empty>{L('Aucune réparation terminée.', 'No finished repairs.')}</Empty>)}
    {make && <NewTicket onClose={() => setMake(false)} onDone={(id) => { setMake(false); setOpen(id); }} />}
    {open && <Ticket key={open} id={open} onClose={() => setOpen(undefined)} />}</>;
}
const isoDay = (t?: number) => { if (!t) return ''; const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fromIso = (s: string) => (s ? new Date(`${s}T12:00:00`).getTime() : undefined);

function NewTicket({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const [f, setF] = useState<RepairInput>({ customerId: '', device: '', imei: '', issue: '', condition: '', notes: '', price: 0, extraCost: 0, warrantyDays: 90 }), [dep, setDep] = useState(0), [m, setM] = useState<Method>('cash'), { run, error } = useAction();
  const set = (c: Partial<RepairInput>) => setF((o) => ({ ...o, ...c }));
  return <Modal title={L('Nouveau ticket', 'New ticket')} onClose={onClose} wide><form className="grid" onSubmit={run(async () => onDone(await createRepair(f, dep, m)))}>
    <div className="field span"><label htmlFor="t-c">{L('Client', 'Customer')}</label><CustomerPick id="t-c" value={f.customerId} onChange={(c) => set({ customerId: c ?? '' })} /></div>
    <Field label={L('Appareil', 'Device')}><input required value={f.device} onChange={(e) => set({ device: e.target.value })} placeholder="iPhone 13" /></Field>
    <Field label={L('IMEI (facultatif)', 'IMEI (optional)')}><input data-scan value={f.imei} onChange={(e) => set({ imei: e.target.value })} /></Field>
    <Field label={L('Panne', 'Problem')} span><input required value={f.issue} onChange={(e) => set({ issue: e.target.value })} placeholder={L('Écran cassé, ne charge plus', 'Broken screen, will not charge')} /></Field>
    <Field label={L("État à l'arrivée", 'Condition on arrival')} span><input value={f.condition} onChange={(e) => set({ condition: e.target.value })} placeholder={L('Rayures au dos, sans carte SIM', 'Scratched back, no SIM card')} /></Field>
    <Field label={L('Prix annoncé au client', 'Price quoted to the customer')}><Num value={f.price} onChange={(price) => set({ price })} /></Field><Field label={L('Prévu pour le', 'Due on')}><input type="date" value={isoDay(f.dueAt)} onChange={(e) => set({ dueAt: fromIso(e.target.value) })} /></Field>
    <Field label={L('Acompte reçu', 'Deposit received')}><Num value={dep} onChange={setDep} /></Field>{dep > 0 && <div className="field"><span>{L('Payé par', 'Paid by')}</span><MethodPick value={m} onChange={setM} /></div>}
    {error}<footer className="span"><button className="btn primary">{L('Ouvrir le ticket', 'Open ticket')}</button></footer></form></Modal>;
}
function Ticket({ id, onClose }: { id: string; onClose: () => void }) {
  const d = useLiveQuery(async () => { const x = (await db.repairs.get(id))!; return { x, c: await db.customers.get(x.customerId), shop: (await db.settings.get('main'))!, parts: (await db.products.toArray()).filter((p) => !p.archived && !p.serial && p.qty > 0) }; }, [id]);
  const [q, setQ] = useState(''), [close, setClose] = useState(false), [pay, setPay] = useState(false), { run, error } = useAction();
  if (!d) return null;
  const { x, c, shop } = d, live = openSteps.includes(x.status), cost = repairCost(x), due = repairDue(x), profit = r(x.price - cost);
  const save = (ch: Parameters<typeof updateRepair>[1]) => updateRepair(id, ch).catch((e: Error) => toast(e.message)); // every keystroke counts, so no busy guard here
  const hits = q ? d.parts.filter((p) => match(q, p.name, p.brand, p.fits, p.barcode)).sort((a) => (a.stock === 'repair' ? -1 : 1)).slice(0, 6) : [];
  const paper = <div className="receipt"><strong>{shop.shop}</strong><span>{shop.address}</span><span>{shop.phone}</span><hr /><strong>{L('Ticket de réparation n°', 'Repair ticket no.')} {x.number}</strong><span>{day(x.createdAt)}</span><hr />
    <span>{c?.name} {c?.phone}</span><span>{x.device}{x.imei && ` · IMEI ${x.imei}`}</span><span>{L('Panne', 'Problem')} : {x.issue}</span>{x.condition && <span>{L("État à l'arrivée", 'Condition on arrival')} : {x.condition}</span>}<hr />
    <div><span>{L('Prix', 'Price')}</span><span>{money(x.price)}</span></div><div><span>{L('Déjà payé', 'Already paid')}</span><span>{money(x.paid)}</span></div><div><strong>{L('Reste à payer', 'Balance due')}</strong><strong>{money(Math.max(0, due))}</strong></div>
    {x.dueAt && live && <span>{L('Prévu pour le', 'Due on')} {day(x.dueAt)}</span>}{x.status === 'closed' && x.warrantyDays > 0 && <span>{L("Garantie jusqu'au", 'Warranty until')} {day(addDays(x.closedAt!, x.warrantyDays))}</span>}<Barcode code={ticketCode(x.number)} /></div>;
  return <Modal title={`${L('Ticket', 'Ticket')} ${x.number} · ${x.device}`} onClose={onClose} wide onScan={live ? async (code) => { const f = await lookup(code); if (f && 'product' in f) run(() => addPart(id, f.product.id))(); else toast(`${L('Pièce inconnue', 'Unknown part')} : ${code}`); } : undefined}>
    {live ? <div className="steps">{openSteps.map((s) => <button key={s} aria-pressed={x.status === s} onClick={() => save({ status: s })}>{statusName(s)}</button>)}</div> : <p><span className={`tag ${x.status}`}>{statusName(x.status)}</span> {day(x.closedAt!)}</p>}
    <p><b>{c?.name}</b> {c?.phone}<br />{x.issue}{x.condition && <span className="muted"> · {x.condition}</span>}{x.imei && <span className="muted mono"> · {x.imei}</span>}</p>
    <dl className="facts"><div><dt>{L('Prix client', 'Customer price')}</dt><dd>{money(x.price)}</dd></div><div><dt>{L('Coût total', 'Total cost')}</dt><dd>{money(cost)}</dd></div><div><dt>{L('Bénéfice', 'Profit')}</dt><dd className={profit < 0 ? 'neg' : 'pos'}>{money(profit)}</dd></div><div><dt>{L('Reste à payer', 'Balance due')}</dt><dd>{money(Math.max(0, due))}</dd></div></dl>
    <h3>{L('Pièces utilisées', 'Parts used')}</h3>
    {x.parts.length ? <ul className="list">{x.parts.map((p, n) => <li key={n}><div><span>{p.qty} × {p.name}</span><span className="row"><b>{money(p.qty * p.cost)}</b>{live && <button className="btn icon ghost" aria-label={`${L('Retirer', 'Remove')} ${p.name}`} onClick={run(() => removePart(id, n))}><Trash2 size={17} /></button>}</span></div></li>)}</ul> : <Empty>{L('Aucune pièce.', 'No parts.')}</Empty>}
    {live && <div className="pick"><div className="row"><input id="part-q" className="grow" type="search" placeholder={L('Ajouter une pièce : nom ou scan', 'Add a part: name or scan')} aria-label={L('Ajouter une pièce', 'Add a part')} value={q} onChange={(e) => setQ(e.target.value)} /><ScanButton /></div>
      {q && (hits.length ? <ul className="list">{hits.map((p) => <li key={p.id}><button onClick={run(async () => { await addPart(id, p.id); setQ(''); })}><span><b>{p.name}</b><small>{p.stock === 'repair' ? L('Stock réparation', 'Repair stock') : L('Stock boutique', 'Shop stock')} · {p.qty} {L('en stock', 'left')}</small></span><b>{money(p.cost)}</b></button></li>)}</ul> : <Empty>{L('Aucune pièce en stock ne correspond.', 'No part in stock matches.')}</Empty>)}</div>}
    {live && <div className="grid">
      <Field label={L('Prix client', 'Customer price')}><Num value={x.price} onChange={(price) => save({ price })} /></Field><Field label={L('Autres coûts (sous-traitance, port)', 'Other costs (outsourcing, shipping)')}><Num value={x.extraCost} onChange={(extraCost) => save({ extraCost })} /></Field>
      <Field label={L('Prévu pour le', 'Due on')}><input type="date" value={isoDay(x.dueAt)} onChange={(e) => save({ dueAt: fromIso(e.target.value) })} /></Field><Field label={L('Garantie (jours)', 'Warranty (days)')}><Num int value={x.warrantyDays} onChange={(warrantyDays) => save({ warrantyDays })} /></Field>
      <Field label={L('Notes internes', 'Internal notes')} span><textarea rows={2} defaultValue={x.notes} onBlur={(e) => e.target.value !== x.notes && save({ notes: e.target.value })} /></Field></div>}
    {error}<div className="row actions">
      {live && <button className="btn primary" onClick={() => setClose(true)}>{L('Clôturer et encaisser', 'Close and take payment')}</button>}
      {due > 0 && x.status !== 'cancelled' && <button className="btn" onClick={() => setPay(true)}>{live ? L('Ajouter un acompte', 'Add a deposit') : `${L('Encaisser', 'Collect')} ${money(due)}`}</button>}
      <button className="btn" onClick={() => print(paper, 'margin:4mm')}><Printer size={17} />{L('Imprimer', 'Print')}</button>
      {x.status === 'closed' && <Confirm ask={L('Confirmer la réouverture', 'Confirm reopening')} onYes={run(() => reopenRepair(id))}>{L('Rouvrir', 'Reopen')}</Confirm>}
      {live && <Confirm ask={x.paid ? `${L('Confirmer et rendre', 'Confirm and refund')} ${money(x.paid)}` : L("Confirmer l'annulation", 'Confirm cancellation')} onYes={run(() => cancelRepair(id, 'cash'))}>{L('Annuler le ticket', 'Cancel ticket')}</Confirm>}</div>
    {close && <Close x={x} onClose={() => setClose(false)} />}{pay && <PayBox kind="repair" id={id} due={due} title={live ? L('Ajouter un acompte', 'Add a deposit') : undefined} onClose={() => setPay(false)} />}</Modal>;
}
function Close({ x, onClose }: { x: Repair; onClose: () => void }) {
  const due = repairDue(x), [v, setV] = useState(Math.max(0, due)), [m, setM] = useState<Method>('cash'), { run, error } = useAction();
  return <Modal title={L('Clôturer la réparation', 'Close repair')} onClose={onClose}><div className="grid">
    <dl className="facts span"><div><dt>{L('Vendu', 'Sold for')}</dt><dd>{money(x.price)}</dd></div><div><dt>{L('Coût', 'Cost')}</dt><dd>{money(repairCost(x))}</dd></div><div><dt>{L('Bénéfice', 'Profit')}</dt><dd>{money(x.price - repairCost(x))}</dd></div></dl>
    {due > 0 ? <Field label={L('Montant reçu maintenant', 'Amount received now')} span hint={v < due ? `${L('Le client devra', 'The customer will owe')} ${money(due - v)}` : null}><Num autoFocus value={v} onChange={setV} /></Field> : <p className="span">{due < 0 ? `${L('À rendre au client', 'To give back')} : ${money(-due)}` : L('Tout est déjà payé.', 'Already fully paid.')}</p>}
    {due !== 0 && <div className="span"><MethodPick value={m} onChange={setM} /></div>}{error}
    <footer className="span"><button className="btn primary big" onClick={run(async () => { await closeRepair(x.id, v, m); toast(L('Réparation clôturée', 'Repair closed')); onClose(); })}>{L('Clôturer', 'Close repair')}</button></footer></div></Modal>;
}
