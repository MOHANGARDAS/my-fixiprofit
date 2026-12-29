# Stock Verify — Deep Audit + Roadmap (batch-level verification)

Date: 2026-12-29 · Branch: `arena/0a35f2ce-my-fixiprofit` · Commit base: `022e0a5`
Scope: pura app (data layer, UI, PWA, backup, exports) — bahar se research (GST / Tally / stock-count SOP / browser storage) ke saath.

---

## 0. TL;DR — agar sirf 6 cheezein karni ho

| # | Kaam | Kyun (consequence agar nahi kiya) | Effort |
|---|------|-----------------------------------|--------|
| 1 | **Import se pehle confirmation + register ka auto-archive** | Abhi naya import aapki poori verification + JV register **bina warning delete** kar deta hai. GST me ye record 72 months rakhna padta hai (Section 36). | M (~4h) |
| 2 | **Batch/godown compare normalize karo** (case + extra spaces) | `MR-061` vs `mr-061` = app bolta "batch changed" → **jhoota JV row**. Warehouse me yahi sabse zyada hoga. | S (~30m) |
| 3 | **Negative qty block** (0 allowed, minus nahi) | Abhi `-5` save ho jata hai → physical stock negative → galat JV/accounting. | S (~20m) |
| 4 | **Audit trail (kaun, kab, kya, kyun)** + reason code | Revert/markAll se evidence mit jata hai. Auditor/GST officer poochega "kisne kiya, kyun likha". | L (~6h) |
| 5 | **JV me rate + value + reason + godown** | ITC reversal (Sec 17(5)(h)) **value** par hota hai, qty par nahi. Abhi CA ko rate manually jodna padta hai. | M (~2h) |
| 6 | **Backup reminder + `navigator.storage.persist()`** | iPhone/Safari 7 din tak app use na ho to IndexedDB **delete** kar deta hai. Backup bhi sirf tab chalta hai jab app 2 AM par khula ho. | M (~3h) |

Baaki 19 findings neeche. Sab evidence ke saath (code ya source).

---

## 1. Abhi kya solid hai (isko chhedna nahi)

- **Offline-first, zero server** — godown me network nahi hota; data Dexie/IndexedDB me, app PWA installable.
- **Batch-level model** sahi hai: `StockBatch` (Tally mirror) + `batchChecks` (physical) alag. Isi wajah se "overall = batch lines ka sum" rule clean lag raha hai.
- **`verifyMath.balanceOf()`** — overall qty kabhi independently edit nahi hoti; net short/excess derived hai. Ye accounting-logic ke hisaab se bilkul sahi direction hai.
- **Parser** par tests hain (`npm run test:parser`), merged-cell/flexible layout handle karta hai.
- **Design system** consistent (dark, tabular numbers) — shop-floor par padhne me aasan.

---

## 2. Code audit — verified findings

> Sab findings actual code/test se confirm kiye gaye hain (fake-indexeddb harness chala kar). Severity: 🔴 data/accounting galat · 🟠 kaam rukta hai · 🟡 polish.

### 🔴 F1. Case/space difference = jhoota "batch changed" JV
`verifyService.saveChanged()` string ko sirf `.trim()` karke compare karta hai.
**Test result:** Tally line `MR-061 @ W1-D9` par physical `mr-061 @ w1-d9` daala → `batchChanged=true, locationChanged=true, status=changed` → JV row ban gaya, jabki physical me kuch nahi badla.
**Consequence:** har typo/caps difference JV register me "shortage/transfer" ban jayega → accountant ke ledger me galat entry, ITC reversal ka galat blob.
**Fix:** compare `norm(code) = code.toUpperCase().replace(/\s+/g,' ').trim()`; display jo type kiya wahi; `qty` comparison epsilon already hai.
**Effort:** S (~30 min) + test.

### 🔴 F2. Negative physical qty accept hoti hai
`saveChanged` me `Number.isFinite()` check hai, sign ka nahi.
**Test result:** qty `-5` save ho gaya, JV row me `-5`.
**Consequence:** "shortage" ka sign ulta ho jata hai, overall calculations bakwaas, CA confuse.
**Fix:** `qty >= 0` enforce; `0` = "nahi mila" (valid, JV me jaata hai); negative par inline error.
**Effort:** S (~20 min).

