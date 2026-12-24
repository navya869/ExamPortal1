# EXAM PORTAL

A responsive examination-practice website with account-backed timed attempts, saved answers, and detailed results.

## Run locally

Use Node.js 22.x, 24.x, or 26.x and install the frontend dependencies from the repository root:

```sh
npm install
npm run dev
```

In a second terminal, install and start the Express backend:

```powershell
Set-Location backend
npm install
# Configure backend\.env with MONGODB_URI and JWT_SECRET.
npm run dev
```

The backend reads `MONGODB_URI`, `JWT_SECRET`, optional `PORT`, and optional `CORS_ORIGINS` from `backend\.env` (the default port is 5000). Keep credentials out of source control. The root Vite configuration proxies `/api` requests to `http://localhost:5000`. The frontend uses same-origin `/api` requests by default; `VITE_API_BASE_URL` is only needed when the API is deployed on a separate host.
The Express server starts even if MongoDB is temporarily unavailable and retries the connection every 10 seconds. While disconnected, database-backed API requests return JSON `503` responses; check `http://localhost:5000/api/health` for database status.

To create or promote an administrator account, run this from `backend\`:

```powershell
npm run admin:create
```

The command prompts for an email. It creates a new admin with a hidden, hashed password, or asks you to confirm promotion of an existing account. Promotion preserves a valid existing password hash; if that hash is missing or invalid, the command prompts you to set a new password.

Password recovery requires SMTP settings in `backend\.env`: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, and `PUBLIC_BASE_URL`. For local development, set `PUBLIC_BASE_URL` to `http://127.0.0.1:5173`; production must use the trusted HTTPS site URL. Without these settings, recovery returns an unavailable response. Reset tokens are stored as hashes, expire after one hour, are single-use, and requests are limited to one email per account per minute.

The admin dashboard screen is available at `/admin` for accounts with the `admin` role. The Express backend implements student performance, activity, paper editing, and metric-detail APIs. Payment reports and checkout are not implemented, so those metrics remain unavailable.

