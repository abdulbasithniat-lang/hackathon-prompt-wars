/**
 * End-to-end demo of the LostLink AI workflow.
 *
 * Runs the real Express app in-process (no server or network needed) and walks
 * the happy path from "possible match" to "item recovered", then shows the
 * single-use guarantee and the fraud-flag path on a fresh store.
 *
 *   npm run demo
 */
import type { Express } from "express";
import request from "supertest";
import { createApp, type AppContext } from "../src/app.js";
import { silentLogger } from "../src/lib/logger.js";

const ADMIN_KEY = "demo-admin-key-0123456789";

function env(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "development",
    SEED_DEMO: "true",
    STORE_BACKEND: "memory",
    RATE_LIMIT_ENABLED: "false",
    LOG_LEVEL: "silent",
    ADMIN_KEY,
    PICKUP_CODE_PEPPER: "demo-pepper-0123456789",
    IMAGE_TOKEN_SECRET: "demo-image-secret-0123456789",
    ...overrides
  };
}

async function boot(
  overrides: Record<string, string> = {}
): Promise<AppContext> {
  return createApp({ env: env(overrides), logger: silentLogger() });
}

function heading(title: string): void {
  process.stdout.write(`\n${"─".repeat(64)}\n${title}\n${"─".repeat(64)}\n`);
}

function line(label: string, value: unknown): void {
  process.stdout.write(`${label.padEnd(24)} ${String(value)}\n`);
}

/** The demo dataset's answers, keyed by what the prompt asks for. */
function answerForPrompt(prompt: string): string {
  const lower = prompt.toLowerCase();
  if (lower.includes("sticker")) return "blue";
  if (lower.includes("surname") || lower.includes("first letter")) return "R";
  if (lower.includes("damage")) return "torn";
  if (lower.includes("card")) return "college ID";
  if (lower.includes("zip")) return "yes";
  return "unknown";
}

function api(app: Express) {
  return request(app);
}

async function happyPath(): Promise<void> {
  const { app } = await boot();

  heading("1. Service + demo dataset");
  const health = await api(app).get("/api/health").expect(200);
  line("Service", `${health.body.service} v${health.body.version}`);
  line(
    "Vision",
    `${health.body.vision.provider} (configured: ${health.body.vision.configured})`
  );
  line("Fallback", health.body.vision.fallback);

  const meta = await api(app).get("/api/meta").expect(200);
  line("Agents", meta.body.agents.join(" → "));
  line("Auto threshold", meta.body.scoring.autoThreshold);
  line("Review threshold", meta.body.scoring.reviewThreshold);

  heading("2. Matches for the demo claimant");
  const matches = await api(app)
    .get("/api/matches")
    .query({ claimantId: "demo-claimant" })
    .expect(200);

  for (const match of matches.body.matches) {
    line(
      `• ${match.item.caseId}`,
      `${match.percent}%  band=${match.band}  canVerify=${match.canVerify}  (${match.item.title})`
    );
  }

  const auto = matches.body.matches.find(
    (match: { band: string; canVerify: boolean }) =>
      match.band === "auto" && match.canVerify
  );
  if (!auto) throw new Error("No auto-match available in the demo dataset");

  heading("3. Start privacy-preserving verification");
  const started = await api(app)
    .post("/api/verify/start")
    .set("x-claimant-id", "demo-claimant")
    .send({ matchId: auto.id })
    .expect(201);

  line("Session", started.body.session.id);
  line("Status", started.body.session.status);
  line("Attempts remaining", started.body.session.attemptsRemaining);
  for (const question of started.body.questions) {
    line("  Question", question.prompt);
  }

  heading("4. Answer 2 of 3 correctly (pass threshold)");
  const answers = started.body.questions.map(
    (question: { id: string; prompt: string }, index: number) => ({
      questionId: question.id,
      answer:
        index === started.body.questions.length - 1
          ? "deliberately wrong"
          : answerForPrompt(question.prompt)
    })
  );

  const graded = await api(app)
    .post(`/api/verify/${started.body.session.id}/answers`)
    .set("x-claimant-id", "demo-claimant")
    .send({ answers })
    .expect(200);

  line("Passed", graded.body.passed);
  line("Correct", `${graded.body.correctCount}/${graded.body.total}`);
  line("Pickup code", graded.body.pickupCode);
  line("Code expires", graded.body.pickupExpiresAt);

  heading("5. Redeem the single-use pickup code");
  const handover = await api(app)
    .post("/api/handover")
    .send({ code: graded.body.pickupCode, desk: "Main Security Desk" })
    .expect(200);
  line("Handover", handover.body.handover.handoverId);
  line("Case", handover.body.handover.caseId);
  line("Closed at", handover.body.handover.closedAt);

  const reused = await api(app)
    .post("/api/handover")
    .send({ code: graded.body.pickupCode })
    .expect(409);
  line("Second attempt", `${reused.status} ${reused.body.error.code}`);

  heading("6. Admin dashboard");
  const dashboard = await api(app)
    .get("/api/admin/dashboard")
    .set("x-admin-key", ADMIN_KEY)
    .expect(200);
  for (const [key, value] of Object.entries(dashboard.body.counts)) {
    line(`  ${key}`, value);
  }

  const trace = await api(app)
    .get(`/api/cases/${handover.body.handover.caseId}/trace`)
    .expect(200);
  line("Agent trace entries", trace.body.traces.length);
  for (const entry of trace.body.traces) {
    line(`  ${entry.agent}`, entry.action);
  }
}