### 🔴 F3. Import purani verification + JV **bina warning** mita deta hai
`importService.replaceAll()` aur `merge()` dono ke andar `db.batchChecks.clear()`.
**Consequence:**
- Godown me 3 ghante ka kaam, phir galti se "Merge" import → **sab zero**, koi undo nahi.
- GST: stock loss/write-off ka record **72 months** chahiye (CGST Sec 36). Abhi wo record import par delete ho jata hai.
**Fix (3 layer):**
1. Import se pehle dialog: *"Is device par 42 lines verified hain (3 JV). Import karne par ye delete ho jayengi — pehle JV export karna hai?"* → [Export & Import] / [Cancel].
2. `verifyArchives` table: snapshot (checks + item/batch names + import id) save karke clear karo; Settings → "Purane cycles" me restore/download.
3. Import History me har cycle ka `verifiedLines / jvRows` count.
**Effort:** M (~4h).

### 🟠 F4. Drive/JSON restore existing data par **fail** ho jata hai
`importAllData()` items ko `bulkAdd` karta hai bina clear kiye; `nameKey` unique index hai.
**Test result:** backup ke baad usi DB par restore → `BulkError / ConstraintError` → UI me generic "Restore fail hua". Yaani jis din data corrupt/khali hua, us din restore **kaam nahi karega** (jabki device par kuch data pada hua hai).
**Fix:** ek transaction me pehle clear, phir `put` with preserved ids (taaki `itemId`/`batchId` references toote na), error ka asli message dikhao, aur restore se pehle auto-backup.
**Note:** fresh device par restore chal jata hai (id sequence match), par ye luck hai — deleted items ke baad ids me gap = verified rows orphan.
**Effort:** M (~3h).

### 🟠 F5. Audit trail nahi hai
`revert()` row **delete** karta hai; `markAllMatched()` purani changed rows ko overwrite karta hai; kis user ne kya kiya, koi record nahi.
**Consequence:** (a) galat entry ka pata nahi chalta, (b) auditor "count control log" maangta hai (documented adjustment + approver), (c) GST officer poochhe to evidence nahi.
**Fix:** append-only `verifyLog` table (`event: matched|changed|revert|new-line|bulk-match|finalize`, old/new values, `actor`, `at`, `reason`). Revert = delete + log. JV finalize hone ke baad edit na ho (immutable).
**Effort:** L (~5-6h).

### 🟠 F6. JV me rate/value nahi — ITC reversal calculate nahi hota
Abhi JV: `Date | Code | Batch | New batch | Qty | Location | New location`.
GST me shortage ka **value** chahiye: `qty × rate` → ITC reverse (Dr Loss of stock / Cr ITC, GSTR-3B Table 4(B)).
**Consequence:** CA ko Excel me rate vlookup karna padta hai; galti ka chance.
**Fix:** batch ka `rate` (fallback item rate) jodkar `Rate`, `Value` columns + total value; `Reason` column.
**Effort:** M (~2h).

### 🟠 F7. "JV" ka naam vs Tally ka reality
Tally me batch-wise difference **Journal Voucher (F7) se nahi** hota:
- **Physical Stock voucher (Ctrl+F7)** — item + godown + batch + counted qty (Tally khud difference nikalta hai).
- **Stock Journal (Alt+F7)** — shortage/excess ko rate-value ke saath, source/destination wise.
- **Journal Voucher (F7)** — sirf ledger (accounting) entry, value-based (e.g. Loss of stock Dr / ITC Cr).
**Consequence:** aap jo "JV register" bhejte ho wo *physical count sheet* jaisa hai; accountant use Tally me Ctrl+F7 se daalta hai — par usme **rate nahi** hota, to value wali entry alag karni padti hai.
**Fix:** 3 export flavours (ek hi register se):
1. **Physical Stock sheet** (Item, Godown, Batch, Physical Qty) → Tally Ctrl+F7 me seedha type.
2. **Shortage/Excess valued** (Item, Batch, Godown, Qty, Rate, Value, Reason, Date) → Stock Journal + JV.
3. (optional, phase-2) **Tally XML** — import se seedha vouchers ban jayein.
**Effort:** M–L (flavours 1-2: ~4h; XML: +8h).

### 🟠 F8. Transfer vs loss ka farak app nahi batata
Aapka rule: ek jagah −2, dusri jagah +2 → overall balanced. Accounting me ye **godown/batch transfer (misplacement)** hai, **loss nahi** — isliye ITC reversal bhi nahi. Par JV register me dono lines alag-alag dikhti hain, aur CA use "shortage" samajh sakta hai.
**Fix:** per item, agar net = 0 → lines ko `possible transfer pair` chip + reason auto `transfer`; net ≠ 0 → `shortage/excess` + value.
**Effort:** M (~3h).
> Source: "Do not net off a shortage against an excess" — different items ke beech netting galat hai; same item ka godown-shift different case hai. Hamara per-item net theek hai.

