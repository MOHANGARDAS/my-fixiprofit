# Stock Verify

Offline-first PWA for **batch-level physical stock verification** (Tally stock in, JV out).

## Flow

```
Tally Stock Summary (xlsx/csv)  →  Settings → Tally Import
                                        ↓
                    Search code / batch / godown  →  item tap
                                        ↓
        Har batch line: batch + godown + qty  →  OK  ya  edit (physical)
                                        ↓
            Overall qty = Tally + saare batch deltas (short / excess)
                                        ↓
                    JV register (Date · Code · Batch · Qty · Godown) → Excel/CSV
```

## Kya hai isme

- **Tally import** — stock summary auto-detect, preview, replace/merge.
- **Search** — item code/naam, batch code (`mr061` = `MR-061`) aur godown; tap → seedha usi batch line par.
- **Batch verification** — per line matched/edit, extra physical line, undo, per-item balance.
- **JV register** — sirf differences, batch/godown/qty; Excel + CSV export.
- **Offline** — IndexedDB (Dexie); Google Drive JSON backup optional.
- **PWA** — installable, dark UI, Hinglish copy.

## Stack

React 19 · TypeScript · Vite · Tailwind · Dexie · ExcelJS · Framer Motion · vite-plugin-pwa

## Commands

```bash
npm install
npm run dev          # local
npm run build        # tsc + vite build
npm run test:parser  # parser regression checks
```

Deploy: `main` par merge = Vercel production deploy.

## Docs

- `docs/VERIFICATION-ROADMAP.md` — audit, findings, research aur phase-wise plan.
