# Deploying Scan2Print AI

Scan2Print AI has two parts:
1. **`/service`** (Python FastAPI + `trimesh` + PrusaSlicer CLI) → Deploy via **Docker** on **Render** (or Railway).
2. **`/web`** (Next.js frontend + API routes) → Deploy on **Vercel**.

---

## Step 1: Push to GitHub
Make sure `web/.env.local` is NOT tracked (it is already in `.gitignore`):
```powershell
cd D:\scan2print
git status
git add .
git commit -m "Add Sphere, Scan Mode, and deployment config"
git push
```

---

## Step 2: Deploy `/service` on Render (Docker)
1. Go to [render.com](https://render.com) → **New +** → **Web Service**.
2. Connect your GitHub repository.
3. Configure:
   - **Root Directory**: `service`
   - **Language / Runtime**: `Docker`
   - **Instance Type**: Free (or Starter)
4. Click **Create Web Service**.
5. Once deployed, copy your service URL (for example: `https://scan2print-service.onrender.com`).
6. Test it by opening `https://scan2print-service.onrender.com/docs` in your browser.

---

## Step 3: Deploy `/web` on Vercel
1. Go to [vercel.com](https://vercel.com) → **Add New Project** → import your GitHub repository.
2. Set **Root Directory** to `web`.
3. Under **Environment Variables**, add:
   - `DATABASE_URL` — your Neon PostgreSQL connection string
   - `JWT_SECRET` — a long random string
   - `GEMINI_API_KEY` — your Google AI Studio key
   - `GEMINI_MODEL` — e.g. `gemini-2.5-flash` (or your chosen model)
   - `PYTHON_SERVICE_URL` — your Render URL from Step 2 (no trailing slash)
4. Click **Deploy**.

> **Note on Render Free Tier**: Free Render services sleep after 15 minutes of inactivity, so the first slice/scan request after idle may take ~30–50 seconds to wake up.
