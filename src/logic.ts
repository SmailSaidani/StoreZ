import { db, type Customer, type Expense, type Method, type Payment, type Product, type Repair, type RepairPart, type Sale, type SaleItem, type Settings, type Unit } from './db';
import { L, r } from './i18n';

let clock = () => Date.now();
export const setClock = (f: () => number) => { clock = f; };
export const now = () => clock();
export const uid = () => {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
};
const tables = [db.products, db.units, db.sales, db.repairs, db.payments, db.expenses, db.customers, db.movements, db.counters];
const tx = <T>(f: () => Promise<T>) => db.transaction('rw', tables, f);
const bad = (fr: string, en: string): never => { throw new Error(L(fr, en)); };
const amount = (n: number) => (Number.isFinite(n) && n >= 0 ? r(n) : bad('Montant invalide', 'Invalid amount'));
const count = (n: number) => (Number.isInteger(n) && n > 0 ? n : bad('Quantité invalide', 'Invalid quantity'));

async function next(name: string) {
  const value = ((await db.counters.get(name))?.value ?? 0) + 1;
  await db.counters.put({ id: name, value });
  return value;
}

/* ---------- barcodes ---------- */
export function eanCheck(d12: string) {
  const s = [...d12].reduce((a, c, i) => a + +c * (i % 2 ? 3 : 1), 0);
  return String((10 - (s % 10)) % 10);
}
export const isEan13 = (c: string) => /^\d{13}$/.test(c) && eanCheck(c.slice(0, 12)) === c[12];
/** In-store EAN-13. Prefix 2 is reserved for internal use, so it never collides with a manufacturer's code. */
export const newBarcode = () => tx(async () => {
  for (;;) {
    const base = '20' + String(await next('barcode')).padStart(10, '0');
    const code = base + eanCheck(base);
    if (!(await db.products.where('barcode').equals(code).count())) return code;
  }
});
export function imeiOk(s: string) {
  if (!/^\d{15}$/.test(s)) return false;
  return [...s].reduce((a, c, i) => { let n = +c * (i % 2 ? 2 : 1); if (n > 9) n -= 9; return a + n; }, 0) % 10 === 0;
}
/** Digits only: letters and dashes get garbled when a USB scanner and an AZERTY keyboard disagree. */
export const ticketCode = (n: number) => '99' + String(n).padStart(8, '0');

export type Found = { product: Product; unit?: Unit } | { repair: Repair } | null;
export async function lookup(raw: string): Promise<Found> {
  const code = raw.trim();
  // UPC-A and EAN-13 are the same code with or without a leading zero, depending on the scanner
  const variants = [code, '0' + code, ...(code.startsWith('0') ? [code.slice(1)] : [])];
  const product = (await db.products.where('barcode').anyOf(variants).toArray()).find((p) => !p.archived);
  if (product) return { product };
  const units = await db.units.where('imei').equals(code).toArray();
  const unit = units.find((u) => u.status === 'in');
  if (unit) { const p = await db.products.get(unit.productId); if (p) return { product: p, unit }; }
  if (/^99\d{8}$/.test(code)) {
    const repair = await db.repairs.where('number').equals(+code.slice(2)).first();
    if (repair) return { repair };
  }
  return null;
}

