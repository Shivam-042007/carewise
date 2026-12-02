# Carewise: security + deployment guide

Frontend → **Vercel** · API → **Render** · Database/Auth/Storage → **Supabase** · AI → **Gemini**

## 0. Keys must live in exactly two places
1. Untracked `.env` files on your computer (`.env` and `server/.env`).
2. The dashboards of Vercel and Render (Environment Variables).

They must **never** be in a file git tracks. That includes `.env.example`: those files are blank templates.
Deleting a file in a later commit does **not** remove it from git history, so anything ever committed stays readable
on GitHub. If a real key was ever committed or pasted anywhere public, treat it as stolen: **delete it and create a new one.**

A pre-commit guard now blocks this mistake. Enable it once per clone: `git config core.hooksPath .githooks`
(check everything any time with `npm run check:secrets`).

## 1. Start a clean repository
Never push an old `.git` folder that contained keys; the keys travel with the history.
```bat
cd carewise_final
rmdir /s /q .git
rmdir /s /q node_modules
npm install
git init -b main
git config core.hooksPath .githooks
git add .
git status
```
`git status` must NOT list `.env`, `server/.env`, or `node_modules`. Then create a **Private** repo on GitHub (empty, no README) and:
```bat
git commit -m "Initial commit"
git remote add origin https://github.com/YOUR-USER/YOUR-NEW-REPO.git
git push -u origin main
```

## 2. Supabase (new project)
1. Dashboard → New project (region *South Asia (Mumbai)*).
2. SQL Editor → paste all of `server/supabase/schema.sql` → Run.
3. Authentication → Sign In / Providers → Email: while developing, turn **Confirm email** off.
4. Project Settings → API Keys: copy the **Project URL**, the **publishable** key (frontend) and the **secret** key (server only).
5. Authentication → URL Configuration: *Site URL* = your Vercel URL; *Redirect URLs* add `https://YOUR-APP.vercel.app/**` and `http://localhost:3000/**`.

## 3. Local `.env` files
| File | Variable | Value |
|---|---|---|
| `.env` (project root) | `VITE_API_URL` | `http://localhost:8080` |
| | `VITE_SUPABASE_URL` | Project URL |
| | `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |
| `server/.env` | `SUPABASE_URL` | Project URL |
| | `SUPABASE_SECRET_KEY` | `sb_secret_…` |
| | `GEMINI_API_KEY` | new key from https://aistudio.google.com/apikey |
| | `CORS_ORIGINS` | `http://localhost:3000` |

The root `.env` is for the **frontend only**. Never put the secret key or Gemini key in it.
Test the server: `cd server && npm run check`, then `npm run dev`.

## 4. Render (API)
New → **Blueprint** → pick the repo (it reads `render.yaml`). Enter the four secrets when asked:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` |
| `GEMINI_API_KEY` | Gemini key |
| `CORS_ORIGINS` | `https://YOUR-APP.vercel.app` (exact, `https`, no trailing slash) |

Open `https://YOUR-API.onrender.com/`: you should see `{"name":"carewise-api","ok":true}`.
(Changing values later: service → Environment → Save → it redeploys.)

## 5. Vercel (frontend)
Import the repo. Framework: **Vite** (auto). `vercel.json` already sets the build, output folder `dist`, and the
rewrite that makes `/chat`, `/profile`, `/reset-password` work on refresh. Add Environment Variables (Production **and** Preview):

| Variable | Value |
|---|---|
| `VITE_API_URL` | `https://YOUR-API.onrender.com` |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |

Vite bakes these in **at build time**: after changing any, use *Deployments → Redeploy*.

## 6. Order that avoids chicken-and-egg problems
Render first → copy its URL → Vercel env `VITE_API_URL` → deploy Vercel → copy its URL →
Render `CORS_ORIGINS` and Supabase *Site URL / Redirect URLs* → Render redeploys.

## 7. Troubleshooting
| Symptom | Cause → fix |
|---|---|
| Vercel: `404 NOT_FOUND` after refreshing `/chat` | `vercel.json` rewrite missing from the deployed commit. |
| Vercel build: `ERR_PNPM…` / lockfile errors | An old `pnpm-lock.yaml` is still in the repo. This project uses **npm** only (`package-lock.json`). Also clear any custom *Install Command* in Vercel → Settings → Build & Development. |
| Site says "Supabase is not configured" | `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` missing in Vercel → add, then Redeploy. |
| Site says "VITE_API_URL is not set" | Add `VITE_API_URL` in Vercel → Redeploy. |
| Render: `Exited with status 1`, "Invalid environment configuration" | A variable is missing in Render → Environment. |
| Render log shows `pnpm` / `vite build` | That service is not the Blueprint one (it builds the frontend from the repo root). Delete it and create the Blueprint. |
| Browser console: CORS error | `CORS_ORIGINS` is not exactly your Vercel URL → fix it in Render. |
| "Could not reach the Carewise server" on first try | Render's free tier was asleep; wait ~60 s and retry. |
| "Please confirm your email first" | Supabase *Confirm email* is on → click the email link, or turn it off for development. |
| Reset/confirm email links open `localhost` | Supabase *Site URL* is still localhost. |
| Chat/AI errors | Run `cd server && npm run check` with real keys in `server/.env`. |
