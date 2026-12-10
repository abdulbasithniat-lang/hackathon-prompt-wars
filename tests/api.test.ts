import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { AppContext } from "../src/app.js";
import type { FoundItem, LostReport, PrivateDetail } from "../src/types.js";
import { CAMPUS_LOCATIONS } from "../src/lib/campus.js";
import { ADMIN_KEY, CLAIMANT, answerForPrompt, makeApp } from "./helpers.js";

const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

let ctx: AppContext;

beforeEach(async () => {
  ctx = await makeApp();
});

function admin(req: request.Test): request.Test {
  return req.set("x-admin-key", ADMIN_KEY);
}

async function autoMatchForDemoClaimant(): Promise<{
  matchId: string;
  foundItemId: string;
}> {
  const response = await request(ctx.app)
    .get("/api/matches")
    .query({ claimantId: CLAIMANT })
    .expect(200);

  const match = response.body.matches.find(
    (candidate: { band: string; canVerify: boolean }) =>
      candidate.band === "auto" && candidate.canVerify
  );

  expect(match).toBeDefined();
  return { matchId: match.id, foundItemId: match.item.id };
}

async function startVerification(
  matchId: string,
  claimantId = CLAIMANT
): Promise<{
  sessionId: string;
  questions: Array<{ id: string; prompt: string }>;
}> {
  const response = await request(ctx.app)
    .post("/api/verify/start")
    .set("x-claimant-id", claimantId)
    .send({ matchId })
    .expect(201);

  expect(response.body.session.status).toBe("pending");
  expect(response.body.questions).toHaveLength(3);
  return {
    sessionId: response.body.session.id,
    questions: response.body.questions
  };
}

function detail(
  id: string,
  prompt: string,
  answer: string,
  aliases: string[] = []
): PrivateDetail {
  return { id, prompt, answer, aliases, source: "seed" };
}

/**
 * Inserts an image-bearing case directly into the store, then reuses the real
 * reindex + API flow. This keeps the test independent of Gemini and of the
 * heuristic extractor while still exercising matching, verification and the
 * signed-image endpoint end to end.
 */
async function insertImageCase(): Promise<{
  found: FoundItem;
  lost: LostReport;
}> {
  const now = new Date();
  const createdAt = now.toISOString();
  const foundAt = new Date(now.getTime() - 5 * 60_000).toISOString();
  const lostAt = new Date(now.getTime() - 20 * 60_000).toISOString();

  const found: FoundItem = {
    id: ctx.store.nextId("F"),
    caseId: ctx.store.nextId("LL-", 91, 4),
    category: "Wallet",
    title: "Black leather wallet with photo",
    publicTraits: ["wallet", "black", "leather"],
    privateDetails: [
      detail(
        "pd-sticker",
        "What colour is the sticker inside the wallet?",
        "blue",
        ["navy"]
      ),
      detail("pd-initial", "What is the first letter of your surname?", "R"),
      detail("pd-damage", "What damage is visible on the wallet?", "torn", [
        "tear"
      ])
    ],
    location: CAMPUS_LOCATIONS.Library,
    foundAt,
    dropOffDesk: "Main Security Desk",
    notes: "Black leather wallet. Blue sticker inside, torn corner.",
    hasImage: true,
    imageMime: "image/png",
    imageBase64: PNG_1X1,
    visual: {
      colors: ["black"],
      materials: ["leather"],
      features: []
    },
    status: "open",
    warnings: [],
    createdAt
  };

  const lost: LostReport = {
    id: ctx.store.nextId("L"),
    category: "Wallet",
    description: "Black leather wallet with a blue sticker and a torn corner.",
    location: CAMPUS_LOCATIONS.Library,
    lostAt,
    contact: "photo-owner@campus.edu",
    claimantId: "image-claimant",
    hasImage: false,
    visual: {
      colors: ["black"],
      materials: ["leather"],
      features: []
    },
    status: "open",
    createdAt
  };

  await ctx.store.createFound(found);
  await ctx.store.createLost(lost);
  await ctx.supervisor.reindexAllMatches();

  return { found, lost };
}

