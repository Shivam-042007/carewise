# Carewise: Supabase + Gemini setup

```
React app ──(Supabase access token)──▶ Express API (server/) ──▶ Supabase Postgres + Storage   (secret key, server only)
   │                                         └────────────────▶ Gemini API                      (key never reaches the browser)
   └── Supabase Auth (email + password) directly from the browser, using the publishable key
```

## 1. Supabase project (≈10 min)
1. https://supabase.com/dashboard → **New project** (region: *South Asia (Mumbai)* is closest for India). Wait for it to finish provisioning.
2. **Create the tables:** left menu **SQL Editor → New query**, paste the whole of `server/supabase/schema.sql`, click **Run**.
   You should see *Success. No rows returned*. This creates `profiles`, `conversations`, `messages`, `reports`, turns on Row Level Security, and creates the private `reports` storage bucket.
3. **Email sign-in:** **Authentication → Sign In / Providers → Email** is on by default.
   - While developing, turn **Confirm email** *off* so a new account can sign in immediately.
   - For real users leave it **on** and set up your own mail provider under **Authentication → SMTP Settings** (Resend, Brevo, …). The built-in sender is for testing only: it is heavily rate-limited and may not deliver to arbitrary addresses.
4. **Authentication → URL Configuration:**
   - *Site URL*: `http://localhost:3000` (change to your real domain when you deploy)
   - *Redirect URLs*: add `http://localhost:3000/**` and later `https://your-domain.com/**`
   (needed for the confirmation and password-reset links to land back in your app)
5. **Project Settings → API Keys**. Copy:
   - **Project URL** → both `.env` files
   - **Publishable key** (`sb_publishable_…`) → **frontend** `.env`
   - **Secret key** (`sb_secret_…`) → **server** `.env` only.
   (If you only see *Legacy* keys, use `anon` for the frontend and `service_role` for the server. They work the same.)

## 2. Run the API
```bash
cd server
cp .env.example .env        # Windows: copy .env.example .env   then fill in the values
npm install
npm run check               # ← tells you exactly what is wrong, if anything
npm run dev                 # http://localhost:8080
```
`npm run check` verifies the four tables, the secret key, the private storage bucket and a live Gemini call, and prints a fix for each ✘.
Open http://localhost:8080 in a browser: you should see `{"name":"carewise-api","ok":true}`.
With `npm run dev` every request the app makes is printed in this terminal (`POST /api/conversations/… → 200`), so you can see whether the frontend is reaching the server.

## 3. Run the app
```bash
# in the project root
npm uninstall firebase
npm install @supabase/supabase-js react-markdown
cp .env.example .env        # fill in VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev                 # http://localhost:3000   (restart it after editing .env)
```
Add `.env` to your `.gitignore`.
**You are running the new app if** the sign-in button says *Sign in to Carewise*, there is no "demo" wording, and chat shows *Powered by Gemini*.

## 4. Troubleshooting
| You see | Cause / fix |
|---|---|
| Old "front-end preview", "Sample responses only", "Create demo account" text | The new files were not copied over, or the dev server is serving an old build. Copy the files, stop `npm run dev`, start it again, hard-refresh (Ctrl+Shift+R). |
| "Supabase is not configured yet" | `.env` in the **project root** is missing the two `VITE_SUPABASE_…` values, or you did not restart `npm run dev`. |
| "Could not reach the Carewise server at http://localhost:8080" | The API is not running (`cd server && npm run dev`), or `VITE_API_URL` is wrong. |
| Nothing happens / CORS error in the browser console | Add the exact origin shown in the console to `CORS_ORIGINS` in `server/.env` and restart the API (the API also prints `[cors] blocked origin …`). |
| "Please confirm your email first" | *Confirm email* is on. Click the link in the email, or turn it off for development. A *Resend* link appears on the sign-in form. |
| "The database tables are missing" | Run `server/supabase/schema.sql` (step 1.2). |
| "The server could not sign in to Supabase" | `SUPABASE_URL` / `SUPABASE_SECRET_KEY` wrong. Run `npm run check`. |
| Chat shows an error, `npm run check` fails on Gemini | Wrong/missing `GEMINI_API_KEY`, or `GEMINI_MODEL` not available to your key. |
| Reset/confirmation link goes to the wrong site | Fix *Site URL* and *Redirect URLs* (step 1.4). |

## 5. Deploy (Render)
- New **Web Service** → root directory `server`, build `npm install && npm run build`, start `npm start`, health check `/health`.
- Add the variables from `server/.env.example` in the dashboard (`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `GEMINI_API_KEY`, `CORS_ORIGINS=https://your-frontend`).
- Frontend: set `VITE_API_URL` to the Render URL, and add your frontend domain to Supabase *Site URL / Redirect URLs*.
- Render's free tier sleeps when idle (first request ≈ 30–60 s).

## API (all under `/api`, header `Authorization: Bearer <Supabase access token>`)
| Method & path | Purpose |
|---|---|
| `GET /me` | current user (profile row is created on first call) |
| `PUT /me/profile` · `PUT /me/name` | health details (DOB, sex, height, weight, blood group, allergies, conditions) |
| `PUT /me/diagnosis` · `DELETE /me/diagnosis` | edit / clear last diagnosis |
| `DELETE /me` | delete account + all data + photos |
| `GET/POST /conversations` · `GET/PATCH/DELETE /conversations/:id` | chat history |
| `POST /conversations/:id/messages` | **SSE stream**: `meta → [safety] → delta* → done \| error` |
| `POST /reports` (multipart `image`, optional `note`, `conversationId`, `language`) | analyse report/prescription |
| `GET /reports` · `GET /reports/:id` · `GET /reports/:id/image` · `DELETE /reports/:id` | document history |

## Security model
- The browser holds only the **publishable** key. All four tables have Row Level Security on and *no policies*, and their privileges are revoked from `anon`/`authenticated`, so the browser cannot read or write health data directly. Only this API (secret key) can, and it filters every query by the signed-in user's id.
- Report photos are in a **private** bucket, served only through the API.
- Deleting an account removes the auth user, which cascades to every row, and deletes the photos.
- Red-flag wording triggers a **fixed** emergency banner plus a prompt instruction for Gemini to lead with urgent-care advice. Set `EMERGENCY_NUMBER` / `CRISIS_HELPLINE_TEXT` for your region.
- "Last diagnosis" comes from documents only, labelled *stated in the document* or *AI-suggested*, and the user can edit or remove it. Gemini is called with `store: false`.
- **Before real users:** health data is sensitive. Use the paid Gemini API tier (free-tier data may be used by Google to improve products; check the current terms), add a privacy policy and consent text, and review against India's DPDP Act. This is an information tool, not a medical device.

## Tests
`npm test` (no network needed) runs unit + HTTP tests. `npm run check` tests your live setup.
`test-integration/run.sh` (optional, Linux) runs the real SQL schema and the real database layer against a local PostgreSQL + PostgREST.
