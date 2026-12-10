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
| `app/page.tsx` & `components/LostLinkApp.tsx` | SSR-hydrated React App Router UI with `next/font/google`, WCAG accessibility, and client-side canvas image compression |
| `components/CampusMap.tsx` | Interactive Google Maps campus coordinate preview for Found & Lost reports |
| `components/AgentTracePanel.tsx` | Live multi-agent execution trace sidebar |
| `app/api/lostlink/route.ts` | Rate-limited, input-validated API route dispatching all workflow actions |
| `app/api/health/route.ts` | Service readiness endpoint (`firestore`, `gemini`, `maps`, `storageMode`) |
| `lib/types.ts` | Strict TypeScript domain models & campus coordinates |
| `lib/validation.ts` | Request validation, text clamping, category/ISO date parsing, JPEG/PNG/WebP base64 size/MIME checks |
| `lib/security.ts` | Sliding-window rate limiter, security headers, constant-time optional `ADMIN_API_KEY` verification |
| `lib/gemini.ts` | Singleton `@google/genai` client (`gemini-2.0-flash` multimodal + `text-embedding-004`), `2s` timeout guard, deterministic offline vector fallback |
| `lib/store.ts` | `firebase-admin` Firestore persistence with async-coalesced persistent File DB fallback |
| `lib/agents/intake.ts` | Extracts safe `publicAttributes` and locked `privateAttributes` |
| `lib/agents/matching.ts` | Weighted scoring (`0.40 image + 0.30 text + 0.15 location + 0.15 time`, shifting to `0.60/0.20/0.20` when text-only), Haversine distance, time decay |
| `lib/agents/verification.ts` | Generates 3 hidden-detail questions, grades claimant answers (`>=2/3` passes), guards against 1-char false positives |
| `lib/agents/recovery.ts` | Single-use pickup code generation, PNG QR ticket rendering, and in-app notifications |
| `lib/agents/supervisor.ts` | Coordinates all 6 agents, records `AgentTrace`s, strips private attributes from public responses, manages fraud locks |

---

## Environment Variables (Optional)

Create `.env.local` (or configure in Vercel Project Settings):

```env
GEMINI_API_KEY=your_gemini_api_key
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_CLIENT_EMAIL=your_service_account_client_email
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
ADMIN_API_KEY=optional_secret_for_handover_and_reset
```

Without these keys, LostLink AI automatically runs in **Persistent File DB + Deterministic Fallback Mode** so every workflow works out of the box.

---

## Running Locally & Testing

```bash
npm install
npm run typecheck  # Strict TypeScript check
npm test           # Runs 18 unit & integration tests across 6 suites
npm run build      # Builds production Next.js App Router bundle
npm run dev        # Starts local server at http://localhost:3000
```
