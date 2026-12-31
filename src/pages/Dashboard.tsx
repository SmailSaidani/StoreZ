import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../db';
import { L, money, shortDay, statusName } from '../i18n';
import { addDays, debts, now, report, startOfDay, type Totals } from '../logic';
import { Empty } from '../ui';
import type { Go } from '../App';

export function Bars({ days }: { days: ({ date: number } & Totals)[] }) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.revenue)), min = Math.min(0, ...days.map((d) => Math.min(d.net, d.revenue)));
  const W = 700, H = 200, span = max - min, y = (v: number) => ((max - v) / span) * H, step = W / days.length, bw = Math.min(step * 0.36, 26);
  const d = days[at ?? days.length - 1];
  const bar = (x: number, v: number, c: string) => <rect x={x} width={bw} y={Math.min(y(v), y(0))} height={Math.abs(y(v) - y(0))} rx="2" className={c} />;
  return <figure className="chart">
    <figcaption aria-live="polite"><b>{shortDay(d.date)}</b><span><i className="k-rev" />{L("Chiffre d'affaires", 'Revenue')} <b>{money(d.revenue)}</b></span><span><i className="k-net" />{L('Bénéfice net', 'Net profit')} <b>{money(d.net)}</b></span></figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onMouseLeave={() => setAt(null)} role="img" aria-label={L("Chiffre d'affaires et bénéfice net par jour", 'Revenue and net profit per day')}>
      {days.map((x, i) => <g key={x.date} onMouseEnter={() => setAt(i)} onClick={() => setAt(i)}>
        <rect x={i * step} width={step} height={H} className={at === i ? 'hit on' : 'hit'} />
        {bar(i * step + step / 2 - bw - 1, x.revenue, 'rev')}{bar(i * step + step / 2 + 1, x.net, 'net')}
      </g>)}
      <line x1="0" x2={W} y1={y(0)} y2={y(0)} />
    </svg>
    <div className="axis"><span>{shortDay(days[0].date)}</span><span>{shortDay(days[days.length - 1].date)}</span></div>
  </figure>;
}
export default function Dashboard({ go }: { go: Go }) {
  const d = useLiveQuery(async () => {
    const t0 = startOfDay(now()), t1 = addDays(t0, 1);
    const [today, two, owed, products, repairs, settings] = await Promise.all([report(t0, t1), report(addDays(t0, -13), t1), debts(),
      db.products.toArray(), db.repairs.where('status').noneOf(['closed', 'cancelled']).toArray(), db.settings.get('main')]);
    const names = new Map((await db.customers.toArray()).map((c) => [c.id, c.name]));
    return { today: today.total, days: two.days, owed, names, repairs, backup: settings?.lastBackup ?? 0,
      low: products.filter((p) => !p.archived && p.minQty > 0 && p.qty <= p.minQty).sort((a, b) => a.qty - b.qty), any: products.length > 0 };
  });
  if (!d) return null;
  const t = d.today, late = now() - d.backup > 7 * 864e5;
  const ready = d.repairs.filter((x) => x.status === 'ready');
  return <>
    <section className="hero">
      <div className="heroHead"><h1>{L("Aujourd'hui", 'Today')}</h1>
        <div className="row"><button className="btn lime" onClick={() => go('pos')}>{L('Nouvelle vente', 'New sale')}</button><button className="btn onDark" onClick={() => go('repairs', 'new')}>{L('Ouvrir un ticket', 'Open a ticket')}</button></div></div>
      <dl className="figures">
        <div><dt>{L("Chiffre d'affaires", 'Revenue')}</dt><dd>{money(t.revenue)}</dd><small>{L('Ventes', 'Sales')} {money(t.sales)} · {L('Réparations', 'Repairs')} {money(t.repairs)}</small></div>
        <div><dt>{L('Bénéfice net', 'Net profit')}</dt><dd className="lime">{money(t.net)}</dd><small>{L('Après coûts et', 'After costs and')} {money(t.expenses)} {L('de charges', 'of expenses')}</small></div>
        <div><dt>{L('Argent encaissé', 'Money received')}</dt><dd>{money(t.cashIn.cash + t.cashIn.card + t.cashIn.transfer)}</dd><small>{L('Dont espèces', 'Of which cash')} {money(t.cashIn.cash)}</small></div>
      </dl>
      <Bars days={d.days} />
    </section>
    {d.any && late && <div className="notice"><span>{L('Les données sont uniquement sur cet appareil. Faites une sauvegarde chaque semaine.', 'Your data lives only on this device. Back it up every week.')}</span><button className="btn" onClick={() => go('settings')}>{L('Sauvegarder', 'Back up')}</button></div>}
    <div className="cols3">
      <section><h2>{L('Réparations ouvertes', 'Open repairs')} <em>{d.repairs.length}</em></h2>
        {d.repairs.length ? <ul className="list">{[...ready, ...d.repairs.filter((x) => x.status !== 'ready')].slice(0, 6).map((x) => <li key={x.id}><button onClick={() => go('repairs', x.id)}><span><b>{x.device}</b><small>{d.names.get(x.customerId)}</small></span><span className={`tag ${x.status}`}>{statusName(x.status)}</span></button></li>)}</ul> : <Empty>{L('Aucun ticket ouvert.', 'No open tickets.')}</Empty>}</section>
      <section><h2>{L('Stock bas', 'Low stock')} <em>{d.low.length}</em></h2>
        {d.low.length ? <ul className="list">{d.low.slice(0, 6).map((p) => <li key={p.id}><button onClick={() => go('inventory', p.id)}><span><b>{p.name}</b><small>{L('seuil', 'alert at')} {p.minQty}</small></span><b className={p.qty ? 'warn' : 'neg'}>{p.qty}</b></button></li>)}</ul> : <Empty>{L('Rien à recommander.', 'Nothing to reorder.')}</Empty>}</section>
      <section><h2>{L('À encaisser', 'Owed to you')} <em>{money(d.owed.reduce((a, x) => a + x.due, 0))}</em></h2>
        {d.owed.length ? <ul className="list">{d.owed.slice(0, 6).map((x) => <li key={x.id}><button onClick={() => go('customers', x.customerId)}><span><b>{d.names.get(x.customerId ?? '') ?? '—'}</b><small>{shortDay(x.date)}</small></span><b>{money(x.due)}</b></button></li>)}</ul> : <Empty>{L('Personne ne vous doit rien.', 'Nobody owes you anything.')}</Empty>}</section>
    </div>
  </>;
}
