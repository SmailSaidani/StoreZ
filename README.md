# StoreZ

Stock, sales, repairs and money for a phone shop. French and English. Works fully offline; data stays in the device's own database.

```bash
npm install
npm run dev              # develop at http://localhost:5173
npm test                 # stock and money rules
npm run build            # installable PWA in dist/ (host on any static HTTPS server)
npm run desktop          # run the Electron version
npm run desktop:package  # build an installer for the system you run it on, in release/
```

The camera, offline mode and installing the PWA need HTTPS (or localhost).

## How the money is counted

- **Revenue** (chiffre d'affaires): sales on the day of sale, repairs on the day the ticket is closed.
- **Gross profit**: revenue minus the purchase cost of what was sold and the parts and other costs of the repairs.
- **Net profit** (bénéfice net): gross profit minus expenses (rent, salaries, bills...).
- Buying stock and owner withdrawals leave the till but do not lower profit. Stock is counted as a cost when it is sold.
- A customer return is a negative entry on the day of the return, so past days never change. Reopening a repair is different: it leaves the day it was closed until you close it again.
- Correcting a quantity or removing a phone (loss, theft) changes stock but is **not** deducted from profit; record an expense if you want it to be.
- Taxes (TVA) are not calculated.

## Barcodes

USB and Bluetooth scanners work on every page, provided they send Enter after the code (most do by default). Generated codes are valid EAN-13 with the in-store prefix 20.

## Data

One device = one database. Use Settings > Backup to keep a copy and to move data between the web and desktop versions, which do not share data. Records have globally unique ids and an `updatedAt` time, to make adding sync between devices easier later.

## Code

`src/logic.ts` holds every stock and money rule, `src/db.ts` the data model, `src/pages/` the screens, `electron/main.cjs` the desktop shell.
