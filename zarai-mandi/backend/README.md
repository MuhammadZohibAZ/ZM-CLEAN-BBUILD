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

Schema: `db/schema.sql`. There are no admin routes: the team approves reps (`rep_profiles.status`), gives stations, checks
reports, receipts and videos, and marks payouts by editing rows; triggers then publish/hide rates,
start subscriptions and notify the user.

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
