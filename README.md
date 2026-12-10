# LostLink AI — Backend

A privacy-preserving, multi-agent lost & found recovery backend for a campus.
It matches found items to lost reports, verifies ownership with private-detail
questions before revealing anything sensitive, and hands items over with a
single-use pickup code.

Built with **Node.js 20+, TypeScript, Express 5, Zod, Vitest**. Runs fully
offline out of the box; plugging in a Gemini API key upgrades photo analysis
without changing any other code.

---

## Quick start

```bash
cd lostlink-ai
npm install
cp .env.example .env      # optional in development; secrets are generated
npm run dev               # http://localhost:8787
```

Open <http://localhost:8787> for the bundled frontend, or
<http://localhost:8787/api/health> for the API.

The bundled UI (`public/index.html` + `public/app.js` + `public/styles.css`) is
fully API-backed: every score, pickup code, fraud flag and dashboard row is
fetched from the live server. There are no hard-coded percentages or demo
answers in the client.

```bash
npm run demo              # narrated end-to-end workflow in the terminal
npm test                  # 65 tests
npm run typecheck
npm run lint              # ESLint (typescript-eslint)
npm run format:check      # Prettier check
npm run build && npm start
```

> Windows PowerShell: use `npm.cmd` if script execution is disabled.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start with hot reload (`tsx watch`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm test` | Run the Vitest suite |
| `npm run test:coverage` | Coverage report |
| `npm run demo` | In-process walkthrough of the full workflow |
| `npm run typecheck` | Strict TypeScript check, no emit |
| `npm run lint` | ESLint over `src`, `tests`, `scripts` |
| `npm run format` | Prettier write for TypeScript sources |

---

## Architecture

```
                     ┌──────────────────────────────────────────────┐
 HTTP (Express 5)    │  helmet · CORS allow-list · rate limits      │
 ───────────────────▶│  Zod validation · request ids · JSON errors  │
                     └───────────────┬──────────────────────────────┘
                                     │
                     ┌───────────────▼──────────────────────────────┐
                     │              Supervisor Agent                │
                     │   owns the workflow + match state            │
                     └───┬───────────┬───────────┬──────────────┬───┘
                         │           │           │              │
                  ┌──────▼───┐ ┌─────▼─────┐ ┌───▼────────┐ ┌───▼─────────┐
                  │  Intake  │ │ Matching  │ │Verification│ │ Notification│
                  │ Gemini / │ │ weighted  │ │ 3 questions│ │  in-app     │
                  │ heuristics│ │ signals   │ │ 2 attempts │ │  inbox      │
                  └──────────┘ └───────────┘ └───┬────────┘ └─────────────┘
                                                 │
                                       ┌─────────▼─────────┐
                                       │   Recovery Agent  │
                                       │ pickup code mint  │
                                       │ atomic single-use │
                                       │ signed photos     │
                                       └───────────────────┘
                                                 │
                                       ┌─────────▼─────────┐
                                       │   Store (interface)│
                                       │ file / memory      │
                                       └───────────────────┘
```

| Agent | Responsibility |
| --- | --- |
| **Intake** | Splits a submission into public traits vs. owner-only details. Uses Gemini vision when configured, otherwise deterministic heuristics. |
| **Matching** | Scores every found/lost pair, assigns `auto` / `review` / `hidden`. |
| **Verification** | Builds 3 non-public questions and grades answers. Never returns expected answers. |
| **Notification** | Writes an in-app notification for matches, approvals, verification and handover. |
| **Recovery** | Mints hashed, expiring, single-use pickup codes; redeems them atomically; issues signed photo tokens. |
| **Supervisor** | Orchestrates the graph, persists match state, handles admin review and the dashboard. |

The persistence boundary is `src/store/repository.ts`. Two adapters ship today:

- `MemoryStore` — reference implementation with atomic `consumePickup`, used by
  the test suite (`NODE_ENV=test` forces it).
- `FileStore` — durable JSON snapshot written atomically (temp file + rename)
  after every mutation, rehydrated on boot. Enabled by default outside tests
  (`STORE_BACKEND=file`, `DATA_FILE=data/lostlink.json`). A corrupt snapshot is
  moved aside as `*.corrupt` instead of blocking boot.

A Firestore/Postgres adapter only needs to implement the same interface.

---

## Matching model

```
Normal (both sides have a photo)
  0.40 · image + 0.30 · text + 0.15 · location + 0.15 · time

No photo on at least one side
  0.00 · image + 0.50 · text + 0.25 · location + 0.25 · time
```

| Signal | Rule |
| --- | --- |
| **Image** | Category match + colour/material/feature overlap, computed from structured visual attributes. |
| **Text** | Weighted Dice overlap over normalised tokens; colours, materials, "sticker", "scratch", "engraved" count double. Common synonyms (`purse → wallet`, `airpods → earbuds`, `backpack → bag`) are folded. |
| **Location** | Same campus building = `1.0`; otherwise linear decay to `0` at 2 km. |
| **Time** | Exponential decay from the reported loss: `exp(-minutes / 180)`. Found before lost = `0` and the pair is hidden. |

| Band | Score | Behaviour |
| --- | --- | --- |
| `auto` | ≥ 0.75 **and** verifiable online | Claimant can start verification immediately. |
| `review` | 0.55 – 0.749, or auto score without 3 private details | Routed to the security desk dashboard. |
| `hidden` | < 0.55, or impossible timeline | Never surfaced or persisted as a public match. |

Scores are computed live at runtime — the seeded demo produces **86%** and
**58%** for the two black wallets, not hard-coded values.

---

## Recovery flow

```
found item ──▶ match (auto) ──▶ 3 questions ──▶ pass? ──▶ pickup code ──▶ handover
                                   │  ▲                        │
                                   │  └── retry (1 left)       └── single use
                                   └── 2 failures ──▶ fraud flag + lock
```

- **3 questions**, at least **2 correct** to pass (`ceil(total × 2/3)`).
- **2 attempts** per session. Exhausting them sets `flagged`, writes a fraud
  flag, and locks the session and match.
- A detail is eligible for a question only if its answer is **not** already in
  the public traits (so the quiz never asks something visible on the listing).
- Passing mints `LNK` + 6 unambiguous characters (e.g. `LNKV72284`), stored
  only as a SHA-256 hash with a server-side pepper. TTL defaults to 24 hours.
- Redeeming the code atomically marks it used, flips the item to `recovered`
  and the lost report to `closed`. A second attempt returns `409`.
- Photos require a verified session; the server mints a short-lived HMAC token
  (`10 min` default) bound to the item **and** session.

---

## API

All endpoints are under `/api`. Errors use:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid body",
    "details": [{ "path": "notes", "message": "..." }],
    "requestId": "..."
  }
}
```

Every response carries `x-request-id`.

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/health` | Liveness + vision provider status |
| `GET` | `/meta` | Weights, thresholds, agents, limits |
| `POST` | `/found` | Found intake; multipart `photo` or JSON `photoBase64` |
| `POST` | `/lost` | Lost report; requires claimant identity |
| `GET` | `/matches` | `?lostReportId=` or `?claimantId=` |
| `GET` | `/found/:id` | Public projection only |
| `GET` | `/found/:id/image` | Requires `?token=` from a passed session |
| `POST` | `/verify/start` | `{ matchId }` → questions + session |
| `GET` | `/verify/:sessionId` | Session state + questions while pending |
| `POST` | `/verify/:sessionId/answers` | `{ answers: [{ questionId, answer }] }` |
| `POST` | `/verify/:sessionId/image-token` | Only after ownership passes |
| `POST` | `/handover` | `{ code, desk? }` |
| `GET` | `/notifications` | `?recipient=` |
| `GET` | `/cases/:caseId/trace` | Agent audit trail |
| `GET` | `/admin/dashboard` | **`x-admin-key` required** |
| `POST` | `/admin/matches/:id/review` | `{ decision: "approved" \| "rejected" }` |
| `POST` | `/admin/reset` | Reseed demo data; disabled in production |

### Claimant identity

Send `x-claimant-id: <id>` (or `claimantId` in the body/query). The seeded demo
cases use `demo-claimant`. In development an anonymous request falls back to
`demo-claimant`; in production a claimant identity is mandatory. **This header
is a demo stand-in, not authentication** — see the production notes.

### Examples

Submit a found item (multipart):

```bash
curl -X POST http://localhost:8787/api/found \
  -F "location=Library" \
  -F "dropOffDesk=Main Security Desk" \
  -F "notes=Black leather bifold wallet found near the printers. Blue sticker inside, initials R, bottom corner torn." \
  -F "photo=@wallet.jpg"
```

Submit a lost report:

```bash
curl -X POST http://localhost:8787/api/lost \
  -H "content-type: application/json" \
  -H "x-claimant-id: demo-claimant" \
  -d '{
    "description": "Lost my black leather wallet in the library. It has a blue sticker inside.",
    "location": "Library",
    "contact": "student@campus.edu"
  }'