describe("service surface", () => {
  it("serves health, metadata and the bundled frontend with security headers", async () => {
    const health = await request(ctx.app).get("/api/health").expect(200);
    expect(health.body.status).toBe("ok");
    expect(health.body.vision.fallback).toBe("offline-heuristics");

    const meta = await request(ctx.app).get("/api/meta").expect(200);
    expect(meta.body.agents).toHaveLength(6);
    expect(meta.body.scoring.autoThreshold).toBe(0.75);
    expect(meta.body.verification.maxAttempts).toBe(2);

    const stats = await request(ctx.app).get("/api/stats").expect(200);
    expect(stats.body.openFound).toBeGreaterThanOrEqual(1);
    expect(stats.body.openLost).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(stats.body)).not.toMatch(/student@campus\.edu/i);

    const page = await request(ctx.app).get("/").expect(200);
    expect(page.headers["content-security-policy"]).toContain(
      "default-src 'self'"
    );
    expect(page.headers["x-content-type-options"]).toBe("nosniff");
    expect(page.headers["x-powered-by"]).toBeUndefined();
  });

  it("returns a JSON 404 for unknown API routes", async () => {
    const response = await request(ctx.app)
      .get("/api/does-not-exist")
      .expect(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(response.body.error.requestId).toBeTruthy();
  });
});

describe("public privacy projection", () => {
  it("never exposes notes, private details, image bytes or contact data", async () => {
    const response = await request(ctx.app).get("/api/found/F1").expect(200);
    const item = response.body.item;

    expect(item.id).toBe("F1");
    expect(item.caseId).toBe("LL-0091");
    expect(item.publicTraits).toContain("wallet");
    expect(item.imageProtected).toBe(true);

    for (const secret of [
      "notes",
      "privateDetails",
      "imageBase64",
      "imageMime",
      "visual",
      "contact",
      "claimantId"
    ]) {
      expect(item).not.toHaveProperty(secret);
    }

    const raw = JSON.stringify(response.body);
    // Seeded private answers and owner contact must not appear anywhere.
    expect(raw).not.toMatch(/torn/i);
    expect(raw).not.toMatch(/student@campus\.edu/i);
    expect(raw).not.toMatch(/blue sticker/i);
  });

  it("does not leak private answers through the match listing", async () => {
    const response = await request(ctx.app)
      .get("/api/matches")
      .query({ lostReportId: "L1" })
      .expect(200);

    const raw = JSON.stringify(response.body);
    expect(raw).not.toMatch(/torn/i);
    expect(raw).not.toMatch(/first letter of the surname/i);
    expect(raw).not.toMatch(/privateDetails/i);
  });
});