/* ---------- stock ---------- */
async function move(productId: string, delta: number, reason: string, ref = '') {
  await db.movements.add({ id: uid(), date: now(), productId, delta, reason, ref });
}
/** Adds pieces and folds their purchase price into the average cost. */
async function stockIn(id: string, qty: number, cost: number, reason: string, ref = '') {
  const p = (await db.products.get(id))!;
  const total = p.qty + qty;
  const avg = p.serial ? p.cost : r((p.qty * p.cost + qty * cost) / total);
  await db.products.update(id, { qty: total, cost: avg, updatedAt: now() });
  await move(id, qty, reason, ref);
}
async function stockOut(id: string, qty: number, reason: string, ref = '') {
  const p = await db.products.get(id);
  if (!p) return bad('Produit introuvable', 'Product not found');
  if (p.qty < qty) bad(`Stock insuffisant : ${p.name} (${p.qty} restant)`, `Not enough stock: ${p.name} (${p.qty} left)`);
  await db.products.update(id, { qty: p.qty - qty, updatedAt: now() });
  await move(id, -qty, reason, ref);
  return p;
}
export type ProductInput = Omit<Product, 'id' | 'qty' | 'updatedAt' | 'archived'>;
export const saveProduct = (input: ProductInput, id?: string, openingQty = 0) => tx(async () => {
  const name = input.name.trim(), barcode = input.barcode.trim();
  if (!name) bad('Le nom est obligatoire', 'A name is required');
  const clean = { ...input, name, barcode, cost: amount(input.cost), price: amount(input.price) };
  if (barcode) {
    const clash = (await db.products.where('barcode').equals(barcode).toArray()).find((p) => p.id !== id && !p.archived);
    if (clash) bad(`Ce code-barres est déjà utilisé par « ${clash.name} »`, `This barcode already belongs to “${clash.name}”`);
  }
  if (id) {
    const old = (await db.products.get(id))!;
    if (old.serial !== input.serial && old.qty) bad('Videz le stock avant de changer le suivi IMEI', 'Empty the stock before changing IMEI tracking');
    await db.products.update(id, { ...clean, updatedAt: now() });
    return id;
  }
  const p: Product = { ...clean, id: uid(), qty: 0, archived: 0, updatedAt: now() };
  await db.products.add(p);
  if (!p.serial && openingQty) await stockIn(p.id, count(openingQty), p.cost, 'opening');
  return p.id;
});
export const archiveProduct = (id: string) => tx(async () => {
  if ((await db.products.get(id))!.qty) bad('Il reste du stock : ajustez-le à 0 avant', 'There is stock left: adjust it to 0 first');
  await db.products.update(id, { archived: 1, updatedAt: now() });
});
const payFromTill = (total: number, note: string) => db.expenses.add({ id: uid(), date: now(), category: 'purchase', amount: r(total), method: 'cash', note, updatedAt: now() });
export const receive = (id: string, qty: number, cost: number, fromTill = false) => tx(async () => {
  const p = (await db.products.get(id))!;
  if (p.serial) bad('Ajoutez ces pièces par IMEI', 'Add these pieces by IMEI');
  await stockIn(id, count(qty), amount(cost), 'purchase');
  if (fromTill && cost) await payFromTill(qty * cost, `${qty} × ${p.name}`);
});
/** Physical count: sets the quantity to what is really on the shelf. */
export const recount = (id: string, qty: number) => tx(async () => {
  const p = (await db.products.get(id))!;
  if (p.serial) bad('Retirez les pièces par IMEI', 'Remove pieces by IMEI');
  if (!Number.isInteger(qty) || qty < 0) bad('Quantité invalide', 'Invalid quantity');
  if (qty === p.qty) return;
  await db.products.update(id, { qty, updatedAt: now() });
  await move(id, qty - p.qty, 'count');
});
export const addUnit = (productId: string, u: Pick<Unit, 'imei' | 'condition' | 'note' | 'cost' | 'price'>, fromTill = false) => tx(async () => {
  const imei = u.imei.trim();
  if (!imei) bad("L'IMEI est obligatoire", 'An IMEI is required');
  if ((await db.units.where('imei').equals(imei).toArray()).some((x) => x.status === 'in')) bad('Cet IMEI est déjà en stock', 'This IMEI is already in stock');
  await db.units.add({ ...u, imei, cost: amount(u.cost), price: amount(u.price), id: uid(), productId, status: 'in', updatedAt: now() });
  await stockIn(productId, 1, u.cost, 'purchase', imei);
  if (fromTill && u.cost) await payFromTill(u.cost, `${(await db.products.get(productId))!.name} · ${imei}`);
});
export const removeUnit = (id: string) => tx(async () => {
  const u = (await db.units.get(id))!;
  if (u.status !== 'in') return;
  await db.units.update(id, { status: 'out', updatedAt: now() });
  await stockOut(u.productId, 1, 'count', u.imei);
});

/* ---------- customers & payments ---------- */
export async function saveCustomer(c: Omit<Customer, 'id' | 'updatedAt'>, id = uid()) {
  if (!c.name.trim()) bad('Le nom est obligatoire', 'A name is required');
  await db.customers.put({ ...c, name: c.name.trim(), phone: c.phone.trim(), id, updatedAt: now() });
  return id;
}
async function pay(kind: Payment['kind'], refId: string, value: number, method: Method) {
  if (r(value)) await db.payments.add({ id: uid(), date: now(), amount: r(value), method, kind, refId, updatedAt: now() });
}
export const saleDue = (s: Sale) => (s.type === 'return' ? 0 : r(s.total - s.returned - s.paid));
export const repairDue = (x: Repair) => (x.status === 'cancelled' ? 0 : r(x.price - x.paid));
export const repairCost = (x: Repair) => r(x.extraCost + x.parts.reduce((a, p) => a + p.qty * p.cost, 0));

