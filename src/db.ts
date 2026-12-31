import Dexie, { type EntityTable } from 'dexie';

export type Stock = 'shop' | 'repair';
export type Category = 'phone' | 'antichoc' | 'case' | 'glass' | 'accessory' | 'part' | 'other';
export type Method = 'cash' | 'card' | 'transfer';

export interface Product {
  id: string; name: string; category: Category; stock: Stock; brand: string; fits: string;
  barcode: string; cost: number; price: number; qty: number; minQty: number;
  /** true = every piece has its own IMEI (rows in `units`); qty then mirrors the in-stock units */
  serial: boolean; supplier: string; archived: 0 | 1; updatedAt: number;
}
export interface Unit {
  id: string; productId: string; imei: string; condition: 'new' | 'used'; note: string;
  cost: number; price: number; status: 'in' | 'sold' | 'out'; updatedAt: number;
}
export interface SaleItem {
  productId: string; unitId?: string; imei?: string; name: string; qty: number;
  price: number; cost: number;
  /** what the customer really pays for the line once the discount is spread */
  net: number; returnedQty: number;
}
export interface Sale {
  id: string; number: number; date: number; type: 'sale' | 'return'; refSaleId?: string;
  items: SaleItem[]; discount: number; total: number; cost: number;
  paid: number; returned: number; customerId?: string; updatedAt: number;
}
export type RepairStatus = 'received' | 'diagnosis' | 'waiting' | 'progress' | 'ready' | 'closed' | 'cancelled';
export interface RepairPart { productId: string; name: string; qty: number; cost: number }
export interface Repair {
  id: string; number: number; customerId: string; device: string; imei: string; issue: string;
  condition: string; notes: string; status: RepairStatus; parts: RepairPart[]; extraCost: number;
  price: number; paid: number; warrantyDays: number; dueAt?: number;
  createdAt: number; closedAt?: number; updatedAt: number;
}
export interface Payment {
  id: string; date: number; amount: number; method: Method; kind: 'sale' | 'repair'; refId: string; updatedAt: number;
}
export type ExpenseCat = 'rent' | 'salary' | 'bills' | 'transport' | 'other' | 'purchase' | 'withdrawal';
export interface Expense { id: string; date: number; category: ExpenseCat; amount: number; method: Method; note: string; updatedAt: number }
export interface Customer { id: string; name: string; phone: string; note: string; updatedAt: number }
export interface Movement { id: string; date: number; productId: string; delta: number; reason: string; ref: string }
export interface Settings {
  id: 'main'; shop: string; address: string; phone: string; currency: string; lang: 'fr' | 'en'; lastBackup: number;
}
export interface Counter { id: string; value: number }

export const db = new Dexie('phone-store') as Dexie & {
  products: EntityTable<Product, 'id'>; units: EntityTable<Unit, 'id'>; sales: EntityTable<Sale, 'id'>;
  repairs: EntityTable<Repair, 'id'>; payments: EntityTable<Payment, 'id'>; expenses: EntityTable<Expense, 'id'>;
  customers: EntityTable<Customer, 'id'>; movements: EntityTable<Movement, 'id'>;
  settings: EntityTable<Settings, 'id'>; counters: EntityTable<Counter, 'id'>;
};
db.version(1).stores({
  products: 'id, barcode, stock, category', units: 'id, productId, imei, status', sales: 'id, number, date, customerId, refSaleId',
  repairs: 'id, number, status, customerId, createdAt, closedAt', payments: 'id, date, refId', expenses: 'id, date',
  customers: 'id, phone', movements: 'id, productId, date', settings: 'id', counters: 'id',
});