describe("matching", () => {
  it("computes live scores and bands for the demo wallets", async () => {
    const response = await request(ctx.app)
      .get("/api/matches")
      .query({ lostReportId: "L1" })
      .expect(200);

    const matches = response.body.matches as Array<{
      id: string;
      score: number;
      percent: number;
      band: string;
      canVerify: boolean;
      weights: Record<string, number>;
      item: { id: string };
    }>;

    const leather = matches.find((match) => match.item.id === "F1");
    const fabric = matches.find((match) => match.item.id === "F2");

    expect(leather).toBeDefined();
    expect(leather!.band).toBe("auto");
    expect(leather!.percent).toBeGreaterThanOrEqual(75);
    expect(leather!.canVerify).toBe(true);
    expect(leather!.weights).toEqual({
      image: 0,
      text: 0.5,
      location: 0.25,
      time: 0.25
    });

    expect(fabric).toBeDefined();
    expect(fabric!.band).toBe("review");
    expect(fabric!.percent).toBeGreaterThanOrEqual(55);
    expect(fabric!.percent).toBeLessThan(75);
    expect(fabric!.canVerify).toBe(false);
  });

  it("rejects invalid intake bodies with field details", async () => {
    const missing = await request(ctx.app)
      .post("/api/found")
      .send({ location: "Library" })
      .expect(400);
    expect(missing.body.error.code).toBe("VALIDATION_ERROR");
    expect(missing.body.error.details.length).toBeGreaterThan(0);

    const unknownLocation = await request(ctx.app)
      .post("/api/found")
      .send({
        location: "Atlantis",
        notes: "A black wallet was handed in."
      })
      .expect(400);
    expect(unknownLocation.body.error.code).toBe("VALIDATION_ERROR");
    expect(unknownLocation.body.error.message).toMatch(/Unknown location/);
  });

  it("rejects uploads whose bytes are not a supported image", async () => {
    const response = await request(ctx.app)
      .post("/api/found")
      .send({
        location: "Library",
        notes: "A black wallet was handed in.",
        photoBase64: Buffer.from("definitely not an image").toString("base64")
      })
      .expect(415);

    expect(response.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });
});

describe("verification and recovery", () => {
  it("accepts 2 of 3 answers, issues one code, and closes the case once", async () => {
    const { matchId, foundItemId } = await autoMatchForDemoClaimant();
    const { sessionId, questions } = await startVerification(matchId);

    const result = await request(ctx.app)
      .post(`/api/verify/${sessionId}/answers`)
      .set("x-claimant-id", CLAIMANT)
      .send({
        answers: questions.map((question, index) => ({
          questionId: question.id,
          answer:
            index === questions.length - 1
              ? "definitely wrong"
              : answerForPrompt(question.prompt)
        }))
      })
      .expect(200);

    expect(result.body.passed).toBe(true);
    expect(result.body.flagged).toBe(false);
    expect(result.body.correctCount).toBe(2);
    expect(result.body.total).toBe(3);
    expect(result.body.pickupCode).toMatch(/^LNK[A-Z0-9]{6}$/);
    expect(result.body.pickupExpiresAt).toBeTruthy();

    const dashboardBefore = await admin(
      request(ctx.app).get("/api/admin/dashboard")
    ).expect(200);
    expect(dashboardBefore.body.counts.handoverPending).toBe(1);

    const handover = await request(ctx.app)
      .post("/api/handover")
      .send({ code: result.body.pickupCode, desk: "Main Security Desk" })
      .expect(200);

    expect(handover.body.handover.caseId).toBe("LL-0091");
    expect(handover.body.handover.desk).toBe("Main Security Desk");

    // The same code cannot be redeemed twice.
    const reused = await request(ctx.app)
      .post("/api/handover")
      .send({ code: result.body.pickupCode })
      .expect(409);
    expect(reused.body.error.code).toBe("CONFLICT");

    const item = await request(ctx.app)
      .get(`/api/found/${foundItemId}`)
      .expect(200);
    expect(item.body.item.status).toBe("recovered");

    const dashboardAfter = await admin(
      request(ctx.app).get("/api/admin/dashboard")
    ).expect(200);
    expect(dashboardAfter.body.counts.handoverPending).toBe(0);
    expect(dashboardAfter.body.counts.recovered).toBe(
      dashboardBefore.body.counts.recovered + 1
    );
  });

  it("refuses a second verification session once ownership is proven", async () => {
    const { matchId } = await autoMatchForDemoClaimant();
    const { sessionId, questions } = await startVerification(matchId);

    await request(ctx.app)
      .post(`/api/verify/${sessionId}/answers`)
      .set("x-claimant-id", CLAIMANT)
      .send({
        answers: questions.map((question) => ({
          questionId: question.id,
          answer: answerForPrompt(question.prompt)
        }))
      })
      .expect(200);

    const restart = await request(ctx.app)
      .post("/api/verify/start")
      .set("x-claimant-id", CLAIMANT)
      .send({ matchId })
      .expect(409);
    expect(restart.body.error.code).toBe("CONFLICT");

    const resolved = await request(ctx.app)
      .get(`/api/verify/${sessionId}`)
      .set("x-claimant-id", CLAIMANT)
      .expect(200);
    expect(resolved.body.session.status).toBe("passed");
    expect(resolved.body.questions).toEqual([]);
  });

  it("flags a claim after two failed attempts and locks further tries", async () => {
    const { matchId } = await autoMatchForDemoClaimant();
    const { sessionId, questions } = await startVerification(matchId);
    const wrongAnswers = questions.map((question) => ({
      questionId: question.id,
      answer: "not the right answer"
    }));

    const first = await request(ctx.app)
      .post(`/api/verify/${sessionId}/answers`)
      .set("x-claimant-id", CLAIMANT)
      .send({ answers: wrongAnswers })
      .expect(200);
    expect(first.body.passed).toBe(false);
    expect(first.body.flagged).toBe(false);
    expect(first.body.attemptsRemaining).toBe(1);
    expect(first.body.pickupCode).toBeUndefined();

    const second = await request(ctx.app)
      .post(`/api/verify/${sessionId}/answers`)
      .set("x-claimant-id", CLAIMANT)
      .send({ answers: wrongAnswers })
      .expect(200);
    expect(second.body.passed).toBe(false);
    expect(second.body.flagged).toBe(true);
    expect(second.body.attemptsRemaining).toBe(0);
    expect(second.body.pickupCode).toBeUndefined();

    const third = await request(ctx.app)
      .post(`/api/verify/${sessionId}/answers`)
      .set("x-claimant-id", CLAIMANT)
      .send({ answers: wrongAnswers })
      .expect(423);
    expect(third.body.error.code).toBe("LOCKED");

    const restart = await request(ctx.app)
      .post("/api/verify/start")
      .set("x-claimant-id", CLAIMANT)
      .send({ matchId })
      .expect(423);
    expect(restart.body.error.code).toBe("LOCKED");

    const dashboard = await admin(
      request(ctx.app).get("/api/admin/dashboard")
    ).expect(200);
    expect(dashboard.body.counts.flaggedClaims).toBe(1);
    expect(dashboard.body.fraudFlags[0].correctCount).toBe(0);
    expect(dashboard.body.fraudFlags[0].sessionId).toBe(sessionId);

    const trace = await request(ctx.app)
      .get("/api/cases/LL-0091/trace")
      .expect(200);
    expect(
      trace.body.traces.some(
        (entry: { action: string; ok: boolean }) =>
          entry.action.includes("flagged") && entry.ok === false
      )
    ).toBe(true);
  });

  it("refuses to start verification for a match owned by someone else", async () => {
    const { matchId } = await autoMatchForDemoClaimant();
    const response = await request(ctx.app)
      .post("/api/verify/start")
      .set("x-claimant-id", "someone-else")
      .send({ matchId })
      .expect(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
  });
});

describe("admin review", () => {
  it("requires a valid admin key", async () => {
    await request(ctx.app).get("/api/admin/dashboard").expect(401);

    const wrong = await request(ctx.app)
      .get("/api/admin/dashboard")
      .set("x-admin-key", "wrong-key")
      .expect(401);
    expect(wrong.body.error.code).toBe("UNAUTHORIZED");

    const ok = await admin(request(ctx.app).get("/api/admin/dashboard")).expect(
      200
    );
    expect(ok.body.counts.openFound).toBeGreaterThanOrEqual(1);
    expect(ok.body.needsReview.length).toBeGreaterThanOrEqual(2);
    expect(
      ok.body.needsReview.every(
        (entry: { reason: string }) => entry.reason.length > 0
      )
    ).toBe(true);
  });

  it("approves a review match and notifies the owner", async () => {
    const dashboard = await admin(
      request(ctx.app).get("/api/admin/dashboard")
    ).expect(200);

    const review = (
      dashboard.body.needsReview as Array<{
        kind: string;
        matchId: string | null;
        foundItemId: string;
      }>
    ).find((entry) => entry.kind === "match" && entry.foundItemId === "F2");

    expect(review?.matchId).toBeTruthy();

    const approved = await admin(
      request(ctx.app).post(`/api/admin/matches/${review!.matchId}/review`)
    )
      .send({ decision: "approved", note: "Verified at the desk" })
      .expect(200);

    expect(approved.body.match.reviewStatus).toBe("approved");
    expect(approved.body.match.canVerify).toBe(true);

    const listing = await request(ctx.app)
      .get("/api/matches")
      .query({ lostReportId: "L1" })
      .expect(200);
    const refreshed = listing.body.matches.find(
      (match: { id: string }) => match.id === review!.matchId
    );
    expect(refreshed.reviewStatus).toBe("approved");

    const notifications = await request(ctx.app)
      .get("/api/notifications")
      .query({ recipient: "student@campus.edu" })
      .expect(200);
    expect(
      notifications.body.notifications.some(
        (notification: { title: string }) =>
          notification.title === "Match approved — verify ownership"
      )
    ).toBe(true);

    const duplicate = await admin(
      request(ctx.app).post(`/api/admin/matches/${review!.matchId}/review`)
    )
      .send({ decision: "rejected" })
      .expect(409);
    expect(duplicate.body.error.code).toBe("CONFLICT");
  });
});

describe("protected item photos", () => {
  it("serves a photo only with a short-lived token minted after verification", async () => {
    const { found, lost } = await insertImageCase();

    const listing = await request(ctx.app)
      .get("/api/matches")
      .query({ lostReportId: lost.id })
      .expect(200);
    const match = listing.body.matches.find(
      (candidate: { item: { id: string } }) => candidate.item.id === found.id
    );
    expect(match.band).toBe("auto");

    const started = await request(ctx.app)
      .post("/api/verify/start")
      .set("x-claimant-id", "image-claimant")
      .send({ matchId: match.id })
      .expect(201);

    const passed = await request(ctx.app)
      .post(`/api/verify/${started.body.session.id}/answers`)
      .set("x-claimant-id", "image-claimant")
      .send({
        answers: started.body.questions.map(
          (question: { id: string; prompt: string }) => ({
            questionId: question.id,
            answer: answerForPrompt(question.prompt)
          })
        )
      })
      .expect(200);

    expect(passed.body.passed).toBe(true);
    expect(passed.body.imageToken).toBeTruthy();
    expect(passed.body.imageUrl).toContain("/image?token=");

    const image = await request(ctx.app).get(passed.body.imageUrl).expect(200);
    expect(image.headers["content-type"]).toContain("image/png");
    expect(image.headers["cache-control"]).toContain("no-store");
    expect(Buffer.isBuffer(image.body)).toBe(true);
    expect(image.body.length).toBeGreaterThan(0);

    const missing = await request(ctx.app)
      .get(`/api/found/${found.id}/image`)
      .expect(401);
    expect(missing.body.error.code).toBe("UNAUTHORIZED");

    const tampered = await request(ctx.app)
      .get(`${passed.body.imageUrl}tampered`)
      .expect(401);
    expect(tampered.body.error.code).toBe("UNAUTHORIZED");

    const wrongItem = await request(ctx.app)
      .get(
        `/api/found/F1/image?token=${encodeURIComponent(passed.body.imageToken)}`
      )
      .expect(403);
    expect(wrongItem.body.error.code).toBe("FORBIDDEN");
  });

  it("does not mint an image token before ownership is proven", async () => {
    const { found, lost } = await insertImageCase();

    const listing = await request(ctx.app)
      .get("/api/matches")
      .query({ lostReportId: lost.id })
      .expect(200);
    const match = listing.body.matches.find(
      (candidate: { item: { id: string } }) => candidate.item.id === found.id
    );

    const started = await request(ctx.app)
      .post("/api/verify/start")
      .set("x-claimant-id", "image-claimant")
      .send({ matchId: match.id })
      .expect(201);

    const denied = await request(ctx.app)
      .post(`/api/verify/${started.body.session.id}/image-token`)
      .set("x-claimant-id", "image-claimant")
      .send({})
      .expect(403);
    expect(denied.body.error.code).toBe("FORBIDDEN");
  });
});