### 🟠 F9. Register "finalize/lock" nahi hota; date har line par "aaj"
- Koi verification session nahi: har row ka `date` = save karne ka din. Mahine ka stock-taking ek hi date par close karna hota hai (period/cut-off matter karta hai).
- Finalize ke baad edit koi rok nahi sakta — audit ke liye "frozen register" chahiye.
**Fix:** "Verification cycle" (date + label) → sab rows usi date par; `Finalize & lock` → edits band, export + archive.
**Effort:** L (~5-6h).

### 🟠 F10. Kaun verify kar raha hai — pata nahi
Best practice: count teams, counter + recorder, supervisor approval, segregation of duties. App me koi `operator` field nahi.
**Fix:** Settings me "Operators" (naam list) + chaalu operator chip; har check par `by` save; finalize par optional PIN.
**Effort:** M (~3h).

### 🟠 F11. Godown-wise kaam karne ka koi tareeka nahi
Counter ko zone milta hai (W1-D9), par app me: pending list nahi, godown filter wali worklist nahi, print sheet nahi, per-godown progress nahi.
**Fix:**
- `Verify → godown tap` → us godown ke saare item+batch lines, "pending only" default.
- **Print/PDF count sheet** (godown, item, batch, qty blank column) — blind counting ke liye.
- Progress: godown-wise `verified/total lines`.
**Effort:** L (~5h).

### 🟡 F12. Blind count ka option nahi
Har jagah Tally qty dikhti hai → counter "expected" dekh kar likh deta hai (anchoring bias). Auditor isko weak control maanta hai.
**Fix:** optional "Blind mode": physical qty input pehle, Tally qty save ke baad reveal.
**Effort:** M (~2h).

### 🟡 F13. Scale: poora table memory me load hota hai
`useItems()` = `db.items.toArray()` + JS filter; `useAllBatches()` = poora `stockBatches`. Har keystroke par re-run.
Aaj 300 items / ~1,000 batches theek hai. 5,000 items / 20,000+ batches par mid-range Android par search lag karega.
**Fix:** 150ms debounce, results 50 tak limit, `nameKey` par `startsWith` index query, batch search ke liye lowercase lookup column (Dexie me `multiEntry`/compound index), Home par `count()` use karo (toArray nahi).
**Effort:** M (~4h).

### 🟠 F14. Data loss risk (browser level) — sabse under-rated
- **Safari/iOS:** non-installed origin ka IndexedDB **7 din** ke no-interaction par delete (WebKit policy).
- **Chromium:** storage pressure par LRU eviction; `navigator.storage.persist()` kabhi call hi nahi hota.
- Backup: `setTimeout` 2 AM par — **app band tha to backup skip**, aur reminder koi nahi.
**Fix:**
1. Pehle save par `navigator.storage.persist()` (+ status Settings me "Is device par data safe hai?").
2. "Home screen par install karo" prompt (iOS/Android) — install hone se persistence milti hai.
3. Backup nudge: `last_sync > 24h` → Home par amber bar "Backup pending".
4. App khulne par agar 24h+ purana sync → background backup.
**Effort:** M (~3h).

### 🟡 F15. PWA `autoUpdate` + lazy routes = "chunk load failed"
`registerType: 'autoUpdate'` + har page `lazy()` → deploy ke waqt jo phone app khol kar kaam kar raha hai, uske lazy chunk ka naam badal jata hai → "Failed to fetch dynamically imported module" (safed screen).
**Fix:** `registerType: 'prompt'` + "Naya version ready — reload karein" banner; reload ke waqt unsaved draft warn.
**Effort:** S–M (~2h).

### 🟠 F16. Koi CI/test nahi
`.github/workflows` nahi hai; `verifyService`, `verifyMath`, normalize, restore — inke liye ek bhi test nahi. Merge se pehle sirf manual `npm run build`.
**Fix:** Vitest + `fake-indexeddb`; CI: `tsc --noEmit` + tests + build on every PR; parser test bhi CI me.
**Effort:** M (~4-6h, ek baar).

### 🟡 F17. JV columns / item identity
`code` me item ka **naam** jata hai. Tally me stock item ka naam exact hona chahiye; HSN/part code chahiye to alag column. Godown column sirf "from" me hai.
**Fix:** columns: `Date | Item name | Code/HSN | Batch | New batch | Qty | Rate | Value | Location | New location | Reason | By`. Aapke diye order ko pehle rakho, extra columns baad me.
**Effort:** S (~2h).

