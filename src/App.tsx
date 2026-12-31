import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Boxes, ChartColumn, House, ReceiptText, Settings as Cog, ShoppingCart, Users, Wrench } from 'lucide-react';
import { db } from './db';
import { L, configure } from './i18n';
import { lookup } from './logic';
import { DEMO, Toasts, toast } from './ui';
import { useScan } from './scan';
import Dashboard from './pages/Dashboard';
import Pos from './pages/Pos';
import Inventory from './pages/Inventory';
import Repairs from './pages/Repairs';
import Sales from './pages/Sales';
import Money from './pages/Money';
import Customers from './pages/Customers';
import SettingsPage, { ShopForm } from './pages/SettingsPage';

const pages = ['home', 'pos', 'repairs', 'inventory', 'money', 'sales', 'customers', 'settings'] as const;
type Page = (typeof pages)[number];
export type Go = (p: Page, param?: string) => void;
const icons = { home: House, pos: ShoppingCart, repairs: Wrench, inventory: Boxes, money: ChartColumn, sales: ReceiptText, customers: Users, settings: Cog };
const current = (): Page => { const h = location.hash.slice(1).replace('shop-', '') as Page; return pages.includes(h) ? h : 'home'; };

export default function App() {
  const [page, setPage] = useState<Page>(current), [param, setParam] = useState<string>();
  const q = useLiveQuery(async () => ({ s: await db.settings.get('main') }));
  const go: Go = (p, x) => { setParam(x); setPage(p); location.hash = `shop-${p}`; scrollTo(0, 0); };
  useEffect(() => { const f = () => setPage(current()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  // a scan with no more specific target opens what it names
  useScan(async (code) => {
    if (!q?.s) return;
    const f = await lookup(code);
    if (!f) { toast(L('Code inconnu : créez le produit', 'Unknown code: create the product')); go('inventory', `new:${code}`); }
    else if ('repair' in f) go('repairs', f.repair.id); else go('inventory', f.product.id);
  });
  if (!q) return null;
  const s = q.s; configure(s?.lang ?? 'fr', s?.currency ?? 'EUR');
  if (!s) return <main className="welcome"><h1>Bienvenue · Welcome</h1><p>Réglez votre magasin pour commencer. Tout reste modifiable.<br />Set up your shop to begin. You can change it all later.</p><ShopForm s={{}} button="Commencer · Start" /><Toasts /></main>;
  const names: Record<Page, string> = { home: L('Accueil', 'Home'), pos: L('Vendre', 'Sell'), repairs: L('Réparations', 'Repairs'), inventory: L('Inventaire', 'Inventory'), money: L('Finances', 'Money'), sales: L('Ventes', 'Sales'), customers: L('Clients', 'Customers'), settings: L('Réglages', 'Settings') };
  const clear = () => setParam(undefined);
  return <div className="app" key={s.lang + s.currency}>
    <nav aria-label={L('Navigation', 'Navigation')}><strong>{s.shop}</strong>{pages.map((p) => { const I = icons[p]; return <button key={p} aria-current={p === page ? 'page' : undefined} onClick={() => go(p)}><I size={20} /><span>{names[p]}</span></button>; })}</nav>
    <main>{DEMO && <p className="demo">{L("Aperçu avec des données d'exemple. Tout revient à zéro au rechargement.", 'Preview with sample data. Everything resets on reload.')}</p>}
      {page === 'home' && <Dashboard go={go} />}{page === 'pos' && <Pos go={go} />}{page === 'repairs' && <Repairs param={param} clear={clear} />}{page === 'inventory' && <Inventory param={param} clear={clear} />}
      {page === 'money' && <Money />}{page === 'sales' && <Sales param={param} clear={clear} />}{page === 'customers' && <Customers param={param} clear={clear} go={go} />}{page === 'settings' && <SettingsPage s={s} />}</main><Toasts /></div>;
}