```

Find matches, verify, collect:

```bash
# 1. List matches for a claimant or a lost report
curl "http://localhost:8787/api/matches?claimantId=demo-claimant"

# 2. Start verification (use a matchId from step 1)
curl -X POST http://localhost:8787/api/verify/start \
  -H "content-type: application/json" \
  -H "x-claimant-id: demo-claimant" \
  -d '{"matchId":"M1"}'

# 3. Submit answers
curl -X POST http://localhost:8787/api/verify/V1.../answers \
  -H "content-type: application/json" \
  -H "x-claimant-id: demo-claimant" \
  -d '{"answers":[
    {"questionId":"F1-pd-1","answer":"blue"},
    {"questionId":"F1-pd-2","answer":"R"},
    {"questionId":"F1-pd-3","answer":"torn"}
  ]}'

# 4. Redeem the single-use code returned above
curl -X POST http://localhost:8787/api/handover \
  -H "content-type: application/json" \
  -d '{"code":"LNKV72284","desk":"Main Security Desk"}'
```

Admin:

```bash
curl http://localhost:8787/api/admin/dashboard \
  -H "x-admin-key: dev-admin-key-change-me"

curl -X POST http://localhost:8787/api/admin/matches/M1/review \
  -H "content-type: application/json" \
  -H "x-admin-key: dev-admin-key-change-me" \
  -d '{"decision":"approved","note":"ID checked at the desk"}'
