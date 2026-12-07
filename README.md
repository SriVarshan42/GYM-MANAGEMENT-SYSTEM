# Gym Manager

Membership management for a gym: members, renewals, payments, expiry reminders
over Telegram, with two logins (**Owner** and **Employee**).

Python backend (standard-library HTTP server + SQLite) serving a React UI.

## Structure
```
gym_manager/
├── server.py          # HTTP API + serves the built UI + daily reminder scheduler
├── auth.py            # password hashing, sessions, login throttling, change password
├── database.py        # SQLite schema, migrations, all queries and money transactions
├── models.py          # Member model + input validation
├── notifier.py        # Telegram sender
├── scheduler.py       # expiry check (30/7/5/1 days)
├── config.py          # reads .env
├── main.py            # optional command-line admin menu
├── manage_auth.py     # reset a forgotten password / create a hash (run on the server PC)
├── tests/             # pytest suite (auth, access control, data integrity)
└── ui/GYM-MANAGER-CODE-1-main/   # React + Vite front end
```

## First-time setup
```bash
cd gym_manager
python -m venv venv
venv\Scripts\activate            # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
copy .env.example .env           # macOS/Linux: cp .env.example .env
```

### 1. Set the initial passwords
Open `.env` and set one password per role (at least 8 characters):
```
OWNER_PASSWORD=choose-a-strong-owner-password
EMPLOYEE_PASSWORD=choose-a-different-employee-password
```
Start the server once (below). It stores **only salted hashes** in the database.
After that, **delete those two lines from `.env`**: they are no longer used.

Prefer not to put a password in a file at all? Leave both empty: the first start
generates random passwords and prints them once in the console. Or run
`python manage_auth.py hash` and put the result in `OWNER_PASSWORD_HASH` /
`EMPLOYEE_PASSWORD_HASH`.

### 2. Build the UI (needs Node.js 20+)
```bash
cd ui/GYM-MANAGER-CODE-1-main
npm install
npm run build
cd ../..
```

### 3. Run
```bash
python server.py
```
Open http://127.0.0.1:8000. Pick **Owner** or **Employee**, then enter that
role's password. For UI development use `npm run dev` (port 3000) next to the server.

### 4. Enter your own data (a new install is completely empty)
There is **no sample data**: no demo members, payments, plans, club name, GSTIN or UPI ID.
Every number and chart is calculated from what you enter. Suggested order, signed in as Owner:
1. **Settings:** set your club name, branch, UPI ID and (only if you are GST-registered) your GSTIN. Receipts print GST only when a GSTIN is set.
2. **Membership Plans → Create Custom Package:** add your plans and prices. Members cannot be enrolled until at least one plan exists.
3. **Add Member / Record Payment / Renew:** Overview, Payments, Reports and Expiring update from these entries.

## Roles
| | Owner | Employee |
|---|:-:|:-:|
| Overview (member counts) | yes | yes |
| Overview revenue figures, chart, recent payments | yes | **no** |
| Members, enrol, renew, delete | yes | yes |
| Record a payment at the desk | yes | yes |
| Expiring members, Telegram reminders | yes | yes |
| Membership plans: view | yes | yes |
| Membership plans: change prices | yes | no |
| **Payments tab** (ledger, refunds) | yes | **no** |
| **Reports tab** | yes | **no** |
| Member lifetime value (anywhere) | yes | **no** |
| Club settings: change / backup export | yes | no (read-only) |
| **Change password** | yes | no |

These rules are enforced **on the server** (HTTP 403 and the data is not even
sent), not only hidden in the UI. The whole table lives in one place:
the `ROUTES` list in `server.py`. To change who can do something, change the
`ANY` / `OWNER_ONLY` word on that route.

## Changing passwords
Owner: **Settings → Change Password**. You must enter your current password
first, then the new one twice (min. 8 characters, must differ from the current
one). The same form can reset the **Employee** password (still requires *your*
password). Anyone signed in with a password that was just changed is signed out.

Forgot the Owner password? On the server PC:
```bash
python manage_auth.py set owner
```

## Sessions and security
- Sessions end on **Sign Out**, after 120 min idle (`SESSION_IDLE_MINUTES`), or after 12 h (`SESSION_MAX_HOURS`). An expired session sends you back to the login screen.
- 5 wrong passwords in 15 minutes locks that role's login for that computer for the rest of the window.
- Passwords: PBKDF2-HMAC-SHA256, 600,000 iterations, random salt. Session tokens are stored only as SHA-256 hashes.
- The server listens on `127.0.0.1` only. If you set `API_HOST=0.0.0.0` so other PCs can connect, traffic is plain HTTP: put it behind HTTPS (e.g. Caddy/nginx) or use a VPN, otherwise passwords can be sniffed on the network.
- `main.py` (command-line menu) has no login: it is a local admin tool for whoever has access to the server PC.
- Back up `gym.db` regularly. It contains personal data and payments.

## Telegram reminders (optional)
1. In Telegram open **@BotFather**, send `/newbot`, copy the token into `BOT_TOKEN`.
2. Open your bot and press Start. Visit `https://api.telegram.org/bot<TOKEN>/getUpdates`, copy `"chat":{"id":...}` into `CHAT_ID` (group ids are negative).
3. Restart the server. Use **Settings → Test Telegram Bot**.

Reminders go to that one chat (the owner's/desk's), not to members. Thresholds are
exact (30/7/5/1 days): if the server is off on that day the reminder is skipped.

## Tests
```bash
pip install -r requirements-dev.txt
python -m pytest tests -q
```