async function fraudPath(): Promise<void> {
  const { app } = await boot();

  heading("7. Fraud path on a fresh store");
  const matches = await api(app)
    .get("/api/matches")
    .query({ claimantId: "demo-claimant" })
    .expect(200);
  const auto = matches.body.matches.find(
    (match: { band: string; canVerify: boolean }) =>
      match.band === "auto" && match.canVerify
  );
  if (!auto) throw new Error("No auto-match available in the demo dataset");

  const started = await api(app)
    .post("/api/verify/start")
    .set("x-claimant-id", "demo-claimant")
    .send({ matchId: auto.id })
    .expect(201);

  const wrong = started.body.questions.map((question: { id: string }) => ({
    questionId: question.id,
    answer: "not the right answer"
  }));

  const first = await api(app)
    .post(`/api/verify/${started.body.session.id}/answers`)
    .set("x-claimant-id", "demo-claimant")
    .send({ answers: wrong })
    .expect(200);
  line(
    "Attempt 1",
    `flagged=${first.body.flagged} remaining=${first.body.attemptsRemaining}`
  );

  const second = await api(app)
    .post(`/api/verify/${started.body.session.id}/answers`)
    .set("x-claimant-id", "demo-claimant")
    .send({ answers: wrong })
    .expect(200);
  line(
    "Attempt 2",
    `flagged=${second.body.flagged} remaining=${second.body.attemptsRemaining}`
  );

  const locked = await api(app)
    .post(`/api/verify/${started.body.session.id}/answers`)
    .set("x-claimant-id", "demo-claimant")
    .send({ answers: wrong })
    .expect(423);
  line("Attempt 3", `${locked.status} ${locked.body.error.code}`);

  const dashboard = await api(app)
    .get("/api/admin/dashboard")
    .set("x-admin-key", ADMIN_KEY)
    .expect(200);
  line("Flagged claims", dashboard.body.counts.flaggedClaims);
  const flag = dashboard.body.fraudFlags[0];
  line("Flag", `${flag.id} on ${flag.caseId} (${flag.correctCount} correct)`);
}

async function main(): Promise<void> {
  process.stdout.write("LostLink AI — workflow demo\n");
  await happyPath();
  await fraudPath();
  process.stdout.write("\nDemo complete.\n");
}

main().catch((error: unknown) => {
  process.stderr.write(
    `Demo failed: ${error instanceof Error ? error.message : "unknown error"}\n`
  );
  process.exitCode = 1;
});
