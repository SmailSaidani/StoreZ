import 'fake-indexeddb/auto';
import { beforeEach, expect, test } from 'vitest';
import { db } from '../src/db';
import * as g from '../src/logic';
import { configure } from '../src/i18n';

const base = { name: 'Case', category: 'case' as const, stock: 'shop' as const, brand: '', fits: '', barcode: '', cost: 4, price: 10, minQty: 0, serial: false, supplier: '' };
const D = (n: number) => new Date(2026, 5, n, 12).getTime();
const at = (n: number) => g.setClock(() => D(n));
const rep = (n: number) => g.report(g.startOfDay(D(n)), g.addDays(g.startOfDay(D(n)), 1));
const qty = async (id: string) => (await db.products.get(id))!.qty;
const line = (productId: string, q: number, price: number) => ({ productId, name: 'x', qty: q, price });
const ticket = { device: 'iPhone 12', imei: '', issue: 'screen', condition: '', notes: '', price: 100, extraCost: 5, warrantyDays: 90 };
beforeEach(async () => { await Promise.all(db.tables.map((t) => t.clear())); configure('en', 'EUR'); at(1); });

test('sale lowers stock and books revenue, cost and cash', async () => {
  const p = await g.saveProduct(base, undefined, 5);
  await g.checkout({ lines: [line(p, 2, 10)], discount: 2, paid: 18, method: 'cash' });
  expect(await qty(p)).toBe(3);
  const { total } = await rep(1);
  expect(total).toMatchObject({ revenue: 18, gross: 10, net: 10 });
  expect(total.cashIn.cash).toBe(18);
});
test('failed checkout changes nothing', async () => {
  const a = await g.saveProduct(base, undefined, 5), b = await g.saveProduct({ ...base, name: 'B' }, undefined, 1);
  await expect(g.checkout({ lines: [line(a, 1, 10), line(b, 2, 10)], discount: 0, paid: 30, method: 'cash' })).rejects.toThrow('Not enough');
  expect(await qty(a)).toBe(5); expect(await db.sales.count()).toBe(0);
});
test('average cost follows purchases', async () => {
  const p = await g.saveProduct(base, undefined, 10);
  await g.receive(p, 10, 6, true);
  expect((await db.products.get(p))!.cost).toBe(5);
  const { total } = await rep(1);
  expect(total.net).toBe(0); expect(total.cashOut.cash).toBe(60);
});
test('partial returns with a discount add up to the cent, on their own day', async () => {
  const p = await g.saveProduct(base, undefined, 3);
  const s = await g.checkout({ lines: [line(p, 3, 10)], discount: 10, paid: 20, method: 'cash' });
  at(2);
  let back = 0;
  for (let i = 0; i < 3; i++) back += await g.returnSale(s, [1], 'cash', true);
  expect(back).toBeCloseTo(20); expect(await qty(p)).toBe(3);
  expect((await rep(1)).total.revenue).toBe(20);
  expect((await rep(2)).total).toMatchObject({ revenue: -20, gross: -8 });
  await expect(g.returnSale(s, [1], 'cash', true)).rejects.toThrow();
});
test('returning a credit sale clears debt before refunding', async () => {
  const p = await g.saveProduct(base, undefined, 2), c = await g.saveCustomer({ name: 'A', phone: '', note: '' });
  await expect(g.checkout({ lines: [line(p, 2, 10)], discount: 0, paid: 5, method: 'cash' })).rejects.toThrow('customer');
  const s = await g.checkout({ lines: [line(p, 2, 10)], discount: 0, paid: 5, method: 'cash', customerId: c });
  expect((await g.debts())[0].due).toBe(15);
  expect(await g.returnSale(s, [1], 'cash', true)).toBe(0);
  expect((await g.debts())[0].due).toBe(5);
  expect(await g.returnSale(s, [1], 'cash', false)).toBe(5);
  expect(await g.debts()).toEqual([]);
  expect((await rep(1)).total).toMatchObject({ revenue: 0, gross: -4 }); // damaged piece is a loss
});
test('IMEI phones: own cost, no double stock or sale', async () => {
  const p = await g.saveProduct({ ...base, category: 'phone', serial: true });
  const u = { imei: '490154203237518', condition: 'used' as const, note: '', cost: 150, price: 220 };
  await g.addUnit(p, u); await expect(g.addUnit(p, u)).rejects.toThrow('already');
  const unit = (await db.units.toArray())[0], l = { ...line(p, 1, 220), unitId: unit.id, imei: unit.imei };
  expect(await g.lookup(u.imei)).toMatchObject({ unit: { imei: u.imei } });
  const s = await g.checkout({ lines: [l], discount: 0, paid: 220, method: 'card' });
  expect((await rep(1)).total.gross).toBe(70); expect(await qty(p)).toBe(0);
  await expect(g.checkout({ lines: [l], discount: 0, paid: 220, method: 'card' })).rejects.toThrow();
  await g.returnSale(s, [1], 'card', true);
  expect((await db.units.get(unit.id))!.status).toBe('in');
});
test('repair: deposit is cash now, profit only counts on closing', async () => {
  const part = await g.saveProduct({ ...base, name: 'Screen', stock: 'repair', category: 'part', cost: 40 }, undefined, 2);
  const c = await g.saveCustomer({ name: 'A', phone: '', note: '' });
  const id = await g.createRepair({ ...ticket, customerId: c }, 30, 'cash');
  await g.addPart(id, part);
  expect(await qty(part)).toBe(1);
  let t = (await rep(1)).total; expect(t.revenue).toBe(0); expect(t.cashIn.cash).toBe(30);
  at(3); await g.closeRepair(id, 70, 'cash');
  t = (await rep(3)).total; expect(t).toMatchObject({ revenue: 100, gross: 55 }); expect(t.cashIn.cash).toBe(70);
  await expect(g.addPart(id, part)).rejects.toThrow('closed');
  await g.reopenRepair(id); expect((await rep(3)).total.revenue).toBe(0);
});
test('cancelling a repair returns parts and the deposit; lower final price refunds the difference', async () => {
  const part = await g.saveProduct(base, undefined, 2), c = await g.saveCustomer({ name: 'A', phone: '', note: '' });
  const id = await g.createRepair({ ...ticket, customerId: c }, 30);
  await g.addPart(id, part, 2); await g.cancelRepair(id, 'cash');
  expect(await qty(part)).toBe(2); expect((await rep(1)).total).toMatchObject({ net: 0, cashIn: { cash: 0 } });
  const b = await g.createRepair({ ...ticket, customerId: c }, 80);
  await g.updateRepair(b, { price: 60 }); await g.closeRepair(b, 0, 'cash');
  expect((await rep(1)).total.cashIn.cash).toBe(60);
});
test('only real expenses lower net profit', async () => {
  for (const [category, amount] of [['rent', 50], ['withdrawal', 20], ['purchase', 30]] as const) await g.addExpense({ date: D(1), category, amount, method: 'cash', note: '' });
  const { total } = await rep(1); expect(total.net).toBe(-50); expect(total.cashOut.cash).toBe(100);
});
test('barcodes: valid, unique, found with or without the leading zero', async () => {
  const a = await g.newBarcode(), b = await g.newBarcode();
  expect(g.isEan13(a) && g.isEan13(b) && a !== b).toBe(true); expect(g.isEan13('4006381333931')).toBe(true);
  const p = await g.saveProduct({ ...base, barcode: '036000291452' });
  expect(await g.lookup('0036000291452')).toMatchObject({ product: { id: p } });
  await expect(g.saveProduct({ ...base, barcode: '036000291452' })).rejects.toThrow('already');
  expect(g.imeiOk('490154203237518')).toBe(true); expect(g.imeiOk('490154203237519')).toBe(false);
});
test('backup round-trips, and a bad file leaves data alone', async () => {
  await g.saveProduct(base, undefined, 5); const dump = await g.exportAll();
  await g.saveProduct({ ...base, name: 'Later' });
  await expect(g.importAll('{"app":"x"}')).rejects.toThrow(); expect(await db.products.count()).toBe(2);
  await g.importAll(dump); expect(await db.products.count()).toBe(1);
});