export const addPayment = (kind: Payment['kind'], refId: string, value: number, method: Method) => tx(async () => {
  value = amount(value);
  if (!value) bad('Montant invalide', 'Invalid amount');
  if (kind === 'sale') {
    const s = (await db.sales.get(refId))!;
    if (value > saleDue(s)) bad('Le montant dépasse le reste à payer', 'That is more than the balance due');
    await db.sales.update(refId, { paid: r(s.paid + value), updatedAt: now() });
  } else {
    const x = (await db.repairs.get(refId))!;
    if (value > repairDue(x)) bad('Le montant dépasse le reste à payer', 'That is more than the balance due');
    await db.repairs.update(refId, { paid: r(x.paid + value), updatedAt: now() });
  }
  await pay(kind, refId, value, method);
});

/* ---------- sales ---------- */
export interface CartLine { productId: string; unitId?: string; imei?: string; name: string; qty: number; price: number }
export const checkout = (c: { lines: CartLine[]; discount: number; paid: number; method: Method; customerId?: string }) => tx(async () => {
  if (!c.lines.length) bad('Le panier est vide', 'The cart is empty');
  const id = uid(), number = await next('sale');
  const gross = r(c.lines.reduce((a, l) => a + r(count(l.qty) * amount(l.price)), 0));
  const discount = amount(c.discount);
  if (discount > gross) bad('La remise dépasse le total', 'The discount is more than the total');
  const total = r(gross - discount), paid = amount(c.paid);
  if (paid > total) bad('Le montant encaissé dépasse le total', 'The amount received is more than the total');
  if (paid < total && !c.customerId) bad('Choisissez un client pour vendre à crédit', 'Pick a customer to sell on credit');
  const items: SaleItem[] = [];
  let spread = 0;
  for (const [i, l] of c.lines.entries()) {
    const p = (await stockOut(l.productId, l.qty, 'sale', String(number)))!;
    let cost = p.cost;
    if (p.serial) {
      const u = l.unitId ? await db.units.get(l.unitId) : undefined;
      if (!u || u.status !== 'in' || l.qty !== 1) return bad(`Choisissez un IMEI en stock pour ${p.name}`, `Pick an in-stock IMEI for ${p.name}`);
      cost = u.cost;
      await db.units.update(u.id, { status: 'sold', updatedAt: now() });
    }
    const line = r(l.qty * l.price);
    // the last line takes the rounding remainder so the lines always add up to the total
    const net = i === c.lines.length - 1 ? r(total - spread) : r(gross ? line - (discount * line) / gross : 0);
    spread = r(spread + net);
    items.push({ ...l, cost, net, returnedQty: 0 });
  }
  await db.sales.add({ id, number, date: now(), type: 'sale', items, discount, total, paid, returned: 0,
    cost: r(items.reduce((a, i) => a + i.qty * i.cost, 0)), customerId: c.customerId || undefined, updatedAt: now() });
  await pay('sale', id, paid, c.method);
  return id;
});

/** A return is a new, negative entry dated today: past days never change. It clears any debt first, then refunds. */
export const returnSale = (saleId: string, qtys: number[], method: Method, restock: boolean) => tx(async () => {
  const s = (await db.sales.get(saleId))!;
  const back: SaleItem[] = [], items = s.items.map((i) => ({ ...i }));
  for (const [n, i] of items.entries()) {
    const q = qtys[n] ?? 0;
    if (!q) continue;
    if (count(q) > i.qty - i.returnedQty) bad('Quantité retournée trop élevée', 'Returned quantity is too high');
    const net = r(r((i.net * (i.returnedQty + q)) / i.qty) - r((i.net * i.returnedQty) / i.qty));
    i.returnedQty += q;
    back.push({ ...i, qty: -q, net: -net, returnedQty: 0 });
    if (restock) {
      if (i.unitId) {
        // the same phone may have been bought back since: never hold one IMEI twice
        if ((await db.units.where('imei').equals(i.imei!).toArray()).some((u) => u.status === 'in')) bad('Cet IMEI est déjà en stock', 'This IMEI is already in stock');
        await db.units.update(i.unitId, { status: 'in', updatedAt: now() });
      }
      await stockIn(i.productId, q, i.cost, 'return', String(s.number));
    }
  }
  if (!back.length) bad('Choisissez les articles à retourner', 'Pick the items to return');
  const value = r(-back.reduce((a, i) => a + i.net, 0)), returned = r(s.returned + value);
  const refund = Math.max(0, r(s.paid - (s.total - returned)));
  await db.sales.update(saleId, { items, returned, paid: r(s.paid - refund), updatedAt: now() });
  await db.sales.add({ id: uid(), number: await next('sale'), date: now(), type: 'return', refSaleId: saleId, items: back, discount: 0,
    total: -value, cost: restock ? r(back.reduce((a, i) => a + i.qty * i.cost, 0)) : 0, paid: -refund, returned: 0, customerId: s.customerId, updatedAt: now() });
  await pay('sale', saleId, -refund, method);
  return refund;
});

