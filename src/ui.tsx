import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal, flushSync } from 'react-dom';
import JsBarcode from 'jsbarcode';
import { X } from 'lucide-react';
import { L, methodName, methods } from './i18n';
import { isEan13 } from './logic';
import { useScan } from './scan';
import type { Method } from './db';

export const DEMO = import.meta.env.VITE_DEMO === '1';

export function Modal({ title, onClose, children, wide, onScan }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; onScan?: (c: string) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useScan(onScan ?? (() => {}));
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  // a portal keeps a dialog's form out of the form behind it; React still bubbles submit through it, so stop that here
  return createPortal(<dialog ref={ref} className={wide ? 'wide' : ''} aria-label={title} onSubmit={(e) => e.stopPropagation()} onCancel={(e) => { e.preventDefault(); if (e.target === e.currentTarget) onClose(); }}>
    <header><h2>{title}</h2><button type="button" className="btn icon ghost" onClick={onClose} aria-label={L('Fermer', 'Close')}><X size={20} /></button></header>
    <div className="body">{children}</div>
  </dialog>, document.body);
}
export const Field = ({ label, children, hint, span }: { label: string; children: ReactNode; hint?: ReactNode; span?: boolean }) =>
  <label className={span ? 'field span' : 'field'}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;

/** Number field that keeps what is typed and accepts a comma as the decimal sign. */
export function Num({ value, onChange, int, ...p }: { value: number; onChange: (n: number) => void; int?: boolean; id?: string; 'aria-label'?: string; autoFocus?: boolean }) {
  const [s, setS] = useState(value ? String(value) : '');
  const parse = (t: string) => { const n = Number(t.replace(',', '.')); return t.trim() && Number.isFinite(n) ? n : 0; };
  const ref = useRef<HTMLInputElement>(null);
  // while someone is typing, a slower save echoing back must not overwrite the newer digits
  useEffect(() => { if (parse(s) !== value && document.activeElement !== ref.current) setS(value ? String(value) : ''); }, [value]);
  return <input {...p} ref={ref} type="text" inputMode={int ? 'numeric' : 'decimal'} placeholder="0" value={s} onFocus={(e) => e.target.select()}
    onChange={(e) => { const t = e.target.value; if ((int ? /^\d*$/ : /^\d*[.,]?\d*$/).test(t)) { setS(t); onChange(parse(t)); } }} />;
}
export const MethodPick = ({ value, onChange }: { value: Method; onChange: (m: Method) => void }) =>
  <div className="seg" role="group" aria-label={L('Mode de paiement', 'Payment method')}>{methods.map((m) => <button key={m} type="button" aria-pressed={m === value} onClick={() => onChange(m)}>{methodName(m)}</button>)}</div>;

/** Runs an action once at a time and shows its error next to the button. */
export function useAction() {
  const [err, setErr] = useState(''), busy = useRef(false);
  const run = (f: () => Promise<unknown>) => async (e?: FormEvent | { preventDefault?: () => void }) => {
    e?.preventDefault?.();
    if (busy.current) return;
    busy.current = true; setErr('');
    try { await f(); } catch (x) { setErr((x as Error).message); } finally { busy.current = false; }
  };
  return { run, error: err ? <p className="error" role="alert">{err}</p> : null };
}
/** Destructive buttons ask for a second press instead of opening another dialog. */
export function Confirm({ children, ask, onYes }: { children: ReactNode; ask: string; onYes: () => void }) {
  const [on, set] = useState(false);
  useEffect(() => { if (on) { const t = setTimeout(() => set(false), 5000); return () => clearTimeout(t); } }, [on]);
  return <button type="button" className={on ? 'btn danger solid' : 'btn danger'} onClick={() => { if (on) { set(false); onYes(); } else set(true); }}>{on ? ask : children}</button>;
}
let say: (m: string) => void = () => {};
export const toast = (m: string) => say(m);
export function Toasts() {
  const [m, set] = useState<{ t: string; n: number } | null>(null);
  say = (t) => set({ t, n: Math.random() });
  useEffect(() => { if (m) { const t = setTimeout(() => set(null), 3500); return () => clearTimeout(t); } }, [m]);
  return <div className="toast" role="status">{m && <span>{m.t}</span>}</div>;
}
export function Barcode({ code, height = 44 }: { code: string; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    try { JsBarcode(ref.current!, code, { format: isEan13(code) ? 'EAN13' : 'CODE128', height, width: 2, fontSize: 15, margin: 6, background: '#fff', lineColor: '#000' }); } catch { /* characters CODE128 cannot hold */ }
  }, [code, height]);
  return <svg ref={ref} className="barcode" role="img" aria-label={code} />;
}
/** Renders into a print-only layer, prints, then clears it. */
export function print(node: ReactNode, page: string) {
  if (DEMO) return toast(L("L'impression fonctionne dans l'app installée, pas dans cet aperçu", 'Printing works in the installed app, not in this preview'));
  const el = document.createElement('div'); el.id = 'print';
  const css = document.createElement('style'); css.textContent = `@page{${page}}`;
  document.body.append(el); document.head.append(css);
  const root = createRoot(el); flushSync(() => root.render(node));
  setTimeout(() => { window.print(); root.unmount(); el.remove(); css.remove(); }, 80);
}
export function download(name: string, text: string, type: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
/** Case- and accent-insensitive search on every word. */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const match = (q: string, ...f: (string | number | undefined)[]) => { const h = fold(f.join(' ')); return fold(q).split(/\s+/).every((w) => h.includes(w)); };