```

A successful pass returns:

```json
{
  "ok": true,
  "passed": true,
  "flagged": false,
  "correctCount": 2,
  "total": 3,
  "attemptsRemaining": 1,
  "pickupCode": "LNKV72284",
  "pickupExpiresAt": "2026-12-11T08:16:40.462Z"
}
```

If the item has a protected photo, the response also includes `imageToken` and
`imageUrl`; the URL only works with that token.

---

## Privacy invariants

These are enforced in code, not by convention:

1. **Allow-list DTOs.** `src/http/dto.ts` projects every public response
   explicitly. `notes`, `privateDetails`, `imageBase64`, `imageMime`, `visual`
   and claimant/contact fields are never serialised.
2. **Public/private split at intake.** Any question answer that appears in the
   public traits is removed from the quiz (`eligibleDetails`), and traits that
   repeat a private answer are stripped (`sanitisePublicTraits`).
3. **No expected answers leave the server.** Questions carry `id` + `prompt`
   only.
4. **Photos are protected by default.** `imageProtected: true` on every public
   item; bytes stream only through a signed, expiring, session-bound token.
5. **Pickup codes are never stored in plaintext.** Only a peppered SHA-256 hash
   is persisted; redemption is atomic and single-use.
6. **Fraud answers stay admin-only.** They appear only in the admin dashboard
   behind `x-admin-key`.

---

## Security checklist

- `helmet` security headers, CSP, `nosniff`, `no-referrer`, no `x-powered-by`.
- CORS allow-list from `CORS_ORIGINS` (no wildcard by default).
- Global API rate limit (180 req/min by default; disable with
  `RATE_LIMIT_ENABLED=false` for tests).
- Zod validation with field-level error details on every write.
- Uploads capped at 5 MB; MIME type derived from **magic bytes**, never from
  the client. Supports JPEG, PNG, WebP.
- Timing-safe admin key comparison via hashed `timingSafeEqual`.
- Pickup code TTL, single-use enforcement, and per-session attempt caps.
- Production startup fails if `ADMIN_KEY`, `PICKUP_CODE_PEPPER` or
  `IMAGE_TOKEN_SECRET` is missing, still a documented placeholder, or shorter
  than 16 characters. Demo seeding and reset default to off in production.
- The CSP ships with `script-src 'self'` and `script-src-attr 'none'` — the demo
  UI uses external `app.js`/`styles.css`, so **no inline script or style is
  allowed**. Only inline style *attributes* remain for the small layout, which
  production can move to classes by setting `styleSrcAttr: 'none'`.

---

## Demo dataset

`SEED_DEMO=true` (default) seeds 7 found items (`F1`–`F7`, cases
`LL-0091`–`LL-0097`) and 3 lost reports (`L1`–`L3`), including:

- two black wallets that produce an **auto** and a **review** match;
- a college ID card with fewer than three private details (manual review);
- a navy bottle already recovered;
- a lost earbuds case and lost ID card.

`npm run demo` walks the happy path (86% match → 2/3 answers → pickup code →
handover → dashboard) and the fraud path (two failures → flag → lock) on a
fresh store.

> The bundled UI is fully wired to the API: the founder intake, lost report,
> matches, verification, handover and admin pages all call the live endpoints
> shown above. Scores, bands, pickup codes and fraud flags are computed by the
> server; the client only renders what it receives. Demo values such as `91%`,
> `62%` and `LNK7R2` are gone.

---

## CI and containers

- `.github/workflows/ci.yml` runs install → typecheck → tests → build → lint →
  format check on Node 20, then builds the Docker image.
- `Dockerfile` is a multi-stage Node 20 Alpine build that runs as a non-root
  user, exposes `/api/health` via `HEALTHCHECK`, and persists `data/`.
- `docker build -t lostlink-ai . && docker run -p 8787:8787 -e NODE_ENV=production -e ADMIN_KEY=... -e PICKUP_CODE_PEPPER=... -e IMAGE_TOKEN_SECRET=... lostlink-ai`

## Deploying to Vercel

The repo ships `vercel.json` + `api/index.ts`, so the Express app runs as a
Vercel serverless function:

- `api/index.ts` creates the app once per warm lambda and forwards every
  request. `src/server.ts` remains the entrypoint for `npm start`.
- `vercel.json` serves static assets from `public/`, routes the rest to the
  function, and pins `STORE_BACKEND=memory` + `SEED_DEMO=true` (a serverless
  filesystem is ephemeral, so the JSON `FileStore` is not used there).

Steps:

1. In Vercel, **Add New → Project** and import
   `abdulbasithniat-lang/hackathon-prompt-wars`. Keep the root directory as the
   repo root and the framework preset as **Other**.
2. Add these **Environment Variables** (Production + Preview):
   - `ADMIN_KEY` — 16+ characters, not the documented placeholder
   - `PICKUP_CODE_PEPPER` — 16+ characters
   - `IMAGE_TOKEN_SECRET` — 16+ characters
   - `GEMINI_API_KEY` — optional; the offline extractor is used without it
3. Deploy. The app is then at `https://<project>.vercel.app`, with the API at
   `/api/*`.

