import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { db, type Expense, type ExpenseCat, type Method } from '../db';
import { L, day, expName, expenseCats, methodName, methods, money } from '../i18n';
import { addDays, addExpense, hitsProfit, now, report, startOfDay } from '../logic';
import { Confirm, DEMO, Empty, Field, MethodPick, Modal, Num, download, toast, useAction } from '../ui';
import { Bars } from './Dashboard';

const iso = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const parse = (s: string) => new Date(`${s}T00:00:00`).getTime();
export default function Money() {
  const today = startOfDay(now()), month = new Date(today); month.setDate(1);
  const presets = [[L("Aujourd'hui", 'Today'), today], [L('7 jours', '7 days'), addDays(today, -6)], [L('Ce mois', 'This month'), month.getTime()], [L('30 jours', '30 days'), addDays(today, -29)]] as const;
  const [from, setFrom] = useState(iso(addDays(today, -29))), [to, setTo] = useState(iso(today)), [add, setAdd] = useState(false);
  const a = parse(from), b = addDays(parse(to), 1), ok = a < b;
  const d = useLiveQuery(async () => (ok ? { ...(await report(a, b)), out: (await db.expenses.where('date').between(a, b).toArray()).sort((x, y) => y.date - x.date) } : null), [from, to]);
  const line = (n: string, v: number, c = '') => <div className={c}><dt>{n}</dt><dd>{money(v)}</dd></div>;
  const csv = () => { const rows = [['date', 'revenue', 'gross_profit', 'expenses', 'net_profit', 'received', 'paid_out'], ...d!.days.map((x) => [iso(x.date), x.revenue, x.gross, x.expenses, x.net, methods.reduce((s, m) => s + x.cashIn[m], 0), methods.reduce((s, m) => s + x.cashOut[m], 0)])]; download(`finances-${from}-${to}.csv`, rows.map((l) => l.join(',')).join('\n'), 'text/csv'); };
  return <><div className="head"><h1>{L('Finances', 'Money')}</h1><button className="btn primary" onClick={() => setAdd(true)}><Plus size={18} />{L("Sortie d'argent", 'Money out')}</button></div>
    <div className="bar"><div className="seg">{presets.map(([n, s]) => <button key={n} aria-pressed={from === iso(s) && to === iso(today)} onClick={() => { setFrom(iso(s)); setTo(iso(today)); }}>{n}</button>)}</div>
      <input type="date" required value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} aria-label={L('Du', 'From')} /><input type="date" required value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} aria-label={L('Au', 'To')} />
      {!DEMO && d && <button className="btn" onClick={csv}>{L('Exporter en CSV', 'Export CSV')}</button>}</div>
    {!ok && <p className="error">{L('La date de fin précède la date de début.', 'The end date is before the start date.')}</p>}
    {d && <><div className="cols2"><section><h2>{L('Résultat', 'Result')}</h2><dl className="ledger">
      {line(L('Ventes', 'Sales'), d.total.sales)}{line(L('Réparations clôturées', 'Closed repairs'), d.total.repairs)}{line(L("Chiffre d'affaires", 'Revenue'), d.total.revenue, 'sub')}
      {line(L('Coût des articles vendus', 'Cost of goods sold'), -d.total.salesCost)}{line(L('Coût des réparations', 'Cost of repairs'), -d.total.repairsCost)}{line(L('Bénéfice brut', 'Gross profit'), d.total.gross, 'sub')}
      {line(L('Charges', 'Expenses'), -d.total.expenses)}{line(L('Bénéfice net', 'Net profit'), d.total.net, 'grand')}</dl></section>
      <section><h2>{L('Mouvements de caisse', 'Cash flow')}</h2><table><thead><tr><th /><th className="num">{L('Entrées', 'In')}</th><th className="num">{L('Sorties', 'Out')}</th><th className="num">{L('Solde', 'Net')}</th></tr></thead><tbody>{methods.map((m) => <tr key={m}><td>{methodName(m)}</td><td className="num">{money(d.total.cashIn[m])}</td><td className="num">{money(d.total.cashOut[m])}</td><td className="num"><b>{money(d.total.cashIn[m] - d.total.cashOut[m])}</b></td></tr>)}</tbody></table>
        <p className="muted">{L("Les entrées comptent les acomptes et les dettes réglées ; le bénéfice, lui, compte la vente ou la réparation le jour où elle est conclue. Les deux peuvent donc différer.", 'Money in counts deposits and settled debts; profit counts a sale or repair on the day it is completed. So the two can differ.')}</p></section></div>
      {d.days.length > 1 && d.days.length <= 62 && <section className="chartLight"><Bars days={d.days} /></section>}
      <div className="cols2"><section><h2>{L('Par jour', 'By day')}</h2><div className="scroll tall"><table><thead><tr><th>{L('Date', 'Date')}</th><th className="num">{L("Chiffre d'affaires", 'Revenue')}</th><th className="num">{L('Bénéfice net', 'Net profit')}</th></tr></thead><tbody>{[...d.days].reverse().filter((x) => x.revenue || x.net).map((x) => <tr key={x.date}><td>{day(x.date)}</td><td className="num">{money(x.revenue)}</td><td className="num"><b className={x.net < 0 ? 'neg' : 'pos'}>{money(x.net)}</b></td></tr>)}</tbody></table></div></section>
      <section><h2>{L("Sorties d'argent", 'Money out')}</h2>{d.out.length ? <div className="scroll tall"><ul className="list">{d.out.map((e) => <Out key={e.id} e={e} />)}</ul></div> : <Empty>{L('Aucune sortie sur cette période.', 'Nothing paid out in this period.')}</Empty>}</section></div></>}
    {add && <Add onClose={() => setAdd(false)} />}</>;
}
const Out = ({ e }: { e: Expense }) => <li><div><span><b>{expName(e.category)}</b><small>{[day(e.date), methodName(e.method), e.note, !hitsProfit(e) && L('hors bénéfice', 'not in profit')].filter(Boolean).join(' · ')}</small></span><span className="row"><b>{money(e.amount)}</b><Confirm ask={L('Confirmer', 'Confirm')} onYes={() => db.expenses.delete(e.id)}>{L('Supprimer', 'Delete')}</Confirm></span></div></li>;
function Add({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ category: 'bills' as ExpenseCat, amount: 0, method: 'cash' as Method, note: '', date: iso(now()) }), { run, error } = useAction();
  return <Modal title={L("Nouvelle sortie d'argent", 'New money out')} onClose={onClose}><form className="grid" onSubmit={run(async () => { await addExpense({ ...f, date: f.date === iso(now()) ? now() : parse(f.date) + 432e5 }); toast(L('Sortie enregistrée', 'Recorded')); onClose(); })}>
    <Field label={L('Montant', 'Amount')}><Num autoFocus value={f.amount} onChange={(amount) => setF({ ...f, amount })} /></Field><Field label={L('Date', 'Date')}><input type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
    <Field label={L('Type', 'Type')} span hint={hitsProfit(f) ? L('Baisse le bénéfice net.', 'Lowers net profit.') : f.category === 'purchase' ? L("Ne baisse pas le bénéfice maintenant : le coût est compté quand l'article est vendu.", 'Does not lower profit now: the cost counts when the item is sold.') : L('Sort de la caisse sans baisser le bénéfice.', 'Leaves the till without lowering profit.')}><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ExpenseCat })}>{expenseCats.map((c) => <option key={c} value={c}>{expName(c)}</option>)}</select></Field>
    <div className="span"><MethodPick value={f.method} onChange={(method) => setF({ ...f, method })} /></div><Field label={L('Note', 'Note')} span><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>{error}<footer className="span"><button className="btn primary">{L('Enregistrer', 'Save')}</button></footer></form></Modal>;
}