/* ---------- repairs ---------- */
const openRepair = async (id: string) => {
  const x = (await db.repairs.get(id))!;
  if (x.status === 'closed' || x.status === 'cancelled') bad('Ce ticket est clôturé', 'This ticket is closed');
  return x;
};
export type RepairInput = Pick<Repair, 'customerId' | 'device' | 'imei' | 'issue' | 'condition' | 'notes' | 'price' | 'extraCost' | 'warrantyDays' | 'dueAt'>;
export const createRepair = (i: RepairInput, deposit = 0, method: Method = 'cash') => tx(async () => {
  if (!i.customerId) bad('Le client est obligatoire', 'A customer is required');
  if (!i.device.trim()) bad("L'appareil est obligatoire", 'A device is required');
  const id = uid(), paid = amount(deposit), price = amount(i.price);
  if (paid > price && price) bad("L'acompte dépasse le prix", 'The deposit is more than the price');
  await db.repairs.add({ ...i, id, price, extraCost: amount(i.extraCost), number: await next('repair'), status: 'received', parts: [], paid, createdAt: now(), updatedAt: now() });
  await pay('repair', id, paid, method);
  return id;
});
export const updateRepair = (id: string, ch: Partial<RepairInput> & { status?: Repair['status'] }) => tx(async () => {
  await openRepair(id);
  if (ch.status === 'closed' || ch.status === 'cancelled') throw new Error('use closeRepair / cancelRepair');
  if (ch.price !== undefined) ch.price = amount(ch.price);
  if (ch.extraCost !== undefined) ch.extraCost = amount(ch.extraCost);
  await db.repairs.update(id, { ...ch, updatedAt: now() });
});
/** Parts leave the stock as soon as they go on the ticket, so nobody sells them meanwhile. */
export const addPart = (id: string, productId: string, qty = 1) => tx(async () => {
  const x = await openRepair(id);
  const p = (await stockOut(productId, count(qty), 'repair', String(x.number)))!;
  if (p.serial) bad('Un article suivi par IMEI ne peut pas servir de pièce', 'An IMEI-tracked item cannot be used as a part');
  const parts = x.parts.map((q) => ({ ...q }));
  const same = parts.find((q) => q.productId === productId && q.cost === p.cost);
  if (same) same.qty += qty; else parts.push({ productId, name: p.name, qty, cost: p.cost });
  await db.repairs.update(id, { parts, updatedAt: now() });
});
const giveBack = (q: RepairPart, n: number) => stockIn(q.productId, q.qty, q.cost, 'repair-back', String(n));
export const removePart = (id: string, index: number) => tx(async () => {
  const x = await openRepair(id);
  await giveBack(x.parts[index], x.number);
  await db.repairs.update(id, { parts: x.parts.filter((_, i) => i !== index), updatedAt: now() });
});
/** Closing is the moment a repair enters revenue and profit. */
export const closeRepair = (id: string, received: number, method: Method) => tx(async () => {
  const x = await openRepair(id);
  received = amount(received);
  const due = repairDue(x);
  if (received > Math.max(0, due)) bad('Le montant dépasse le reste à payer', 'That is more than the balance due');
  const change = due < 0 ? due : received; // a deposit larger than the final price goes back to the customer
  await db.repairs.update(id, { status: 'closed', closedAt: now(), paid: r(x.paid + change), updatedAt: now() });
  await pay('repair', id, change, method);
});
export const cancelRepair = (id: string, method: Method) => tx(async () => {
  const x = await openRepair(id);
  for (const q of x.parts) await giveBack(q, x.number);
  await db.repairs.update(id, { status: 'cancelled', closedAt: now(), parts: [], paid: 0, updatedAt: now() });
  await pay('repair', id, -x.paid, method);
});
export const reopenRepair = (id: string) => tx(async () => {
  if ((await db.repairs.get(id))!.status !== 'closed') return;
  await db.repairs.update(id, { status: 'ready', closedAt: undefined, updatedAt: now() });
});