> Why the extra import aliases in `src/app.ts`: Vercel's Node builder
> type-checks serverless entries against the copies of `helmet` and
> `express-rate-limit` it bundles, whose CommonJS typings describe the default
> export as a namespace (TS2349: "has no call signatures"). `createHelmet` and
> `createRateLimit` give both factories an explicit Express middleware
> signature, so the same source compiles under Vercel's resolver and the
> project's installed versions.

---

## Production swap points

| Concern | Demo | Production path |
| --- | --- | --- |
| Persistence | `FileStore` JSON snapshot | Implement `Store` with Firestore; make `consumePickup`, `updateSession`, `saveMatch` transactional |
| Vision | Gemini REST + deterministic fallback | Set `GEMINI_API_KEY` / `GEMINI_MODEL`; keep the fallback for outages |
| Auth | `x-claimant-id` header | Firebase Auth / OIDC; map the verified UID to `claimantId` and ignore client-supplied ids |
| Admin | Static `x-admin-key` | Firebase custom claims or IAM; keep server-side authorization checks |
| Photos | Base64 in store | Cloud Storage; keep token checks server-side before streaming |
| Notifications | In-app records | Fan out from `NotificationAgent` to email/push/SMS |
| Rate limits | In-process | Redis-backed store for multi-instance deployments |
| Observability | JSON logs + `TraceRecord` | Ship traces to Cloud Logging/OpenTelemetry |