### 🟡 F18. Extra physical line ka duplicate guard nahi
Same batch+godown ka extra line 2 baar add ho sakta hai (double count) — ya jo Tally line already hai usi batch+godown ki extra line.
**Fix:** add karte waqt check + warning ("is batch/godown ki line pehle se hai").
**Effort:** S (~1h).

### 🟡 F19. Items page ka status purani count-session se aata hai
`Items` me "not counted / verified" abhi bhi `lastCountedAt` (purana count feature) se — naye batch verification se nahi. Isliye home par "verified 12" aur Items par "not counted" ek saath dikh sakta hai.
**Fix:** status `batchChecks` se: `verified / pending / short`.
**Effort:** S (~2h).

### 🟡 F20. Legacy "Count Session" feature ab orphan hai
Nav se hata, Home se hata; ab sirf Settings se khulta hai. Do parallel systems (count vs verification) confuse karte hain.
**Decision chahiye:** (a) hata do (code delete), (b) "quick count" ke roop me rakho (item-level, verification ke bina).
**Effort:** decision + S/M.

### 🟡 F21. Evidence pack nahi (auditor ko dene ke liye)
Auditor chahata hai: signed count sheet, variance list, reason, approver, summary reconciliation.
**Fix:** "Cycle report" PDF/ZIP: summary (item-wise tally/physical/short/excess/value) + JV register + log.
**Effort:** L (~4-6h, PDF lib).

### 🟡 F22. Security headers nahi
`vercel.json` me CSP/X-Frame-Options nahi. Drive token `localStorage` me (XSS surface chhota hai kyunki user input render nahi hota, par headers sasta upgrade hain).
**Effort:** S (~1h).

### 🟡 F23. Unit/decimal handling
`SHT` vs `PCS` vs `KG` — comparison epsilon `0.0001` hai, display round. KG (3 decimal) me `0.001` differences JV me aa sakte hain. Policy chahiye: unit-wise tolerance (e.g. KG par 0.05 tak ignore).

---

## 3. Bahar ki research — jo app ke design ko badal deta hai

### 3.1 Stock count SOP (audit standard)
- **Blind counting** — counter ko book qty na dikhe (anchoring bias), warna "shortage" chhup jata hai.
- **Two-person team** (ek count, ek record) + high-value items ka **blind recount**.
- **Variance threshold**: value/ABC ke hisaab se tolerance; threshold se upar **recount + root cause + approval**.
- **Har adjustment par**: date, counter, location, system qty, physical qty, variance, **reason code**, approver — yahi "count control log" auditor mangta hai.
- **Godown/location-wise count**, ek hi disha me walk, "location counted" mark.
👉 App missing: operator, reason, approval, recount flag, blind mode, zone-wise sheet, log.

### 3.2 GST (India) — shortage ka legal side
- **Rule 56(2) CGST**: stock account me opening/receipt/supply ke saath **"goods lost, stolen, destroyed, written off"** ka record rakhna **compulsory** hai. Aapka JV register hi wo record hai.
- **Section 17(5)(h)**: aise goods par liya gaya **ITC reverse** karna padta hai → GSTR-3B **Table 4(B)**. Entry: `Dr Loss of stock / Cr ITC`. Value chahiye ⇒ **rate mandatory**.
- **Unbilled sale ≠ loss**: agar shortage actually bina bill ki sale hai to write-off galat hai (revenue + output tax).
- **Shortage vs excess ko net nahi karna** (different items) — per item net theek hai.
- **Section 36**: records **72 months** (annual return ki due date se) rakhna hai → import par register delete karna compliance risk hai.
👉 App missing: rate/value, reason code, ITC-reversal hint, archive + retention, "shortage vs sale" guidance text.

### 3.3 Tally me entry kaise hoti hai (aapka JV register kahan jata hai)
- **Physical Stock voucher — Ctrl+F7**: item + godown + batch + counted qty. Tally khud difference nikaalta hai. Full count ke liye best.
- **Stock Journal — Alt+F7**: shortage/excess rate-value ke saath (source/destination), loss explain karne ke liye best.
- **Journal Voucher — F7**: sirf ledger entry (value), stock item nahi.
👉 Isliye: (a) physical qty sheet + (b) valued shortage/excess sheet — dono chahiye, warna CA ko manual kaam.

### 3.4 Browser storage durability
- IndexedDB default **best-effort** — storage pressure par browser poora origin delete kar sakta hai (LRU).
- `navigator.storage.persist()` = eviction se bachav (Chromium engagement/installed hone par grant; iOS me gesture + installed).
- **Safari: 7 din** no-interaction par script storage delete (installed PWA exempt).
👉 "Data sirf is device par hai" — isko accept karke safeguards chahiye (persist + install + backup nudge + export).

