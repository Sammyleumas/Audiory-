# Audiory

Audiory is a private, AI-powered personal audiobook creation and listening platform. Upload personal PDF, DOCX, EPUB, or TXT books, detect chapters and metadata automatically, generate natural or immersive narration with real speech synthesis, listen offline via PWA storage, and keep your listening progress synchronized across devices.

## Key Features

- **Private Personal Library**: Isolated per-account cloud library protected by Firebase Authentication and strict Firestore security rules.
- **Document Extraction**: Supports PDF, DOCX, EPUB, and TXT up to 25 MB, with scanned-PDF detection and automatic chapter heading recognition (falling back cleanly to continuous audiobooks when no chapters exist).
- **Natural & Immersive Narration**: Server-side chunked text-to-speech (`gemini-3.8-flash-lite-tts` via `@google/genai`) with 5 voices, real WAV assembly, and procedural Web Audio API soundscapes exclusively in Immersive mode.
- **Audiobook Player**: Playback speed (`0.75x–2.0x`), sleep timer (`5–60 min`, `End of chapter`, active cancel pill), chapter completion indicators, continuous-book transport mode, Narration volume control, and editable timestamp bookmarks.
- **Offline Listening & PWA**: Installable Progressive Web App with service worker caching, full-book IndexedDB audio downloads, independent local-copy removal, browser storage quota reporting, and timestamp-based offline-to-cloud progress synchronization.
- **Full Audiobook Downloads**: Download individual chapters or merge ready chapters into a single complete WAV file on demand.
- **Custom Covers & Background Atmospheres**: Upload custom cover images (PNG, JPEG, or WebP up to 5 MB) and looping custom atmosphere sounds (MP3, WAV, M4A, or OGG up to 15 MB) for Immersive mode.
- **Server-Side 7-Day Free Trial & Subscriptions**: Exact 7-day trial calculated strictly from server timestamps, protected against resets by immutable normalized email hash and UID tracking, with configurable payment provider and signed webhook endpoints.
- **Administration Console**: Verified-admin Overview (live health, storage probes, trial/subscriber KPIs), Subscriptions monitoring tab (with verified webhook log), User enable/disable controls, Audio Job filtering with duplicate-safe retry resets, and an immutable `adminAuditLogs` trail.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, `vite-plugin-pwa`, IndexedDB offline audio cache.
- **Backend**: Express (`server.ts`) handling document extraction, authenticated server-side Gemini TTS synthesis, HMAC-signed private audio/cover/ambience streaming (HTTP `206` Range requests), server-side 7-day trial & billing state (`data/billing/store.json`), verified webhook ingestion (`POST /api/billing/webhook`), and real admin health/storage probes.
- **Auth & Data**: Firebase Authentication (Google Sign-In + Email/Password registration, sign-in, password reset, and email verification) + Cloud Firestore (`firebase-blueprint.json` and `firestore.rules`).

## Environment Variables

Copy `.env.example` to `.env` for local development (never commit real secrets):

- `GEMINI_API_KEY` *(required, server-side only)*: Gemini API key used for book metadata identification and text-to-speech generation.
- `APP_URL` *(auto-injected in hosted environments)*: Public URL of the running application.
- `AUDIO_SIGNING_SECRET` *(optional, recommended for production)*: Stable random secret used to HMAC-sign short-lived private audio/cover/ambience streaming URLs across server restarts.
- `BILLING_PROVIDER` *(server-side only)*: Set to `paystack`, `flutterwave`, `stripe`, or `none` (default until connected).
- `BILLING_WEBHOOK_SECRET` *(server-side only, min 16 chars)*: Secret used to cryptographically verify `POST /api/billing/webhook` signatures (`x-paystack-signature`, `verif-hash`, `stripe-signature`, or `x-audiory-signature`).
- `PAYSTACK_SECRET_KEY` / `FLUTTERWAVE_SECRET_KEY` / `STRIPE_SECRET_KEY` *(server-side only)*: Secret key for the chosen billing provider. Never prefix these with `VITE_`.

### External Configuration Notes
1. **Email/Password Authentication**: Enable the Email/Password sign-in provider in the Firebase Console under Authentication → Sign-in method.
2. **Live Subscriptions & Checkout**: No fake prices or simulated charges are included. Set `BILLING_PROVIDER`, its server secret key, and `BILLING_WEBHOOK_SECRET`, then point your provider's webhook URL to `https://<your-domain>/api/billing/webhook`.
3. **Persistent Storage**: Deploy `server.ts` on a persistent Node.js host with writable storage mounted for `data/audio/`, `data/covers/`, `data/ambience/`, and `data/billing/`.

## Local Development

```bash
npm install
npm run dev
```

The Express + Vite server listens on `http://localhost:3000`.

## Building for Production

```bash
npm run lint
npm run build
npm start
```

> **Deployment Note**: Because document extraction and chunked audiobook narration can run longer than typical short-timeout serverless limits, deploy the Node.js server (`server.ts`) to a persistent runtime (such as Google Cloud Run, Railway, Fly.io, or a container host) with writable storage mounted for `data/audio/`. If you deploy to serverless hosting, pair the frontend with a persistent backend worker and object storage for audio files.

## Security Safeguards

- `GEMINI_API_KEY` is never exposed to client code; all TTS and metadata calls proxy through `/api/*`.
- Private audio files are stored outside `public/` under path-confined directories and streamed only via short-lived HMAC-signed URLs bound to `(uid, bookId, chapterId)`.
- Firestore security rules enforce default-deny, owner-only access on books/chapters/bookmarks, field allowlists, and verified-admin privileges (`email_verified == true`) for `/users` management and immutable `/adminAuditLogs`.
- Review `firestore.rules` and configure a stable `AUDIO_SIGNING_SECRET` before opening the app broadly.

## Pre-Launch Testing Checklist

1. Sign in with Google, confirm library loads empty/private, and toggle Light/Dark themes.
2. Upload a real PDF, DOCX, EPUB, and TXT file; confirm chapter detection and continuous-book fallback.
3. Generate both Natural and Immersive audiobooks; verify real WAV playback, speed controls, sleep timer cancellation, bookmark create/edit/jump/delete, and volume/ambience separation.
4. Save a ready book for offline listening, disable network, verify playback continues from IndexedDB, and confirm queued progress syncs when reconnecting.
5. Remove a local offline copy from Profile and confirm the cloud book remains intact.
6. Verify `/api/health` returns `storageWritable: true` and `ttsConfigured: true`, and verify unauthenticated requests to `/api/audio/download-full` and `/api/admin/storage-summary` return `401`.
7. As a verified admin, inspect Overview, Users (disable/re-enable test account), Jobs (reset failed job), and Audit Log entries.