The `Store` interface and `VisionAnalyzer` are intentionally small so these
swaps stay isolated.

---

## Project layout

```
lostlink-ai/
├─ api/index.ts               # Vercel serverless entrypoint
├─ vercel.json                # static output + function routing + env
├─ scripts/demo-flow.ts       # narrated end-to-end demo
├─ src/
│  ├─ agents/
│  │  ├─ intake.ts            # Gemini/heuristic structuring, public/private split
│  │  ├─ matching.ts          # pair scoring
│  │  ├─ verification.ts      # question selection + grading
│  │  ├─ recovery.ts          # sessions, pickup codes, photo tokens
│  │  ├─ notification.ts      # in-app notifications
│  │  ├─ supervisor.ts        # orchestration, dashboard, review
│  │  └─ vision.ts            # VisionAnalyzer + Gemini + offline fallback
│  ├─ http/
│  │  ├─ routes.ts            # API surface
│  │  ├─ middleware.ts        # request ids, admin auth, errors
│  │  ├─ schemas.ts           # Zod request schemas
│  │  └─ dto.ts               # public allow-list projections
│  ├─ lib/                    # scoring, security, campus data, logging
│  ├─ store/                  # Store interface, memory + file adapters, seed
│  ├─ app.ts                  # application factory
│  ├─ server.ts               # process entry point
│  ├─ config.ts               # env parsing + production guards
│  └─ types.ts                # domain + DTO types
├─ public/                    # API-backed demo UI (index.html, app.js, styles.css)
└─ tests/                     # scoring, intake, verification, store, vision, API
```

---

## Tests

`npm test` runs 65 tests across 8 files:

- **Scoring** — weight sums, no-photo redistribution, auto/review/hidden
  boundaries, location decay, `TAU` time decay, found-before-lost, synonyms.
- **Config** — production secret enforcement (missing, short, placeholder),
  safe numeric bounds, development fallbacks, store backend selection.
- **Intake** — heuristic detail extraction, public/private split, no private
  answer leaks, category/visual inference.
- **Verification** — normalisation, aliases, exact single-letter initials,
  answer/alias eligibility, 2-of-3 grading.
- **Durable store** — restart rehydration, deterministic ids, persistence of
  single-use pickup redemption, corrupt-snapshot recovery.
- **Vision** — Gemini response parsing/normalisation, transient-failure retry,
  double-failure rejection for the offline fallback, analyzer selection.
- **API integration** — privacy DTOs, live match bands, validation, magic-byte
  rejection, pass + handover, single-use reuse, fraud flag + lock, admin auth,
  review approval + notification, protected image tokens (valid, missing,
  tampered, wrong item), public stats.
- **Frontend contract** — no hard-coded demo scores/codes/answers, every page
  calls the live API, external assets only, accessibility basics, strict CSP
  served without `unsafe-inline` for scripts.

CI (`.github/workflows/ci.yml`) runs typecheck, tests, build, lint, format check
and a Docker build on every push and pull request.

---

## Limitations

- Persistence is a single-process JSON snapshot, not a transactional database;
  it is isolated behind `Store` for a Firestore/Postgres swap.
- Claimant identity is a header stand-in, not real authentication.
- The demo UI is API-backed but intentionally single-claimant; swap in Firebase
  Auth to derive `claimantId` from the verified UID.
- Gemini is optional; the offline extractor is deterministic and conservative,
  not a substitute for a tuned model on messy free text.