### 3.5 Multi-device / multi-user
Aaj: har phone ka apna DB. Do log verify karein to **do alag registers**, koi merge nahi. Backup Drive par daily (shayad) jata hai par merge nahi hota — restore = overwrite.
Options (cost ke saath):
| Option | Kya deta hai | Cost | Effort |
|---|---|---|---|
| **Dexie Cloud** | same Dexie DB par real-time sync + auth (email OTP) | **free: 3 production users / 100 MB**; €3/mo per 25 seats | M (~1 day) |
| Supabase + custom local-first layer | poora control | free tier (project 1 week idle par pause) | L (3-5 days) |
| "Export/Import cycle" jugad | 2 phones, manual merge | 0 | S (~3h) |

👉 2-3 phone wale shop ke liye **Dexie Cloud free tier** simplest + cheapest hai (already Dexie use kar rahe ho).

---

## 4. Roadmap (mera recommended order)

### Phase 0 — Correctness + data safety (1–2 din) ← ye pehle
1. F1 normalize compare · F2 negative block · F18 duplicate guard *(~1h total)*
2. F3 import warning + auto-archive + export-first *(4h)*
3. F4 restore fix *(3h)*
4. F14 persist + install prompt + backup nudge *(3h)*
5. F16 minimal vitest suite (normalize/balance/JV/restore) *(4h)*

**Result:** koi jhoota JV nahi, koi accidental data loss nahi, restore kaam karta hai.

### Phase 1 — Accountant-ready register (1 din)
6. F6 rate/value/reason columns *(2h)*
7. F7 export flavours: Physical Stock sheet + Valued shortage/excess *(4h)*
8. F8 transfer detection + reason auto *(3h)*
9. F9 cycle date + Finalize & lock *(5h, agar 1 din me na ho to agle phase)*

### Phase 2 — Counter workflow (1 din)
10. F11 godown-wise worklist + pending-only + printable count sheet *(5h)*
11. F10 operator name + `by` *(2h)*
12. F12 blind mode *(2h)*
13. F19 Items page verification status *(2h)*

### Phase 3 — Team/scale (1–2 din)
14. Dexie Cloud (agar 2+ phone/2+ log) *(1 day)*
15. F13 search scale (debounce/index/limit) *(4h)*
16. F5 audit log + immutability *(6h)*

### Phase 4 — Evidence & polish
17. F21 Cycle report PDF/ZIP *(5h)*
18. F15 update banner *(2h)* · F17 columns *(2h)* · F22 headers *(1h)* · F20 legacy count decision

---

## 5. Aapke decision chahiye (defaults ke saath)

| # | Sawal | Mera default |
|---|---|---|
| 1 | Kitne phone/log verify karenge? | 1–2 phone ⇒ local; 3+ ⇒ Dexie Cloud free (3 users) |
| 2 | JV kisko dena hai — CA ko file, ya aap Tally me entry karte ho? | dono: physical sheet + valued sheet |
| 3 | Shortage write-off karte ho (ITC reverse) ya sirf record? | rate/value column add, aap decide karo |
| 4 | Verification cycle ki ek date + "finalize/lock" chahiye? | haan |
| 5 | Staff ko Tally qty dikhe ya blind count? | option (default dikhe, blind toggle) |
| 6 | Purana "Count Session" feature rakhein ya hatayein? | hata do (verification replace kar chuka hai) |

---

## 6. Jo main abhi *nahi* karunga (non-goals)
- Tally ke andar automatic push (Tally XML import tak hi).
- MRP/expiry management, purchase/sales, invoicing — ye inventory app hai, ERP nahi.
- Multi-company / multi-firm data separation.
- Real-time chat/notifications.

---

## 7. Sources
- Stock count SOP: HBK (year-end physical inventory best practices), CPCON (cycle count SOP), Redbeam (physical inventory count), Cleverence (audit checklist) — blind count, two-person teams, recount, reason codes, count control log.
- GST: Rule 56(2) + Sec 17(5)(h) + Sec 36 (72 months); ITC reversal entry & GSTR-3B Table 4(B); "do not net off shortage against excess"; unbilled-sale caveat.
- Tally: TallyHelp "Inventory entries", "Physical Stock" (Ctrl+F7); Stock Journal (Alt+F7) vs Journal Voucher (F7).
- Browser storage: MDN "Storage quotas and eviction criteria"; OpenPWA StorageManager.persist(); progressivewebapps.com storage/eviction notes (Safari 7-day rule).
- Sync: Dexie Cloud pricing page (free 3 production users / 100 MB; €3/mo per 25 seats); Supabase pricing 2026 (free tier pause behaviour).
