# Gym Manager: Audit Report and Role-Based Login

## 0. Read this first

1. **Revoke your Telegram bot token now.** The `.env` file inside the zip you sent contains what looks like a live bot token. Anyone who received that zip can send messages as your bot. In Telegram open **@BotFather → `/revoke`**, create a new token, and put it only in your own `.env`. My output zip contains **no** `.env` and **no** `gym.db`.
2. Your existing database still holds **sample values** for GSTIN (`29AAAC12345Z1Z8`), UPI ID and turnstile IP. The new receipt prints GST lines whenever a GSTIN is set, so open **Settings** and replace or clear them before printing receipts for customers.
3. Add the two password lines to your `.env` (section 4) before first start. If you skip it, random passwords are printed once in the console.
4. **This version contains no sample data.** A new database is completely empty (no demo plans, members, payments, club name, GSTIN or UPI). Create your plans in *Membership Plans* and set your club details in *Settings* first; then every figure and graph is calculated from what you enter. (If you keep using your existing `gym.db`, its stored values, including the sample GSTIN/UPI mentioned above, are kept as they are.)

---

## 1. Assumptions (stated before changes, as requested)

| Topic | What I assumed / decided |
|---|---|
| **"Finance tab"** | The app has no tab literally called Finance. I defined it as the **Payments** tab and the **Reports** tab, plus every other place money appears: revenue KPI, revenue chart and recent-payments list on Overview, member **lifetime value** (LTV), refunds, and the backup export (it contains all payments). All of it is Owner-only. |
| Recording a payment | Front-desk work, so Employees **can** record payments, renew and enrol (the receipt they print is theirs). They cannot *list* the ledger, refund, or see totals. |
| Plans and club settings | Not daily operations and they control money (a changed UPI ID would redirect customer payments). I made **editing plans/prices and club settings Owner-only**; Employees see them read-only. This is one word per route in `ROUTES` (`server.py`) if you disagree. |
| Change Password | The Owner changes **their own** password. I also added an optional switch to reset the **Employee** password (needs the Owner's current password) because otherwise a departing employee's password could only be changed from the command line. |
| Passwords in `.env` | Treated as *initial* values only: hashed into the database on first start and ignored afterwards. |
| Stack | Python 3.12 / Node 22 in my sandbox. Your zip contains a Windows venv (Python 3.14); I did not run on Windows. Hashing uses only the standard library, so it is portable. |

---

## 2. Bugs found and fixed

Severity: **C** critical, **H** high, **M** medium, **L** low.

### 2.1 Security

| # | Sev | What was wrong | Fix |
|---|---|---|---|
| S1 | C | Live Telegram bot token committed in `.env` in the delivered zip. | Revoke (above). `.env` excluded, `.gitignore` added, `.env.example` rewritten. |
| S2 | C | **No authentication on any API route.** Anyone who could reach port 8000 could read all members and payments, issue refunds, delete members and spam your Telegram bot. | Every route now requires a session; roles enforced server-side (section 3). |
| S3 | H | `Access-Control-Allow-Origin: *`: any website open in a browser could call the local API. | Removed. The UI is same-origin. Optional `CORS_ORIGINS` allow-list. |
| S4 | H | Network-error text includes the full Telegram URL, **i.e. the token**, and was returned to the browser and logged. | Token redacted from logs; generic message sent to the UI. |
| S5 | M | Server returned raw exception text on 500. | Logged server-side; client gets "Internal server error." |
| S6 | M | Static-file traversal guard used `startswith` (bypassable with a sibling folder prefix). | `Path.is_relative_to`. Tested with `..%2f`, `%2e%2e`, etc. |
| S7 | H | Client decided money data: receipt id, date, time, `status`, `ltv`. A crafted request could mint a `REFUNDED` row, backdate, or inflate LTV. | Server assigns id/date/time/status and derives LTV. Ignored if sent. |
| S8 | M | `/api/notifications/send` (receipt) formatted a **client-supplied** payment, so receipts could be forged; a missing key gave a 500. | Looks the payment up by id in the database; 404 otherwise. |
| S9 | M | `PUT /api/settings` stored any key and any type. | Whitelist with type and length checks. |
| S10 | L | `/api/health` exposed the database path and Telegram state. | Returns `{"ok": true}` only. |
| S11 | M | CSV exports were not quoted (a name with `"` corrupts the file) and allowed **formula injection** (`=HYPERLINK(...)` as a member name). | `utils/csv.ts`: quote every cell, neutralise leading `= + - @`. |
| S12 | M | Invalid or huge `Content-Length`, non-object JSON, slow connections could crash handlers or hang threads. | 400/413 handling, 1 MB cap, 30 s socket timeout. |
| S13 | L | No security headers. | `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `no-store` on API. |

### 2.2 Data integrity

| # | Sev | What was wrong | Fix |
|---|---|---|---|
| D1 | **C** | `payments.member_id` was `ON DELETE CASCADE`: **deleting a member silently erased their entire payment history.** | Foreign key removed (names/phones are already snapshotted on each row). Automatic migration of existing databases, with a timestamped `.bak` copy first. Verified on a copy of your real `gym.db`. |
| D2 | H | Enrolling/renewing/paying were separate commits (member, then payment, then LTV). A failure in between left money and LTV out of sync. | Each flow is now one transaction. |
| D3 | H | Receipt numbers were random 3-digit numbers generated in the browser: collisions caused unhandled `IntegrityError` → 500. | Sequential `REC-<year>-<n>` assigned under a write lock; 10 simultaneous payments tested. |
| D4 | H | Refund did not reduce LTV, could be repeated, and **overwrote** the original note. | Reduces LTV once, returns 409 on repeat, appends to the note. |
| D5 | H | Amounts: negative/zero/decimal accepted; `Number(amount) \|\| 1500` silently turned bad input into ₹1500; `min="100"` blocked small dues. | Validated server and client: whole rupees, > 0, capped. |
| D6 | M | Renewal with no/old expiry silently succeeded (defaulted to the *current* expiry, still charged). | Requires a future expiry date. |
| D7 | **H** | **CLI "update member" rebuilt the record with defaults**, resetting plan, LTV, renewals, notes, address, RFID. | `dataclasses.replace` keeps untouched fields. |
| D8 | M | Concurrent writers (web threads + scheduler) could hit "database is locked". | 15 s busy timeout, WAL mode, indexes. |
| D9 | L | `bool("false")` is `True` (VIP flag); LIKE search treated `%`/`_` as wildcards. | Strict boolean parsing; wildcards escaped. |
| D10 | M | Plans saved unvalidated (NaN/negative price, duplicate ids); subscriber counts were invented (`activeSubscribers: 1`). | Validated; counts computed from real members. |
| D11 | M | Typing in a plan's "+ Add perk" box put that plan into **price-edit mode with a stale price**; Save could write the wrong price. | Separate perk state. |

### 2.3 Crashes and logic errors

| # | Sev | What was wrong | Fix |
|---|---|---|---|
| C1 | **C** | `OverviewView` used an undefined variable `plans` → `ReferenceError` on the **default landing tab**, blanking the whole app (no error boundary). | Removed; added an `ErrorBoundary`. Found by `tsc`, which the project never ran. |
| C2 | H | `npm install` fails (`esbuild ^0.25` conflicts with Vite 8). Unused packages: `express`, `@google/genai`, `dotenv`, `motion`, `tsx`, `autoprefixer`; Windows-incompatible `clean` script (`rm -rf`); dev server exposed on `0.0.0.0`. | Cleaned `package.json`; clean install, `tsc` and build now pass. |
| C3 | M | `api.ts` merged headers and then let `...options` overwrite them. | Fixed (needed for auth headers). |
| C4 | H | "Today" came from `toISOString()` (UTC): **wrong date in India between 00:00 and 05:30.** Expiry used `setMonth` (31 Jan + 1 month = 3 Mar). | `utils/dates.ts`: local dates, end-of-month clamping. |
| C5 | M | Renewal packages and prices were **hard-coded** (₹13,499 etc., names that don't exist in your plans), so price changes never applied; an invented "loyalty waiver" note was saved. | Packages come from the saved plans. |
| C6 | M | Receipt: blank club details (read from an empty config), always "PAID & SETTLED" even if refunded, always printed 18% GST, `window.print()` printed the whole app, and showed a receipt number that differed from the saved one. | Uses Settings; real status; GST only if a GSTIN is set; print CSS prints the receipt only; shows the saved number. |
| C7 | M | Pagination not reset when filters change (empty page); member ID sort was text-based ("9" after "10"). | Fixed. |
| C8 | M | Manual expiry check defaulted to `force=true` (re-sends everything), the bulk send stopped at the first failure and ignored Telegram rate limits. | Default respects the duplicate log; continues on failure; throttled. |
| C9 | L | Refund showed two toasts, one saying "Ledger balanced" even when it failed. | Single accurate message. |
| C10 | L | Shipped `dist/` did not match `src/`; README described only the CLI. | Rebuilt; README rewritten. |
| C11 | M | Default sample GSTIN/UPI values in new installs. | Defaults now blank. |

### 2.4 Fake data and features that did nothing

A large part of the UI showed invented numbers or claimed actions that don't exist. For a business tool this is dangerous because the owner makes decisions from it.

| # | Where | Problem | Fix |
|---|---|---|---|
| F1 | Reports | **Entire page hard-coded** (revenue, charts, "Vikram Malhotra", fake footfall heat-map, fake audit sign-off). | Rewritten: real totals by period, by method, last 6 months, membership health, CSV export. Footfall removed (no data source). |
| F2 | Payments | Hard-coded KPIs, chart, "Front Desk Cash Reconciliation", cashier name, and a **fake member card whose "Renew Now" would renew whatever real member has id 941**. | KPIs, 30-day chart and by-method totals computed from the ledger; fake blocks removed. |
| F3 | Overview | "Welcome back, Vikram!"; donut chart fixed at ~79/11/10 %; revenue lines drawn from fixed coordinates with a "Consistent Growth" badge and "+18.4%". | All computed from data. |
| F4 | Expiring | "84.2 % retention", "₹1,84,500 at risk", "27 memberships", fixed forecast bars, fake LTV defaults (`\|\| 18000`). | Computed; Owner-only money figures. |
| F5 | Header | "DEMO DATA – LocalStorage Active", frozen date "Oct 24, 2024", fabricated alerts ("₹13,500 via PhonePe"). | Real date, role badge, real reminder log. |
| F6 | Many | Toasts claiming "PDF exported", "turnstile unlocked", "SMS queued", "thermal printer", "RFID paired", "Biometrics Synced". None exist. | Removed or relabelled honestly (turnstile fields say "saved for future use"). |
| F7 | Reminders | Templates invented a **promo code (REGAIN10)**, a website and a phone number. | Neutral text; preview now equals what is sent. |
| F8 | Sidebar | "Exit / Sign Out" just went to Overview. | Real sign-out. |
| F9 | Members | **Plan filter dropdown was hard-coded to the four demo plan names**, so it could never match your own plans. | Built from your real plans (plus any older plan names members still carry). |
| F10 | Whole app | Four demo plans (with prices/perks) were seeded into every new database; "IronCore Gym" was hard-coded in the sidebar, page title, Telegram messages and receipts; "Monthly Basic" was the silent default plan; sample address/phone placeholders; dead `initialData.ts` / `storage.ts`. | All removed. Club name comes from Settings; a member must be given a real plan; a fresh database is empty and the screens show helpful empty states. |

---

## 3. How the login system works

**Flow.** On open, the user sees *"Who is signing in?"* → picks **Owner** or **Employee** → enters that role's password. The browser keeps a random token in `sessionStorage` (cleared when the tab closes).

**Passwords.** One per role, stored as `pbkdf2_sha256$600000$<salt>$<hash>` in table `auth_credentials`, separate from the settings table (which the UI can read and write). Constant-time comparison. Plain text is never stored or logged.

**Sessions.** Server-side, table `sessions`, keyed by the SHA-256 of the token. Expire after 120 min idle (sliding) or 12 h absolute; the browser also signs out after the idle period. Any `401` returns the user to the login screen with "Your session has expired". Sign Out deletes the session on the server (an old token stops working). Brute-force limit: 5 wrong passwords / 15 min per role and computer.

**Access control (server-side, default-deny).** Each route is listed once in `ROUTES` in `server.py` with its allowed roles. Employee requests to Owner routes get **403**, and Employee responses omit `payments` and `ltv` entirely. The UI additionally hides the tabs.

Owner-only: `GET /api/payments`, refunds, `GET /api/backup`, `PUT /api/plans`, `PUT /api/settings`, `POST /api/auth/change-password`.

**Change password.** *Settings → Change Password* (Owner only; breadcrumb "Project › Settings › Change Password"). Requires: current password, new password ≥ 8 characters with no leading/trailing space, matching confirmation, different from current. Clear messages for each failure and for success. On success, other sessions using the changed password are ended; the Owner stays signed in. Wrong "current password" attempts are rate-limited like logins.

**Files.** New: `auth.py`, `manage_auth.py`, `ui/.../src/auth/AuthContext.tsx`, `views/LoginView.tsx`, `components/ChangePasswordCard.tsx`, `components/ErrorBoundary.tsx`. Heavily changed: `server.py`, `database.py`, `models.py`, `App.tsx`, `Sidebar.tsx`, `Header.tsx`, `SettingsView.tsx`.

---

## 4. Setup: initial passwords

```text
# .env
OWNER_PASSWORD=your-owner-password-here
EMPLOYEE_PASSWORD=your-different-employee-password
```

1. Minimum 8 characters each. If a value contains `#`, wrap it in double quotes.
2. `python server.py` (first start creates both accounts as hashes).
3. **Delete both lines from `.env`.** They are ignored after the first start.
4. Optional: leave both empty to get random passwords printed once; or use `python manage_auth.py hash` and set `OWNER_PASSWORD_HASH` / `EMPLOYEE_PASSWORD_HASH`.
5. Forgot the Owner password: `python manage_auth.py set owner` (on the server PC).

Upgrading your existing project: copy the files over, `pip install -r requirements.txt`, `cd ui/GYM-MANAGER-CODE-1-main && npm install && npm run build` (a rebuilt `dist/` is already included), start the server. Your database is migrated automatically and a `gym.db.pre-migration-*.bak` copy is written first.

---

## 5. Test checklist

### Manual (about 10 minutes)
- [ ] **Owner login:** open the app → login screen appears first → choose Owner → correct password → app opens, header says Owner, sidebar shows **Payments** and **Reports**.
- [ ] **Employee login:** Sign Out → choose Employee → correct password → app opens, header says Employee.
- [ ] **Wrong password:** wrong password for either role shows "Incorrect password." and you stay on the login screen. Owner's password does **not** work under Employee (and vice versa). After 5 wrong tries you get a "try again in N minutes" message.
- [ ] **Finance visibility, Employee:** no Payments tab, no Reports tab; Overview shows no revenue card, chart or payment list; Expiring and Member profile show no LTV; Plans are read-only; Settings has no Change Password, Save or Backup.
- [ ] **Finance visibility, Owner:** Payments, Reports, revenue figures, LTV, and Settings → Change Password are all present.
- [ ] **Server-side protection:** signed in as Employee, open the browser console and run `fetch('/api/payments',{headers:{Authorization:'Bearer '+sessionStorage.getItem('gym.session')}}).then(r=>r.status)` → **403**. Same for `/api/backup`.
- [ ] **Change password:** Owner → Settings → Change Password. Try (a) empty current → error; (b) wrong current → error; (c) 5-character new → error; (d) mismatched confirmation → error; (e) valid → green success message. Sign out; old password is rejected; new password works.
- [ ] **Sessions:** Sign Out returns to login; browser Back does not reveal data; closing the tab and reopening requires login.

### Automated (what I ran)
- `python -m pytest tests -q`: **52 passed** (auth, 403s per route, no `ltv`/payments for Employees, throttling, session expiry, change password, atomic payments, migration of an old-schema database, token redaction, path traversal, bad request bodies). I confirmed the tests fail when I deliberately loosened a rule.
- Real browser end-to-end against the real server (Chromium): **48 checks passed** for login, roles, 403s, password change and session expiry; **5 passed** for the Owner resetting the Employee password; **24 passed** for the "empty database → enter your own plan, member and payments" scenario, which checks that Overview, Payments, Reports and the member list all show exactly the amounts entered (₹2,500, then ₹3,000) and that no screen shows NaN/undefined on an empty database.
- `tsc --noEmit`: 0 errors (the original had errors). `vite build`: OK. Upgrade of a copy of your real `gym.db`: OK.

---

## 6. Not verified / still your decision

- **Real Telegram delivery was not tested** (no token or internet in my sandbox); only the code paths and error handling were.
- **Not run on Windows or Python 3.14.**
- **Two transient `vite build` failures** with an unreadable error appeared during my work. I could not reproduce them in 25+ further builds, so I can't name a cause. If you see it, just re-run `npm run build`.
- **Icons need internet**: the UI loads its icon font and fonts from Google. On a PC without internet every icon shows as text (it was like this before). Self-hosting the fonts would fix it; I did not do that.
- **HTTP, not HTTPS.** Fine on `127.0.0.1`. If other PCs connect over your network, put HTTPS in front or passwords can be intercepted.
- **Employees can still delete members.** The payment history is now safe, but you may want this Owner-only (change the word on that route).
- Reminders go to **one Telegram chat** (yours/the desk's), not to individual members. Turnstile/RFID/biometric/SMS integrations do not exist in this project; related settings are stored only.
- `main.py` (CLI) has no login; it's for whoever has access to the server PC.
- `GYM_PROJECT_REPORT.md` is your original document and is now partly outdated.
