# Deploying Zarai Mandi

## How it works

Pushing to GitHub deploys the site. There is no separate deploy command.

| What | Folder | Live URL |
|---|---|---|
| Customer app, Admin Panel, rep app, and the backend at `/api` | `zarai-mandi/app` (+ `zarai-mandi/backend`) | https://zmcustomerfacealpha.vercel.app |
| Market API (cards, trends, maps) | `zarai-mandi/api` | https://zmcustomerface-api.vercel.app |

- **Repo:** `MuhammadZohibAZ/ZM-CLEAN-BBUILD` on GitHub.
- **Branch:** `claude/laughing-cannon-00qist`.

A push to that branch makes Vercel build `zarai-mandi/app` and put it live in about 1–2 minutes. The same Vercel
project also runs the backend: `app/api/index.js` loads `backend/src/app.js` and answers every `/api/...` request.
`app/vercel.json` installs the backend's packages during the build and runs the daily jobs
(`/api/cron/jobs`, 06:00 UTC).

The market API is a separate Vercel project. If it is linked to the same repo, it redeploys on the same push. If
it isn't, and you changed something in `api/`, open it in the Vercel dashboard and choose Deployments → Redeploy.

## Publishing a change (VS Code terminal, PowerShell)

1. **Go to the repo folder:**
   ```powershell
   cd C:\Users\User\Desktop\ZM-CLEAN-BBUILD
   ```

2. **Check the app still builds.** Optional, but it keeps a broken build off the live site:
   ```powershell
   cd zarai-mandi\app; npx tsc --noEmit -p .; cd ..\..
   ```
   No output means no errors. If you changed `backend/`, also run its tests:
   ```powershell
   cd zarai-mandi\backend; npm test; cd ..\..
   ```

3. **See what changed:**
   ```powershell
   git status
   ```

4. **Stage only the files you mean to publish.** Name each one:
   ```powershell
   git add zarai-mandi/app/src/customer-face/screens/byproducts/ByProductCombinedScreen.tsx
   ```
   Don't use `git add .` or `git add -A`: they would also pick up private and work-in-progress files
   (see "Never commit" below).

5. **Commit:**
   ```powershell
   git commit -m "Short description of the change"
   ```

6. **Pull anyone else's work, then push. The push starts the deploy:**
   ```powershell
   git pull --rebase --autostash
   git push
   ```

7. **Check it is live.** After 1–2 minutes, open https://zmcustomerfacealpha.vercel.app and refresh. The build
   and its log are on the Vercel dashboard, under the project's Deployments tab. A quick health check:
   ```powershell
   curl.exe https://zmcustomerfacealpha.vercel.app/api/health
   curl.exe https://zmcustomerface-api.vercel.app/api/health
   ```
   Both should answer `{"ok":true...}`.

## Never commit

- `.env` and `.env.local` files: they hold the database password and other secrets. They are git-ignored; keep them so.
- Personal documents: internship report, certificates, offer letters.
- Drafts and sheets you are still working on: FYP drafts, edited data sheets, a locally changed
  `backend/db/seed-data.json`. `git status` lists them; leave them out of `git add`.

## Settings on Vercel

Set these in each Vercel project under Settings → Environment Variables. Changing one takes effect on the next
deploy: push again, or choose Redeploy.

**App project (zmcustomerfacealpha):**

| Variable | Value |
|---|---|
| `MONGODB_URI` | The MongoDB Atlas URL (`mongodb+srv://...`). Required. |
| `VITE_MARKET_API_URL` | `https://zmcustomerface-api.vercel.app` |
| `VITE_BACKEND_URL` | `/api` |
| `NODE_ENV` | `production` (hides test sign-in codes and the test wallet) |
| `GOOGLE_CLIENT_ID`, `CORS_ORIGIN`, `REMINDER_HOUR` | Optional; see `backend/README.md` |
| `VITE_SHOW_UPDATES_VARIANT_SWITCHER` | Optional; `false` hides the updates version rail |

`VITE_...` values are baked into the website when it is built. Without `VITE_MARKET_API_URL` the app calls
`http://localhost:8090`, which on a phone is the phone itself, so every card, trend and map would be empty.

**Market API project (zmcustomerface-api):** `MONGODB_URI`, the same database.

Atlas must allow Vercel to connect. Vercel has no fixed addresses, so Atlas → Network Access usually needs
`0.0.0.0/0`.

## Price data

New or corrected prices don't need a deploy: the live app reads them from the database. Rep rates show as soon as
they are approved in the Admin Panel. To load a new sheet, see "Updating the price data" in `README.md`.

## If something goes wrong

| Symptom | Fix |
|---|---|
| `git push` is rejected | Run `git pull --rebase --autostash`, then `git push` again. |
| Push of a large file drops | `git -c http.postBuffer=524288000 push` |
| Vercel build failed | Open the failed deployment's log on Vercel. Run `npx tsc --noEmit -p .` and `npm run build` in `zarai-mandi/app` to see the same error locally, fix it, commit, push. |
| Site shows empty cards | Check `VITE_MARKET_API_URL` on the app project and that the market API health URL answers, then Redeploy. |
| `/api/health` says "database not reachable" | Check `MONGODB_URI` on the project and Atlas Network Access. |
| A change broke the live site | On Vercel, open an earlier deployment and choose Promote to Production (instant rollback). Then fix it, or run `git revert <commit>` and push. |

## Manual CLI deploy (older projects)

`npm run deploy` in `zarai-mandi/` runs `scripts/deploy.mjs`. This was the old way to publish, before Git deploys:

1. Type-checks and builds the app.
2. Tests the market API locally.
3. Deploys with the Vercel CLI to the older `zarai-mandi-app` and `zarai-mandi-api` projects (team final-yappers).
4. Tests the live result.

It needs `npm i -g vercel`, `vercel login`, and `MONGODB_URI` in `api/.env`. You don't need it to update
zmcustomerfacealpha. `npm run deploy:check` runs its checks without deploying anything.

## Build details

- **Icons:** they are referenced by path (`/src/icons/...`). The build copies `src/icons` into `dist/src/icons`
  (`copySrcIcons` in `app/vite.config.ts`) so they load on Vercel too.
- **Page routes:** `app/vercel.json` maps `/admin` to `admin.html`, `/api/*` to the backend, `/journey/` to the
  journey page, and every other path to the customer app.
- **Voice clips:** cached for a day. `manifest.json` is always re-checked, so new clips show up straight away.
- **Market API:** `api/vercel.json` sends every path to `api/api/index.js` and bundles `db/specialAttributes.json`.
  That file is a copy of `app/src/customer-face/shared/data/specialAttributes.json`; refresh it with
  `npm --prefix api run sync-attrs` after changing the app's copy.
