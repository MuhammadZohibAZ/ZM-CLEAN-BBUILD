# Zarai Mandi

Daily commodity prices from Pakistan's grain mandis, in Urdu and English, with an Urdu voice.
Field reps send each mandi's rates from their phones; the team checks them in the Admin Panel; customers
see the approved rates, trends, maps and mandi news in the app.

**Live:** https://zmcustomerfacealpha.vercel.app (customer app) · `/admin` (Admin Panel) · `/rep.html` (rep app)
· https://zmcustomerface-api.vercel.app/api/health (market API)

How to publish a change: [DEPLOY.md](DEPLOY.md).

## What is in this folder

| Folder | What it is |
|---|---|
| `app/` | The website (React 19 + Vite + TypeScript). Three pages: `index.html` the customer app, `admin.html` the Admin Panel, `rep.html` the rep app. `app/api/index.js` serves `backend/` at `/api` on the same Vercel project. See `app/CODEMAP.md`. |
| `backend/` | Accounts, reps, reports, approvals, subscriptions, mandi updates, outlooks and news (Node + Express + MongoDB). See `backend/README.md`. |
| `api/` | The market data API the price screens read: cards, trends, maps, a year of records (Node + Express, same MongoDB). See `api/README.md`. |
| `tts/` | Builds the Urdu voice pack the app speaks from (see "Urdu voice" below). |
| `data/` | Source spreadsheets: a year of prices, fertilizer brands (`Fast uni.xlsx`), the verticals sheet, and the scripts that prepare them. |
| `docs/` | Card and attribute policy, verticals field sheet, brand colours, UAT feedback. |
| `scripts/deploy.mjs` | The older CLI deploy script (see DEPLOY.md, "Manual CLI deploy"). |

One MongoDB (Atlas in production) holds everything: accounts and reps, rep reports and approvals, the
price history (`price_records`, `by_products`, ...), and the Admin Panel's updates and settings.

## The customer app

`app/src/main.tsx` → `App.tsx` → onboarding (`src/onboarding/`) or `CustomerFaceApp.tsx`. The screens are in
`app/src/customer-face/screens/`:

- **Home**: favourite by-products, search, the product list.
- **By-product cards** (`byproducts/`): one card per by-product of a product, with rate type and attribute filters
  and a date picker.
- **Rates screen** (`product-rates/`): price overview, mandi table or cards, mandi detail sheet, Trends tab, and the
  mandi updates (Version 1: a gold pop-up, highlighted rows and the next-week estimate sheet).
- **Entertainment** (Zarai reels) and **Settings / Account** (language, voice, billing).

Data comes from the market API (`src/lib/api.ts`, `VITE_MARKET_API_URL`) and the backend
(`src/lib/backend.ts`, `VITE_BACKEND_URL`).

### Updates versions (demo)

On every by-product's rates screen, a rail beside the phone mockup switches where the mandi updates appear:
1 Current design, 2 Floating updates, 3 Updates tab, 4 Mandi sheet updates, 5 News below the table,
6 News slider. Open one directly with `?updatesVariant=N`. Set `VITE_SHOW_UPDATES_VARIANT_SWITCHER=false` to
show only Version 1. Code: `app/src/customer-face/screens/product-rates/updatesVariant.ts`.

### Next-week estimates

- **Team outlook:** Ops enter next week's expected price range per by-product and mandi in Admin Panel → Mandi
  outlook. The app shows it as "Estimated by Zarai Mandi team, not guaranteed".
- **Trend estimate:** every other grain by-product (not fertilizer) gets an estimate from the mandi's last 2 weeks
  of prices. On a past date the sheet also shows what the price actually was a week later.

Code: `app/src/customer-face/screens/product-rates/mandiUpdates.ts`, `NextWeekSheet.tsx`, `NextWeekNotice.tsx`.

## The Admin Panel

`/admin` (`app/src/admin/`). Pages: Dashboard, Rate approvals, Live rates, Mandi outlook, Mandi news,
Reps & stations, Videos, Updates & announcements, App settings, Users, Payments, Feedback, Activity log. Create an admin account with `backend/scripts/make-admin.js` (see `backend/README.md`).

## Running it on your computer

You need Node 22 or newer. The first time:

```bash
cd zarai-mandi
npm install                        # the launcher (concurrently)
npm install --prefix app
npm install --prefix api
npm install --prefix backend
```

Each folder reads its settings from a `.env` file. Copy `api/.env.example` and `backend/.env.example` to `.env`
and set `MONGODB_URI` (your Atlas URL, or a local one from `npm run db` in `backend/`). Never commit `.env` files.

Start everything:

```bash
npm run dev                        # market API (:8090) + website (:8445)
npm --prefix backend run dev       # backend (:8091), in a second terminal
```

Then open http://localhost:8445 (customer app) or http://localhost:8445/admin.html (Admin Panel).

Just the website, against the live servers: in `app/.env.local` set
`VITE_MARKET_API_URL=https://zmcustomerface-api.vercel.app` and
`VITE_BACKEND_URL=https://zmcustomerfacealpha.vercel.app/api`, then `cd app && npm run dev`.

### Checks

```bash
cd app && npx tsc --noEmit -p .    # type-check the website
cd app && npm run build            # production build (what Vercel runs)
cd backend && npm test             # every backend route, on a throwaway in-memory MongoDB
```

## Updating the price data

```bash
cd api
python db/etl_sqlite.py                      # sheets in data/ → api/db/zarai_mandi.sqlite
cd ../backend
node scripts/import-market.js --replace      # into MongoDB; rep and admin rates already there are kept
node scripts/fill-sample-prices.js --to 2026-12-31   # optional: sample days after the imported year
```

No redeploy is needed for new data: the live app reads it from the database. Fertilizer details (brand products,
Dealer rate, Company label) are in `api/db/fertilizer.py` and `backend/README.md`.

## Urdu voice

The app speaks Urdu from pre-made clips in `app/public/voice_pack/` (MP3s plus `manifest.json`), played by
`app/src/lib/voicePack.ts`, so it works wherever the site is hosted. A sentence uses the fewest clips that cover it;
text the pack can't say falls back to the device's own voice. `app/src/lib/urduText.ts` and `tts/urdu_text.py` hold
the same text rules and must stay in step.

Adding speech (needs `pip install edge-tts soundfile numpy`):

```bash
node tts/extract_phrases.mjs > tts/phrases.json    # after adding Urdu text to the app
python tts/generate_pack_edge.py                   # makes only the missing clips
python tts/generate_pack_edge.py --only "نیا جملہ"  # add or redo one phrase
```

Then commit and push the new clips (see DEPLOY.md).

## Known leftovers

`app/src/data/realCommodityData.ts` (13 MB) is the old one-month sample dataset. Most screens use the live API, but a
few helpers still import it (trends fallback, dataset dates, mandi list, by-product stats). Moving them to the API
would let the file go.
