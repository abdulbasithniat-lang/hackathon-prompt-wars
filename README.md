# LostLink AI — The Lost & Found Detective

**Domain:** Campus Life | Automation | Image Intelligence | Multi-Agent Collaboration  
**Built for:** PromptWars × NIAT×AU

LostLink AI is a privacy-preserving, multi-agent Lost & Found platform that connects lost-item reports with found-item submissions by analysing images, descriptions, timestamps, and campus locations — then verifies ownership with hidden-detail questions before issuing a single-use pickup code and QR handover ticket.

---

## Architecture & Multi-Agent Pipeline

```
Found / Lost Report ──▶ Intake Agent (Gemini Vision + JSON + Embeddings)
                              │
                              ▼
                        Matching Agent (Image · Text · Location · Time)
                              │
              ┌───────────────┴───────────────┐
              ▼ >= 0.75                       ▼ 0.55 – 0.74
       Notification Agent              Supervisor Escalation
       & Ownership Quiz                  (Security Desk Review)
              │
              ▼ >= 2/3 correct (2 attempts max; 2 failures = fraud flag)
       Recovery Agent (Single-use Pickup Code + QR Ticket ──▶ Case Closed)
```

### Project Structure

| Module | Responsibility |
| :--- | :--- |
| `lib/types.ts` | Typed domain models (`FoundItem`, `LostReport`, `MatchRecord`, `AgentTrace`, `NotificationRecord`) & campus coordinates |
| `lib/validation.ts` | Request validation, text clamping, category/ISO date parsing, JPEG/PNG/WebP base64 size/MIME checks |
| `lib/gemini.ts` | Singleton `@google/genai` client (`gemini-2.0-flash` multimodal + `text-embedding-004`), timeouts, deterministic offline vector fallback |
| `lib/store.ts` | `firebase-admin` Firestore persistence with seamless in-memory demo fallback |
| `lib/agents/intake.ts` | Extracts safe `publicAttributes` and locked `privateAttributes` |
| `lib/agents/matching.ts` | Weighted scoring (`0.40 image + 0.30 text + 0.15 location + 0.15 time`, shifting to `0.60/0.20/0.20` when text-only), Haversine distance, time decay |
| `lib/agents/verification.ts` | Generates 3 hidden-detail questions, grades claimant answers (`>=2/3` passes), guards against 1-char false positives |
| `lib/agents/recovery.ts` | Single-use pickup code generation, PNG QR ticket rendering, and in-app notifications |
| `lib/agents/supervisor.ts` | Coordinates all 6 agents, records `AgentTrace`s, strips private attributes from public responses, manages fraud locks |
| `lib/ui.ts` | Accessible single-page UI (skip-link, ARIA roles/live regions, theme toggle, client-side canvas image compression) |
| `app/api/lostlink/route.ts` | Thin Next.js App Router endpoint with security headers & single-round-trip `bootstrap` / `includeAdmin` support |

---

## Environment Variables (Optional)

Create `.env.local` (or configure in Vercel Project Settings):

```env
GEMINI_API_KEY=your_gemini_api_key
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_CLIENT_EMAIL=your_service_account_client_email
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
```

Without these keys, LostLink AI automatically runs in **Memory Demo + Deterministic Fallback Mode** so every workflow works out of the box.

---

## Running Locally & Testing

```bash
npm install
npm test         # Runs unit & integration tests (matching, verification, validation, full workflow)
npm run build    # Type-checks and builds production bundle
npm run dev      # Starts local server at http://localhost:3000 (redirects to /api/lostlink)
```

---

## Security Highlights

- Private item attributes (`privateAttributes`), raw finder notes, embeddings, and unverified photos are never returned in public/match listings.
- All API inputs are validated and bounded in `lib/validation.ts`; malformed JSON returns `400`.
- Verification allows at most 2 attempts before flagging `fraudFlag: true` and locking the claim for manual desk review.
- Pickup codes are single-use and cleared on handover closure.
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) are set on all responses.
