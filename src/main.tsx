import { createRoot } from 'react-dom/client';
import '@fontsource-variable/archivo/index.css';
import './style.css';
import App from './App';
import { installKeyboardScanner } from './scan';

async function start() {
  if (import.meta.env.VITE_DEMO === '1') await (await import('./demo')).seed();
  // ask the browser not to evict the shop's data when disk space runs low
  else navigator.storage?.persist?.().catch(() => {});
  installKeyboardScanner();
  createRoot(document.getElementById('root')!).render(<App />);
}
start();
if (import.meta.env.PROD && import.meta.env.VITE_DEMO !== '1' && location.protocol.startsWith('http')) import('virtual:pwa-register').then((m) => m.registerSW({ immediate: false }));
