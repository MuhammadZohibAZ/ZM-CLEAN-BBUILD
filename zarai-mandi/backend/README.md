# Zarai Mandi backend

Accounts, rep work and billing for the customer app and the P4 rep app. Node 22+, Express, PostgreSQL
(`pg`). The price-history screens stay on `../api`.

```bash
npm install
copy .env.example .env   # then put your Postgres password in DATABASE_URL
npm run seed     # creates the database if missing, the tables, and commodities + mandis from ../api/db/zarai_mandi.sqlite (safe to re-run)
npm run dev      # http://localhost:8091
npm test         # every route, on a throwaway database (zm_test_*, dropped afterwards)
```

The Postgres user in `DATABASE_URL` needs permission to create databases (for `seed` and `npm test`).
Hosted Postgres (Neon, Supabase, Vercel Postgres) works the same: set its URL as `DATABASE_URL`.

The app (`../app`, `src/lib/backend.ts`) uses this backend when it is running (`VITE_BACKEND_URL`, default
http://localhost:8091): sign-in codes, sign-up (customer and rep, CNIC photos), Become a Representative,
product trials and log out. When it isn't running, the app keeps working on the phone as before.
In sandbox (not `NODE_ENV=production`) the sign-in screen shows the test code.

Settings (`.env` or environment): `DATABASE_URL` (required), `DB_POOL` (10), `PORT` (8091), `UPLOADS_DIR` (../uploads),
`CORS_ORIGIN`, `GOOGLE_CLIENT_ID`, `REMINDER_HOUR` (11, Pakistan time), `NODE_ENV=production`
(stops returning sign-in codes in responses and turns off the test wallet).

Schema: `db/schema.sql`. The team approves reps, gives stations, checks reports, receipts and videos in the admin panel (below);
payouts are still marked by editing `rep_payouts`. Triggers then publish/hide rates, start subscriptions and notify the user.

Rep rules: each sent item needs a rate type; a sent report can be corrected only on its own day; days in
`mandi_closed_days` count as closed, not missed; the wallet can be added after sign-up and locks once the rep is approved; the daily
reminder respects the rep's Notifications switch (`PATCH /me {notify:{reminder,payment,team}}`).
Pay periods run from the 12th to the 11th (`?month=2026-10` is 12 Oct – 11 Nov). Fridays are closed days. A day with rates
and a mandi video adds `VIDEO_PAY` (Rs 50) per station. The team writes reasons for short days in `rep_day_notes`.
Payslips give per-station day counts, video pay, the short days with reasons and the difference from last period.

Subscriptions renew by themselves a day before they end (wallet/card plans, sandbox charge in `providers.chargeSaved`);
a failed renewal is retried after 1, 2 and 3 days. Transfer plans are asked to pay again. Cancelling turns renewal off and
keeps access until the end date. `SANDBOX_RENEWALS=fail` makes sandbox renewals fail, to try the retries.

Signed-in calls send `Authorization: Bearer <token>`.

## One database: accounts, reps and the price history

Everything lives in one Postgres database (Supabase in production):
- `db/schema.sql` — accounts, reps, reports, subscriptions (this backend)
- `db/market.sql` — the price history the customer app shows (`price_records`, `by_products`, …), used by the
  market API (`../api`) when it has `DATABASE_URL`/`POSTGRES_URL`; without one it reads its SQLite file as before
- `db/admin.sql` — the admin panel and the approval flow (`updates`, `app_settings`, `admin_log`, `admin_credentials`)

All three run on every start (safe to re-run). Load the price history once into a database (404,493 records, ~1 min):

```bash
DATABASE_URL=postgresql://… node scripts/import-market.js            # catalogue + every price record, links commodities
DATABASE_URL=postgresql://… node scripts/import-market.js --replace  # after a new sheet import: imported rows replaced, rep/admin rows kept
DATABASE_URL=postgresql://… node scripts/make-admin.js you@example.com 'a long password' "Your Name"
```

### Rep rate → admin → customers

1. A rep sends rates (`PUT /rep/submissions`). They are **not** published: the report waits in the admin panel.
2. The admin approves it (`PATCH /admin/submissions/:id {status:"accepted"}`, prices can be corrected first).
   The trigger in `db/admin.sql` then, for each rate: adds a `price_records` row (`source='rep'`) — so the
   customer app's cards, mandi tables and trend charts include it — posts a "New rate" update for both apps
   (`GET /updates`), notifies customers who follow / subscribe to / trial that product, and tells the rep "Report accepted".
3. Sending back (`rejected`) or taking down (`DELETE /admin/rates/:id`) takes the rows out of the customer views again.
   Rates are never added from the panel: only the rep app's product forms send them.

### Admin panel

`app/admin.html` (also `/admin`). Sign in with an admin's email and password; the first admin can come from
`ADMIN_EMAIL` + `ADMIN_PASSWORD` (environment) or `scripts/make-admin.js`. Sections: Dashboard, Rate approvals,
Live rates (take down), Reps & stations (approve, CNIC, give stations, station requests), Videos, Updates & announcements
(to both apps, the customer app or the rep app), App settings, Users, Payments, Feedback, Activity log.

App settings (`app_settings`, read by both apps at `GET /config` and by this backend): the Home banner, feature
switches (tutorial, videos, voice, product trials, live rep rates), trial lengths and the history a trial shows,
the price per product, the rep video pay.

Admin routes: `POST /admin/login` · `GET /admin/summary` · `GET /admin/submissions?status=pending|accepted|rejected|all` ·
`PATCH /admin/submissions/:id` · `POST /admin/submissions/bulk` · `GET /admin/rates` · `DELETE /admin/rates/:rateId` ·
`GET /admin/reps` · `PATCH /admin/reps/:id` · `POST /admin/reps/:id/stations` · `DELETE /admin/stations/:id` ·
`GET/PATCH /admin/station-requests` · `GET/POST/PATCH /admin/updates` · `GET/PATCH /admin/videos` · `GET/PUT /admin/settings` ·
`GET/PATCH /admin/payments` · `GET/PATCH /admin/feedback` · `GET/PATCH /admin/users` · `GET /admin/log`.
Public: `GET /updates?audience=customer|rep&after=` · `GET /config`.

## Deploy on Vercel (app project + Supabase)

The app project (`zarai-mandi/app`, Vercel project zmcustomerface_alpha) serves this backend itself at `/api`
(`app/api/index.js`), on the Supabase database connected to that project. The backend reads `DATABASE_URL`, or
`POSTGRES_URL` that the Supabase integration adds, and uses SSL for hosted databases. On its first start it creates
the tables and fills an empty database with the commodities and mandis from `db/seed-data.json`
(made by `node scripts/export-seed.js` from `../api/db/zarai_mandi.sqlite`).

Environment variables on the app project:
- `VITE_BACKEND_URL=/api` (the app calls the backend; without it the app keeps working on the phone only)
- `SANDBOX=1` (sign-in codes shown on screen, test payments; until SMS and wallets are connected)
- `DEMO_AUTO_APPROVE=1` (testing only: a new rep is approved with their own city as a station, so their rates publish at once)
- `CRON_SECRET` (any long text; `/api/cron/jobs` runs the daily reminders and renewals)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` (the first admin for `/admin`)

The market API project (zarai-mandi-api) needs the same database's URL as `DATABASE_URL`, so approved rates show in the
customer views; run `scripts/import-market.js` against that database once first.

Rates a rep sends from `/rep.html` then show on the customer rates screen under “Live from mandi representatives”.
The backend can also run as its own Vercel project (Root Directory `zarai-mandi/backend`, `api/index.js` + `vercel.json`).

On Vercel, uploaded files (CNIC photos, videos) go to `/tmp` and do not last; use object storage before real use.

| Area | Routes |
|---|---|
| Sign-in | `POST /auth/otp` {phone or email, digits?: 4} · `POST /auth/verify` {phone/email, code} · `POST /auth/google` {id_token} · `POST /auth/register` {signup_token, role, name, profession, city, district, province, products[], rep?:{wallet, wallet_number, account_title, whatsapp?, cnic_front_id?, cnic_back_id?, terms_accepted?}} · `POST /auth/logout` |
| Account | `GET/PATCH/DELETE /me` (PATCH: name, occupation, city/district/province or location_id, lang, voice, notify, prefs {any app settings}, rep wallet; DELETE {reason}) · `POST /me/contact` {phone/email, code} · `POST /me/rep` (Become a Representative) · `POST /me/deactivate` {reason} (signing in again reactivates) · `POST /me/push-tokens` · `GET /me/notifications` · `POST /me/notifications/read` |
| Access | `GET /access`: every product during the 2-day account trial, then subscribed products and product trials · `POST /trials` {commodity_id} (one 2-day trial per product, after the account trial) · `GET /trials` · `POST /feedback` {message} |
| Files | `POST /files?kind=cnic\|video\|avatar\|image` (raw body + Content-Type) · `GET /files/:id` (CNICs only to their owner) |
| Lookups | `GET /locations` · `/commodities` · `/categories` · `/search?q=` |
| Rates | `GET /rates/latest` (public) · `/rates/feed?commodity_id&category&location_id&province&rate_type&before` (mandi updates; lists are comma-separated) · `/rate-types` · `/rates/history?commodity_id&location_id&days` (needs access; a product trial sees 7 days) · `/rates/:id` |
| Rep | `GET /rep/today` · `GET /rep/stations` · `POST /rep/station-requests` · `GET/PUT /rep/commodities` · `PUT /rep/submissions` (draft or send) · `GET /rep/submissions?month=` · `GET/DELETE /rep/submissions/:id` · `GET /rep/attendance?month=` · `GET /rep/payslips/:month` · `GET /rep/payouts` · `GET/POST /rep/videos` {file_id, category, commodity_id, title, caption, tags[]} · `PUT /rep/cnic` · `POST /rep/terms` |
| Customer | `GET/POST /favorites` · `DELETE /favorites/:commodityId` · `GET /reels?category&commodity_id&location_id&saved=1` · `POST/DELETE /reels/:id/like` · `POST/DELETE /reels/:id/save` · `POST /reels/:id/view` · `POST /reels/:id/share` · `GET/POST /reels/:id/comments` · `DELETE /reels/:id/comments/:commentId` · `GET /billing/quote?commodity_ids=1,2&months` · `POST /billing/checkout` {commodity_ids[], months, pay_type, …} · `POST /billing/confirm` {payment_id, mpin} · `GET /subscriptions` · `PATCH /subscriptions/:id` {auto_renew} · `POST /subscriptions/:id/cancel` · `GET /payments` (with items) |

Still to connect (`src/providers.js`): WhatsApp/SMS/email for codes, push notifications (FCM), and the
wallet/card gateways. Until then codes are printed in the console and test payments succeed with any 4–6 digit MPIN.
