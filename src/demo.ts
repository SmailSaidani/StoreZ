import { db } from './db';
import * as g from './logic';
/** Sample shop for the preview build only. */
export async function seed() {
  if (await db.settings.get('main')) return;
  const real = Date.now(), t0 = g.startOfDay(real); let t = g.addDays(t0, -14) + 36e6; g.setClock(() => (t += 1000));
  await g.saveSettings({ shop: 'Phone Corner (démo)', address: '12 rue du Marché', phone: '555 0100', currency: 'EUR', lang: 'fr' });
  const P = async (name: string, category: never, fits: string, cost: number, price: number, qty: number, minQty = 3, brand = '') => g.saveProduct({ name, category, stock: (category as string) === 'part' ? 'repair' : 'shop', brand, fits, barcode: await g.newBarcode(), cost, price, minQty, serial: false, supplier: '' }, undefined, qty);
  const p = [
    await P('Anti-choc transparent', 'antichoc' as never, 'iPhone 13 / 14', 3, 15, 40), await P('Anti-choc renforcé noir', 'antichoc' as never, 'Galaxy A54', 3.5, 17, 24), await P('Coque silicone', 'case' as never, 'iPhone 15', 2, 12, 30), await P('Étui portefeuille', 'case' as never, 'Redmi Note 13', 4, 19, 14),
    await P('Incassable verre trempé', 'glass' as never, 'iPhone 13 / 14', 0.8, 10, 60, 15), await P('Incassable 21D', 'glass' as never, 'Galaxy A54', 1, 10, 13, 10), await P('Chargeur rapide 25 W', 'accessory' as never, 'USB-C', 6, 20, 25), await P('Câble USB-C 1 m', 'accessory' as never, '', 1.5, 9, 45), await P('Écouteurs Bluetooth', 'accessory' as never, '', 11, 29, 9)];
  const scr = await P('Écran OLED iPhone 12', 'part' as never, 'iPhone 12', 48, 0, 5, 2), bat = await P('Batterie iPhone 11', 'part' as never, 'iPhone 11', 12, 0, 6, 2), port = await P('Connecteur de charge A54', 'part' as never, 'Galaxy A54', 6, 0, 3, 3);
  const phone = async (name: string, brand: string, price: number, us: [string, number, 'new' | 'used', string][]) => { const id = await g.saveProduct({ name, category: 'phone', stock: 'shop', brand, fits: '', barcode: '', cost: 0, price, minQty: 1, serial: true, supplier: '' }); for (const [b, cost, condition, note] of us) await g.addUnit(id, { imei: b, cost, price, condition, note }); return id; };
  await phone('iPhone 13 128 Go', 'Apple', 389, [['490154203237518', 290, 'used', 'Noir, batterie 88 %'], ['356938035643809', 300, 'used', 'Bleu, batterie 91 %']]);
  const gal = await phone('Galaxy A54 128 Go', 'Samsung', 299, [['352099001761481', 235, 'new', 'Noir'], ['353879234252633', 235, 'new', 'Violet']]);
  const C = (name: string, phone: string) => g.saveCustomer({ name, phone, note: '' }), c = [await C('Karim B.', '555 0112'), await C('Sofia L.', '555 0134'), await C('Nadia M.', '555 0156'), await C('Yanis T.', '555 0178')];
  const names = new Map((await db.products.toArray()).map((x) => [x.id, x]));
  const sell = (ls: [string, number][], extra = {}) => { const lines = ls.map(([i, q]) => ({ productId: i, qty: q, name: names.get(i)!.name, price: names.get(i)!.price })); return g.checkout({ lines, discount: 0, paid: lines.reduce((a, l) => a + l.qty * l.price, 0), method: 'cash', ...extra }); };
  const R = (o: object, dep = 0) => g.createRepair({ customerId: c[0], device: '', imei: '', issue: '', condition: '', notes: '', price: 0, extraCost: 0, warrantyDays: 90, ...o }, dep);
  for (let d = 13; d >= 0; d--) {
    t = d ? g.addDays(t0, -d) + 40e6 : Math.min(t0 + 36e6, real - 6e4);
    await sell([[p[d % 9], 1], [p[4], 1]]); if (d % 2) await sell([[p[(d + 3) % 9], 1], [p[7], 2]], { method: 'card' }); if (d % 3 === 0) await sell([[p[0], 2]]);
    if (d === 10) await g.addExpense({ date: t, category: 'bills', amount: 45, method: 'transfer', note: 'Internet' }); if (d === 5) await g.addExpense({ date: t, category: 'transport', amount: 12, method: 'cash', note: '' });
    if (d === 8) { const u = (await db.units.where('productId').equals(gal).first())!; await g.checkout({ lines: [{ productId: gal, unitId: u.id, imei: u.imei, name: names.get(gal)!.name, qty: 1, price: 299 }], discount: 0, paid: 150, method: 'cash', customerId: c[3] }); }
    if (d % 4 === 0) { const x = await R({ customerId: c[(d / 4) % 3], device: d % 8 ? 'iPhone 11' : 'iPhone 12', issue: d % 8 ? 'Batterie faible' : 'Écran cassé', price: d % 8 ? 45 : 119 }); await g.addPart(x, d % 8 ? bat : scr); await g.closeRepair(x, d % 8 ? 45 : 119, 'cash'); }
  }
  const a = await R({ customerId: c[1], device: 'Galaxy A54', issue: 'Ne charge plus', price: 49, dueAt: g.addDays(t0, 1) }, 10); await g.addPart(a, port); await g.updateRepair(a, { status: 'progress' });
  const b = await R({ customerId: c[2], device: 'iPhone 12', issue: 'Écran cassé', condition: 'Rayures au dos', price: 119 }, 40); await g.addPart(b, scr); await g.updateRepair(b, { status: 'ready' });
  await g.updateRepair(await R({ customerId: c[0], device: 'Redmi Note 13', issue: 'Haut-parleur', price: 35, dueAt: g.addDays(t0, 4) }), { status: 'waiting' });
  await R({ customerId: c[3], device: 'iPhone 15', issue: 'Tombé dans l’eau' });
  g.setClock(() => Date.now()); await g.saveSettings({ lastBackup: real });
}
