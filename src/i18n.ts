import type { Category, ExpenseCat, Method, RepairStatus } from './db';
let lang: 'fr' | 'en' = 'fr', currency = 'EUR', decimals = 2;
export function configure(l: 'fr' | 'en', c: string) {
  lang = l; currency = c;
  decimals = new Intl.NumberFormat('fr', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits ?? 2;
  if (typeof document !== 'undefined') document.documentElement.lang = l;
}
/** Both languages sit side by side at the point of use. */
export const L = (fr: string, en: string) => (lang === 'fr' ? fr : en);
const loc = () => (lang === 'fr' ? 'fr-FR' : 'en-GB');
/** Rounds to the currency's own decimals (0 for XOF, 2 for EUR, 3 for TND). */
export const r = (n: number) => { const f = 10 ** decimals; return Math.round((n + Math.sign(n) * 1e-9) * f) / f || 0; };
export const money = (n: number) => new Intl.NumberFormat(loc(), { style: 'currency', currency, minimumFractionDigits: Number.isInteger(r(n)) ? 0 : decimals, maximumFractionDigits: decimals }).format(r(n));
export const day = (d: number) => new Date(d).toLocaleDateString(loc(), { day: '2-digit', month: 'short', year: 'numeric' });
export const shortDay = (d: number) => new Date(d).toLocaleDateString(loc(), { day: 'numeric', month: 'short' });
export const dateTime = (d: number) => new Date(d).toLocaleString(loc(), { dateStyle: 'medium', timeStyle: 'short' });

export const catName = (c: Category) => ({
  phone: L('Téléphones', 'Phones'), antichoc: L('Anti-chocs', 'Shockproof cases'), case: L('Coques & étuis', 'Cases'),
  glass: L('Incassables', 'Screen protectors'), accessory: L('Accessoires', 'Accessories'),
  part: L('Pièces détachées', 'Spare parts'), other: L('Autre', 'Other') })[c];
export const categories: Category[] = ['phone', 'antichoc', 'case', 'glass', 'accessory', 'part', 'other'];
export const statusName = (s: RepairStatus) => ({
  received: L('Reçu', 'Received'), diagnosis: L('Diagnostic', 'Diagnosis'), waiting: L('Attente pièce', 'Waiting for part'),
  progress: L('En cours', 'In progress'), ready: L('Prêt', 'Ready'), closed: L('Clôturé', 'Closed'), cancelled: L('Annulé', 'Cancelled') })[s];
export const methodName = (m: Method) => ({ cash: L('Espèces', 'Cash'), card: L('Carte', 'Card'), transfer: L('Virement', 'Transfer') })[m];
export const methods: Method[] = ['cash', 'card', 'transfer'];
export const expName = (c: ExpenseCat) => ({
  rent: L('Loyer', 'Rent'), salary: L('Salaires', 'Salaries'), bills: L('Factures', 'Bills'), transport: 'Transport', other: L('Autre charge', 'Other expense'),
  purchase: L('Achat de marchandise', 'Stock purchase'), withdrawal: L('Retrait personnel', 'Owner withdrawal') })[c];
export const expenseCats: ExpenseCat[] = ['rent', 'salary', 'bills', 'transport', 'other', 'purchase', 'withdrawal'];