Run frontend checks with `npm test`, `npm run lint`, and `npm run build`; run backend checks from `backend\` with `npm test`.

## Deployment

The site supports these two deployment layouts:

### Vercel frontend + Render backend

The repository-root `vercel.json` deploys the Vite frontend only. `/admin` and nested `/admin/*` paths rewrite to the SPA entry point so direct visits and refreshes load the app. The Express backend is a separate Render web service defined in `render.yaml`; Vercel does not run that backend for this configuration.

1. Create a Render service from this repository using the `render.yaml` Blueprint. Set `MONGODB_URI`, `JWT_SECRET`, and `CORS_ORIGINS` in the Render service environment. Set `CORS_ORIGINS` to the exact HTTPS origin(s) of the Vercel site, comma-separated, with no paths. The blueprint sets `COOKIE_SAME_SITE=none` for the cross-site Vercel-to-Render cookie and `NODE_ENV=production`.
2. In MongoDB Atlas, create a least-privilege database user for the app and allow the Render service's outbound IP addresses (or static egress addresses supported by the selected Render plan). Do not use `localhost` or expose the connection string to the browser.
3. In Vercel, keep the project root at the repository root and use the Vite framework. Set the build environment variable `VITE_API_BASE_URL` to the Render service origin only (for example `https://<service>.onrender.com`, without `/api` or a trailing slash). It is a public API origin, not a secret. Do not set `MONGODB_URI`, `JWT_SECRET`, or SMTP credentials in Vercel's frontend build environment.
4. Configure `MONGODB_URI` and a unique `JWT_SECRET` in Render's production environment; generate a secret with `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`. Never put it in `VITE_*` variables. Provision the first administrator from a trusted terminal that can reach the database using `npm run admin:create` in `backend/`, or from the backend host's shell if available. Redeploy both services after changing configuration.
5. Gmail password recovery is preconfigured in `render.yaml` for `kuninavya@gmail.com` using `smtp.gmail.com:587`. Before enabling it, turn on Google 2-Step Verification and create an App Password; enter that value as `SMTP_PASSWORD` in Render's backend environment (never use the regular Gmail password). Set `PUBLIC_BASE_URL` there to the deployed HTTPS frontend origin. The app returns recovery unavailable until both values are present.

### Netlify frontend + function backend

Use the repository root as the Netlify base directory. `netlify.toml` builds the Vite frontend into `dist`, packages the Express app as a Netlify Function, and proxies same-origin `/api/*` requests. Leave `VITE_API_BASE_URL` unset for this layout. Add `MONGODB_URI`, `JWT_SECRET`, and `NODE_ENV=production` to the Netlify environment with Function scope; add `CORS_ORIGINS` only if another origin will call the API. Add the SMTP variables above only if password recovery should work. Redeploy after changing variables. If the site is intended to be public, disable Netlify Team protection.

For Netlify, verify the site URL's `/api/health`; for Vercel + Render, verify the Render service origin's `/api/health`. A healthy backend responds with HTTP 200 and `"database":"connected"`. HTTP 503 means a required runtime secret is absent or the database is unavailable; check backend runtime logs, Atlas network access, and the environment-variable scope. Vite's `localhost:5000` proxy is for local development only.

`MONGODB_URI`, `JWT_SECRET`, and SMTP credentials are backend-only secrets. `CORS_ORIGINS` is a comma-separated allowlist of exact browser origins. `COOKIE_SAME_SITE` defaults to `lax`; use `none` only with HTTPS when the frontend and backend are on different sites. `PORT` is supplied by the backend host. The Vercel project in this repository is intentionally frontend-only; deploy its API separately using the Render blueprint or another Node.js host.

Before accepting public traffic, configure host/WAF rate limits for registration, login, and password recovery. This repository does not use a process-local rate limiter because it would not reliably protect serverless or scaled backend instances.

## Account-backed practice

The student portal includes 50 free practice papers across JEE, quantitative aptitude, logical reasoning, general aptitude, and competitive exams. Student attempts, selected answers, review marks, focus warnings, result summaries, profile preferences, bookmarks, recent papers, and study plans are saved to MongoDB under the authenticated account. Login, logout, portal entry/exit, paper views, question-answer changes, submissions, and paper edits are recorded as activity events. On first sign-in, older local attempts with a matching student account ID and preferences with a matching account email are imported once. Unmatched attempts are left untouched rather than attributed to a different account.

At `/admin`, an authenticated administrator can review paginated student performance, mistakes, and each student's login-to-exit activity timeline. Paper edits, drafts, and scheduled publications are stored in MongoDB; scheduled papers become available to students automatically at the selected time. Payment orders and purchase reporting are not implemented by the current Express backend, so payment metrics are intentionally unavailable.

The timer, answer key, and scoring are client-side and can be inspected or changed by the user. Dashboard scores and mistakes are for practice progress reporting, not tamper-resistant or independently verified assessment. Passwords and JWTs are not included in activity records. Optional camera preview and face-direction analysis stay in the page; camera video or biometric data is not uploaded or stored.

Pro prices are illustrative. The current frontend contains a Razorpay checkout flow, but this repository's backend does not implement order creation or payment verification; paid-paper purchases and payment reports are therefore not production-ready and must not be enabled or represented as verified until backend payment endpoints and provider credentials are implemented. Password recovery requires the SMTP configuration above. The app has not been load-tested to certify 1,000 simultaneous users: actual capacity depends on hosting limits, database size and connection pooler, and the email provider. Run a production-like load test and configure provider rate limits/monitoring before promising that capacity. Do not use browser-scored practice results for high-stakes assessment.

Fullscreen and tab-visibility checks are best-effort browser features; they cannot prevent or reliably prove cheating. Camera preview and optional face-direction estimates require explicit browser permission and stay in the page. Video is not recorded or uploaded. Face-direction checks do not verify identity or eye gaze and may produce false warnings. Users can take the exam without enabling the camera.

## Project layout

```text
public/images/             Local study photography for the landing page
public/models/             Optional face-direction model
backend/
  config/db.js             MongoDB connection
  controllers/              Authentication and password recovery
  middleware/               Cookie JWT and role authorization
  models/                   Users, attempts, sessions, activity, and papers
  routes/                   Authentication, student persistence, and admin APIs
  scripts/createAdmin.js    Terminal admin provisioning
src/
  data/catalog.js          Public landing page and pricing-preview content
  data/localPapers.js      Free practice paper bank
  portal/LocalPortal.jsx   Exam runner and account persistence
  portal/localExamStore.js Scoring and practice progress calculations
  admin/AdminDashboard.jsx Admin reporting, payments, and paper scheduling
  portal/facePose.js       Optional local face-orientation estimate
  portal/portal.css        Practice portal and exam styles
  App.jsx                  Landing page and portal entry
```
