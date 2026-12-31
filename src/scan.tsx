import { useEffect, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { L } from './i18n';
import { Modal } from './ui';

type Handler = (code: string) => void;
const stack: { current: Handler }[] = [];
export const emitScan = (code: string) => stack.at(-1)?.current(code);
/** The most recently mounted handler receives scans, so an open dialog wins over the page behind it. */
export function useScan(fn: Handler) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => { stack.push(ref); return () => { stack.splice(stack.indexOf(ref), 1); }; }, []);
}
type Field = HTMLInputElement | HTMLTextAreaElement;
function setField(el: Field, v: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
/**
 * USB / Bluetooth scanners type like a very fast keyboard and finish with Enter.
 * Digits are read from the physical key, so an AZERTY layout does not turn them into &é"'(.
 */
export function installKeyboardScanner() {
  let buf = '', last = 0, field: Field | null = null, before = '';
  window.addEventListener('keydown', (e) => {
    if (['Shift', 'CapsLock', 'AltGraph'].includes(e.key)) return;
    if (e.key === 'Enter' && buf.length >= 6 && e.timeStamp - last < 100) {
      e.preventDefault(); e.stopPropagation();
      const code = buf; buf = '';
      if (field?.dataset.scan !== undefined) return setField(field, code);
      if (field) setField(field, before);
      return emitScan(code);
    }
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
    const ch = e.ctrlKey || e.metaKey || e.altKey ? '' : digit ?? (e.key.length === 1 ? e.key : '');
    if (!ch) { buf = ''; return; }
    if (!buf || e.timeStamp - last > 60) {
      buf = '';
      const a = document.activeElement;
      field = a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement ? a : null;
      before = field?.value ?? '';
    }
    buf += ch; last = e.timeStamp;
  }, true);
}
/** Camera scan. Without onCode, the result goes wherever a USB scan would. */
export function ScanButton({ onCode, label }: { onCode?: Handler; label?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={label ? 'btn' : 'btn icon'} onClick={() => setOpen(true)} aria-label={L('Scanner avec la caméra', 'Scan with the camera')}><ScanLine size={18} />{label}</button>
    {open && <Camera onClose={() => setOpen(false)} onCode={(c) => { setOpen(false); setTimeout(() => (onCode ?? emitScan)(c)); }} />}
  </>;
}
function Camera({ onClose, onCode }: { onClose: () => void; onCode: Handler }) {
  const video = useRef<HTMLVideoElement>(null), [err, setErr] = useState('');
  useEffect(() => {
    let gone = false, stop = () => {};
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        if (gone) return;
        const c = await new BrowserMultiFormatReader().decodeFromConstraints({ video: { facingMode: 'environment' } }, video.current!, (res, _e, ctl) => {
          if (res && !gone) { gone = true; ctl.stop(); navigator.vibrate?.(60); onCode(res.getText()); }
        });
        stop = () => c.stop(); if (gone) stop();
      } catch { setErr(L("Caméra indisponible. Autorisez l'accès, ou utilisez un lecteur USB.", 'Camera unavailable. Allow access, or use a USB scanner.')); }
    })();
    return () => { gone = true; stop(); };
  }, []);
  return <Modal title={L('Scanner un code', 'Scan a code')} onClose={onClose}>
    {err ? <p className="error" role="alert">{err}</p> : <div className="cam"><video ref={video} muted playsInline /><i /></div>}
    <p className="muted">{L('Placez le code-barres sur la ligne.', 'Line the barcode up with the bar.')}</p>
  </Modal>;
}
