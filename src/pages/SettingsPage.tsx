import { useState } from 'react';
import type { Settings } from '../db';
import { L, dateTime } from '../i18n';
import { exportAll, importAll, now, saveSettings } from '../logic';
import { Confirm, DEMO, Field, download, toast, useAction } from '../ui';

export const currencies = ['EUR', 'MAD', 'DZD', 'TND', 'XOF', 'XAF', 'CHF', 'CAD', 'USD', 'GBP'];
export function ShopForm({ s, button }: { s: Partial<Settings>; button: string }) {
  const [f, setF] = useState({ shop: s.shop ?? '', address: s.address ?? '', phone: s.phone ?? '', currency: s.currency ?? 'EUR', lang: s.lang ?? 'fr' as const }), { run, error } = useAction();
  return <form className="grid" onSubmit={run(async () => { await saveSettings({ ...f, shop: f.shop.trim() }); toast(L('Enregistré', 'Saved')); })}>
    <Field label={L('Langue', 'Language')}><select value={f.lang} onChange={(e) => setF({ ...f, lang: e.target.value as 'fr' })}><option value="fr">Français</option><option value="en">English</option></select></Field>
    <Field label={L('Devise', 'Currency')}><select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></Field>
    <Field label={L('Nom du magasin', 'Shop name')} span><input required value={f.shop} onChange={(e) => setF({ ...f, shop: e.target.value })} /></Field>
    <Field label={L('Adresse (sur les reçus)', 'Address (on receipts)')} span><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
    <Field label={L('Téléphone', 'Phone')} span><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>{error}
    <footer className="span"><button className="btn primary">{button}</button></footer></form>;
}
export default function SettingsPage({ s }: { s: Settings }) {
  const [file, setFile] = useState<File>(), { run, error } = useAction();
  return <><div className="head"><h1>{L('Réglages', 'Settings')}</h1></div><div className="cols2"><section><h2>{L('Magasin', 'Shop')}</h2><ShopForm s={s} button={L('Enregistrer', 'Save')} /></section>
    <section><h2>{L('Sauvegarde', 'Backup')}</h2><p>{L('Tout est enregistré sur cet appareil, sans internet. Gardez une copie ailleurs : clé USB, e-mail ou cloud.', 'Everything is stored on this device, with no internet needed. Keep a copy elsewhere: USB stick, email or cloud.')}</p>
      <p className="muted">{s.lastBackup ? `${L('Dernière sauvegarde', 'Last backup')} : ${dateTime(s.lastBackup)}` : L('Aucune sauvegarde pour le moment.', 'No backup yet.')}</p>
      {DEMO ? <p className="notice">{L("La sauvegarde est désactivée dans cet aperçu.", 'Backup is turned off in this preview.')}</p> : <button className="btn primary" onClick={run(async () => { const t = await exportAll(); const d = new Date(now()); download(`magasin-${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}.json`, t, 'application/json'); await saveSettings({ lastBackup: now() }); })}>{L('Télécharger une sauvegarde', 'Download a backup')}</button>}
      <h3>{L('Restaurer', 'Restore')}</h3><p>{L("Remplace toutes les données actuelles. C'est aussi ainsi que l'on passe de la version web à la version bureau.", 'Replaces all current data. This is also how you move from the web version to the desktop version.')}</p>
      <input type="file" accept="application/json,.json" onChange={(e) => setFile(e.target.files?.[0])} aria-label={L('Fichier de sauvegarde', 'Backup file')} />
      {file && <Confirm ask={L('Confirmer : tout remplacer', 'Confirm: replace everything')} onYes={run(async () => { await importAll(await file.text()); setFile(undefined); toast(L('Données restaurées', 'Data restored')); })}>{L('Restaurer ce fichier', 'Restore this file')}</Confirm>}{error}</section></div></>;
}
