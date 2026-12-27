# Deploying Audiory on Vercel

Audiory includes the files needed to build and deploy directly on Vercel:

- **`vercel.json`** — Configures the Vite build (`dist/`), routes `/api/*` to the serverless Express handler, sets SPA fallback rewrites, security headers, and PWA cache headers.
- **`api/index.ts`** — Vercel serverless entry point exporting the shared Express app (`server/app.ts`) without calling `app.listen()`.
- **`server/storage/dataRoot.ts`** — Automatically uses `/tmp/audiory-data` on Vercel so serverless functions do not fail on the read-only project root.
- **`.vercelignore`** — Excludes `.env*`, local `data/`, and `.vercel/` files from uploads.

## 1. Environment Variables in Vercel

Add these in **Vercel Project → Settings → Environment Variables**:

| Variable | Required | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Server-side key for metadata extraction and Gemini 3.8 TTS narration. |
| `AUDIO_SIGNING_SECRET` | Yes (on Vercel) | Stable random string (32+ chars) so signed audio, cover, and ambience URLs remain valid across serverless instances. |
| `APP_URL` | Recommended | Your deployed Vercel URL (e.g., `https://your-app.vercel.app`). |
| `BILLING_PROVIDER` | Optional | `none` (default), `paystack`, `flutterwave`, or `stripe`. |
| `BILLING_WEBHOOK_SECRET` | Optional | Minimum 16-char secret for verifying `POST /api/billing/webhook` signatures. |
| `PAYSTACK_SECRET_KEY` / `FLUTTERWAVE_SECRET_KEY` / `STRIPE_SECRET_KEY` | Optional | Only needed for your chosen billing provider. |

Never prefix any of these secret variables with `VITE_`.

## 2. Firebase Console Checklist

1. Go to **Firebase Console → Authentication → Settings → Authorized domains** and add your Vercel domain (e.g., `your-app.vercel.app` and any custom domain).
2. Under **Authentication → Sign-in method**, ensure **Google** and **Email/Password** are enabled.

## 3. Deploy Commands

You can either connect your GitHub repository in the Vercel dashboard (recommended) or deploy via the CLI:

```bash
npm i -g vercel
vercel
vercel --prod
```

## 4. Important Production Notes for Vercel

Because Vercel Functions are serverless and stateless:

- **Ephemeral `/tmp` storage**: Generated chapter WAV files, uploaded covers, custom ambience sounds, and `billing/store.json` written to `/tmp/audiory-data` are cleared on cold starts and are **not shared** between concurrent function instances. For durable production storage, move audio/covers/ambience to object storage (e.g., Firebase Storage, Cloudflare R2, or S3) and trial/billing records to a managed database (e.g., Firestore via service account credentials or PostgreSQL).
- **Request size & duration limits**: Vercel Functions enforce a 4.5 MB request body limit on serverless payloads (uploads larger than 4.5 MB such as big PDFs or ambience files need direct-to-object-storage signed uploads) and a 60-second execution limit (`maxDuration: 60` in `vercel.json`). Long multi-chunk audiobook chapters are best processed by a persistent Node.js backend host (Cloud Run, Railway, Fly.io) or background worker.
- **Health check**: After deploying, visit `https://<your-domain>/api/health` to confirm `ok: true`, `ttsConfigured: true`, `runtime: "vercel-serverless"`, and `storageWritable: true`.