/* ---------- money ---------- */
/** Goods are counted when they are sold, and withdrawals are not a cost: neither lowers profit when the cash goes out. */
export const hitsProfit = (e: Pick<Expense, 'category'>) => e.category !== 'purchase' && e.category !== 'withdrawal';
export async function addExpense(e: Omit<Expense, 'id' | 'updatedAt'>) {
  if (!amount(e.amount)) bad('Montant invalide', 'Invalid amount');
  await db.expenses.add({ ...e, amount: r(e.amount), id: uid(), updatedAt: now() });
}
export const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const addDays = (t: number, n: number) => { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); };

export interface Totals { sales: number; salesCost: number; repairs: number; repairsCost: number; revenue: number; gross: number; expenses: number; net: number; cashIn: Record<Method, number>; cashOut: Record<Method, number> }
const zero = (): Totals => ({ sales: 0, salesCost: 0, repairs: 0, repairsCost: 0, revenue: 0, gross: 0, expenses: 0, net: 0, cashIn: { cash: 0, card: 0, transfer: 0 }, cashOut: { cash: 0, card: 0, transfer: 0 } });
const finish = (t: Totals) => {
  t.revenue = r(t.sales + t.repairs); t.gross = r(t.revenue - t.salesCost - t.repairsCost); t.net = r(t.gross - t.expenses);
  for (const o of [t.cashIn, t.cashOut]) for (const k of Object.keys(o) as Method[]) o[k] = r(o[k]);
  return t;
};
/** Totals and a per-day breakdown for [from, to). */
export async function report(from: number, to: number) {
  const span = <T>(t: { where: (k: string) => { between: (a: number, b: number) => { toArray: () => PromiseLike<T[]> } } }, k: string) => t.where(k).between(from, to).toArray();
  const [sales, repairs, expenses, payments] = await Promise.all([
    span<Sale>(db.sales as never, 'date'), span<Repair>(db.repairs as never, 'closedAt'), span<Expense>(db.expenses as never, 'date'), span<Payment>(db.payments as never, 'date')]);
  const total = zero(), days = new Map<number, Totals>();
  for (let d = startOfDay(from); d < to; d = addDays(d, 1)) days.set(d, zero());
  const each = (at: number, f: (t: Totals) => void) => { f(total); f(days.get(startOfDay(at))!); };
  for (const s of sales) each(s.date, (t) => { t.sales += s.total; t.salesCost += s.cost; });
  for (const x of repairs) if (x.status === 'closed') each(x.closedAt!, (t) => { t.repairs += x.price; t.repairsCost += repairCost(x); });
  for (const e of expenses) each(e.date, (t) => { if (hitsProfit(e)) t.expenses += e.amount; t.cashOut[e.method] += e.amount; });
  for (const p of payments) each(p.date, (t) => { t.cashIn[p.method] += p.amount; });
  return { total: finish(total), days: [...days].map(([date, t]) => ({ date, ...finish(t) })) };
}
export async function debts() {
  const out: { kind: Payment['kind']; id: string; number: number; date: number; customerId?: string; due: number }[] = [];
  for (const s of await db.sales.toArray()) if (saleDue(s) > 0) out.push({ kind: 'sale', id: s.id, number: s.number, date: s.date, customerId: s.customerId, due: saleDue(s) });
  for (const x of await db.repairs.where('status').equals('closed').toArray()) if (repairDue(x) > 0) out.push({ kind: 'repair', id: x.id, number: x.number, date: x.closedAt!, customerId: x.customerId, due: repairDue(x) });
  return out.sort((a, b) => a.date - b.date);
}

/* ---------- backup ---------- */
export async function exportAll() {
  const data: Record<string, unknown[]> = {};
  await db.transaction('r', db.tables, async () => { for (const t of db.tables) data[t.name] = await t.toArray(); });
  return JSON.stringify({ app: 'phone-store', version: 1, exportedAt: new Date(now()).toISOString(), data });
}
export async function importAll(text: string) {
  let f: { app?: string; version?: number; data?: Record<string, unknown[]> };
  try { f = JSON.parse(text); } catch { return bad('Fichier illisible', 'This file cannot be read'); }
  if (f?.app !== 'phone-store' || f.version !== 1 || !f.data || !db.tables.every((t) => Array.isArray(f.data![t.name])))
    bad("Ce fichier n'est pas une sauvegarde valide", 'This file is not a valid backup');
  // one transaction: if anything fails, the current data stays exactly as it was
  await db.transaction('rw', db.tables, async () => { for (const t of db.tables) { await t.clear(); await t.bulkAdd(f.data![t.name]); } });
}
export async function saveSettings(s: Partial<Settings>) {
  const old = await db.settings.get('main');
  await db.settings.put({ id: 'main', shop: '', address: '', phone: '', currency: 'EUR', lang: 'fr', lastBackup: 0, ...old, ...s });
}
