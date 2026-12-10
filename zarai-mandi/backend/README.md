# Zarai Mandi backend

Accounts, rep work and billing for the customer app and the P4 rep app. Node 22+, Express, MongoDB
(Mongoose; schemas in `src/models.js`). The price-history screens are served by `../api`, from the same database.

```bash
npm install
npm run db       # a local MongoDB (one-member replica set, data in .mongo-data); prints MONGODB_URI. Or use Atlas.
copy .env.example .env   # MONGODB_URI=… (the URL printed above, or your Atlas mongodb+srv:// URL)
npm run seed     # indexes, settings, commodities + mandis from db/seed-data.json (safe to re-run)
npm run import-market   # the price history (404,493 records, ~30 s) from ../api/db/zarai_mandi.sqlite
npm run dev      # http://localhost:8091
npm test         # every route, on a throwaway in-memory MongoDB replica set
```

MongoDB Atlas works the same: set its `mongodb+srv://` URL as `MONGODB_URI` (the database name comes from the URL
path, or `MONGODB_DB`, default `zarai_mandi`). Approvals and payments run as transactions, which need a replica set
(Atlas always is one; `npm run db` starts one locally).

The app (`../app`, `src/lib/backend.ts`) uses this backend when it is running (`VITE_BACKEND_URL`, default
http://localhost:8091): sign-in codes, sign-up (customer and rep, CNIC photos), Become a Representative,
product trials and log out. When it isn't running, the app keeps working on the phone as before.
In sandbox (not `NODE_ENV=production`) the sign-in screen shows the test code.

Settings (`.env` or environment): `MONGODB_URI` (required), `DB_POOL` (30), `PORT` (8091), `UPLOADS_DIR` (../uploads),
`CORS_ORIGIN`, `GOOGLE_CLIENT_ID`, `REMINDER_HOUR` (11, Pakistan time), `NODE_ENV=production`
(stops returning sign-in codes in responses and turns off the test wallet).

Collections: `src/models.js`. The team approves reps, gives stations, checks reports, receipts, videos and payouts in the
admin panel (below). `src/events.js` then publishes/hides rates, starts subscriptions and notifies the user (what the
Postgres triggers did before). Ids are numbers from the `counters` collection, as they were; expired sessions, sign-in
codes and sign-up links are removed by TTL indexes.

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

Everything lives in one MongoDB (Atlas in production): accounts, reps, reports and subscriptions; the price history the
customer app shows (`price_records`, `by_products`, …), read by the market API (`../api`); and the admin panel and
approval flow (`updates`, `app_settings`, `admin_log`, `admin_credentials`). Indexes and default settings are made on
every start (safe to re-run).

```bash
MONGODB_URI=mongodb+srv://… node scripts/import-market.js            # catalogue + every price record, links commodities
MONGODB_URI=mongodb+srv://… node scripts/import-market.js --replace  # after a new sheet import: imported records replaced, rep/admin records kept
MONGODB_URI=mongodb+srv://… node scripts/make-admin.js you@example.com 'a long password' "Your Name"
MONGODB_URI=mongodb+srv://… node scripts/fill-sample-prices.js --to 2026-12-04  # sample prices from the end of the imported year to that day
MONGODB_URI=mongodb+srv://… node scripts/fill-sample-prices.js --remove         # takes every sample record out again
```

The imported sheets end on 23 Sep 2026. `fill-sample-prices.js` fills the days after that (marked `source: "sample"`)
so every by-product's charts run on until the reps' approved rates take over. Each day copies the by-product's own
recent weeks (same mandis, weekday pattern, rate types and attributes), and the price level follows the same season of
the year before from where the real data ends. Re-running it replaces its earlier sample records; imported, rep and
admin records are never touched.

### Mandi news bulletins

Ops' written update on one by-product at one mandi (about every second week; the "Zarai Mandi New Maize Update,
Chishtian" WhatsApp message), published from Admin Panel → Mandi news. "Fill from reports" takes the mandi's latest
rate, moisture and arrivals from the approved reports; the English and Urdu texts are written from the figures in
the house style and can be edited. Stored as updates of kind "bulletin" (`src/bulletins.js`): `GET /bulletins?by_product=`
for the apps (newest first), `POST/PUT /admin/bulletins`, hidden with `PATCH /admin/updates/:id`. The customer app
shows them on the by-product's rates screen in the reader's language, below the table or as a floating slider.

### The approval bot

`src/bot.js` checks every report the moment a rep sends it and approves it by itself when every rate is in line
with that mandi's recent rates (allowing the move the product normally makes) and with the other mandis' rates of
the day (robust median / MAD). A doubtful rate sends the report to ops ("With ops" in Rate approvals) with the
reason, e.g. "looks like a price per 100 kg instead of per 40 kg (×2.5)" and the likely right price, and the rep
gets a note to check it; when the rep sends it again corrected, it is checked again. Every decision is in the
admin log ("bot: …"). Admin panel → App settings → Approval bot: on/off, approve by itself or only advise, how sure
it must be. Missed reports are picked up by the 10-minute jobs.

```bash
node scripts/calibrate-bot.js   # learns each product's normal daily move and range width from the history (re-run monthly)
node scripts/backtest-bot.js    # real quotes + the same quotes with typical mistakes: how many it approves / catches
```

### Moving from Postgres (Supabase)

`scripts/migrate-from-postgres.js` copies every table into MongoDB with the same ids (payment_items go inside their
payment), sets the id counters after them, and compares every table's row count with its collection's count. Postgres
is only read. `db/*.sql` is the old schema, kept as the record of what was copied.

```bash
POSTGRES_URL=postgresql://… MONGODB_URI=mongodb+srv://… node scripts/migrate-from-postgres.js            # into an empty MongoDB
POSTGRES_URL=postgresql://… MONGODB_URI=mongodb+srv://… node scripts/migrate-from-postgres.js --replace  # empties MongoDB first
```

### Rep rate → admin → customers

1. A rep sends rates (`PUT /rep/submissions`). They are **not** published: the report waits in the admin panel.
2. The admin approves it (`PATCH /admin/submissions/:id {status:"accepted"}`, prices can be corrected first).
   `setSubmissionStatus` (`src/events.js`) then, for each rate: adds a `price_records` document (`source:"rep"`) — so the
   customer app's cards, mandi tables and trend charts include it — posts a "New rate" update for both apps
   (`GET /updates`), notifies customers who follow / subscribe to / trial that product, and tells the rep "Report accepted".
   Customers on the free trial and paying customers see it alike (cards, trends, `GET /rates/history`, `GET /rates/feed`).
3. Sending back (`rejected`) or taking down (`DELETE /admin/rates/:id`) takes the records and their "New rate" update
   out of the customer views again.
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
`GET/PATCH /admin/payments` · `GET/PUT /admin/payouts` · `GET/PATCH /admin/feedback` · `GET/PATCH /admin/users` · `GET /admin/log`.
Public: `GET /updates?audience=customer|rep&after=` · `GET /config`.

## Deploy on Vercel (app project + MongoDB Atlas)

The app project (`zarai-mandi/app`, Vercel project zmcustomerface_alpha) serves this backend itself at `/api`
(`app/api/index.js`), on the MongoDB in `MONGODB_URI`. On its first start it makes the indexes and fills an empty
database with the commodities and mandis from `db/seed-data.json` (made by `node scripts/export-seed.js` from
`../api/db/zarai_mandi.sqlite`).

Environment variables on the app project:
- `MONGODB_URI` (the Atlas `mongodb+srv://` URL; in Atlas, allow Vercel's addresses under Network Access)
- `VITE_BACKEND_URL=/api` (the app calls the backend; without it the app keeps working on the phone only)
- `SANDBOX=1` (sign-in codes shown on screen, test payments; until SMS and wallets are connected)
- `DEMO_AUTO_APPROVE=1` (testing only: a new rep is approved with their own city as a station, so their rates publish at once)
- `CRON_SECRET` (any long text; `/api/cron/jobs` runs the daily reminders and renewals)
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` (the first admin for `/admin`)

The market API project (zarai-mandi-api) needs the same `MONGODB_URI`, so approved rates show in the customer views;
run `scripts/import-market.js` (or the migration above) against that database once first.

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
