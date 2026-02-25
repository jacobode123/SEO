# SEO Readiness Checker

Production-ready SEO scanning web app built for **Vercel** using:
- Frontend: **React 18 + TypeScript + Vite + TailwindCSS**
- Backend: **Vercel Serverless Functions** (TypeScript) + **Cheerio** + native `fetch`

✅ No Express server  
✅ No `app.listen()`  
✅ Deploys cleanly to Vercel

---

## Folder Structure

- `/api`
  - `scan.ts` — POST `/api/scan` scans a URL and returns structured SEO checks + score.
  - `health.ts` — GET `/api/health` health endpoint.

- `/frontend`
  - Vite React app that calls `/api/scan` and renders the report.

---

## Installation

From the repository root:

```bash
npm install
cd frontend
npm install
```

---

## Local Development

### Option A (recommended): Use Vercel Dev

```bash
# from repo root
npx vercel dev
```

### Option B: Run Vite only (frontend)

1) Start the backend with Vercel Dev in one terminal:
```bash
npx vercel dev
```

2) Start the frontend in another terminal:
```bash
cd frontend
npm run dev
```

`frontend/vite.config.ts` includes a proxy so `/api/*` routes to `http://localhost:3000`.

---

## Environment Variables

Frontend uses:
- `VITE_API_BASE_URL=/api`

Locally create `frontend/.env`:
```bash
VITE_API_BASE_URL=/api
```

On Vercel: add `VITE_API_BASE_URL` in Project → Settings → Environment Variables.

The app defaults to `/api` if `VITE_API_BASE_URL` is not set.

---

## Deployment on Vercel

1. Push this repository to GitHub.
2. Import into Vercel.
3. Ensure `vercel.json` is at repo root (included).
4. (Recommended) Set `VITE_API_BASE_URL=/api` in Vercel env vars.
5. Deploy.

Vercel will:
- Build frontend using the `buildCommand`
- Serve static output from `frontend/dist`
- Serve serverless endpoints from `/api/*`

---

## API

### Health
GET `/api/health`

### Scan
POST `/api/scan`

Body:
```json
{ "url": "https://example.com" }
```
