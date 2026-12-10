import type {
  AdminDashboard,
  CampusLocation,
  Category,
  FoundItem,
  LostReport,
  MatchRecord,
  NotificationRecord,
  PublicFoundItem,
  PublicMatch,
  PublicLostReport,
  ReviewDecision,
  TraceRecord,
  VerificationSession
} from "../types.js";
import { CATEGORIES, LOST_CATEGORY_INPUTS } from "../types.js";
import type { AppConfig } from "../config.js";
import type { Store } from "../store/repository.js";
import type { Logger } from "../lib/logger.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import {
  AUTO_THRESHOLD,
  DEFAULT_WEIGHTS,
  LOCATION_RADIUS_METERS,
  NO_IMAGE_WEIGHTS,
  REVIEW_THRESHOLD,
  TIME_TAU_MINUTES,
  confidencePercent
} from "../lib/scoring.js";
import { DROP_OFF_DESKS } from "../lib/campus.js";
import { isVerificationReady } from "./verification.js";
import type { IntakeAgent } from "./intake.js";
import type { MatchingAgent } from "./matching.js";
import type { NotificationAgent } from "./notification.js";
import type { RecoveryAgent } from "./recovery.js";
import { seedDemo } from "../store/seed.js";
import {
  toPublicFound,
  toPublicFraudFlag,
  toPublicLost,
  toPublicMatch
} from "../http/dto.js";

export interface FoundSubmission {
  category?: Category;
  title?: string;
  location: CampusLocation;
  foundAt?: string;
  dropOffDesk: string;
  notes: string;
  image?: { base64: string; mime: string };
}

export interface LostSubmission {
  category?: Category;
  description: string;
  location: CampusLocation;
  lostAt?: string;
  contact: string;
  claimantId: string;
  image?: { base64: string; mime: string };
}

export interface FoundSubmissionResult {
  item: PublicFoundItem;
  matches: PublicMatch[];
}

export interface LostSubmissionResult {
  report: PublicLostReport;
  matches: PublicMatch[];
}

const MAX_CLOCK_SKEW_MS = 5 * 60_000;

/**
 * Supervisor Agent. It owns the workflow graph — intake → matching →
 * verification → recovery — and is the only place that mutates match state.
 * Keeping orchestration here means each specialist agent stays pure or
 * persistence-agnostic and easy to test.
 */
export class Supervisor {
  constructor(
    private readonly store: Store,
    private readonly config: AppConfig,
    private readonly logger: Logger,
    private readonly intake: IntakeAgent,
    private readonly matching: MatchingAgent,
    private readonly recovery: RecoveryAgent,
    private readonly notifications: NotificationAgent
  ) {}

  private async trace(
    caseId: string,
    agent: string,
    action: string,
    startedAt: number,
    ok: boolean,
    meta?: Record<string, unknown>
  ): Promise<void> {
    await this.store.addTrace({
      caseId,
      agent,
      action,
      durationMs: Math.max(0, Date.now() - startedAt),
      ok,
      at: new Date().toISOString(),
      ...(meta ? { meta } : {})
    });
  }

  private assertWritableTime(iso: string, label: string): void {
    const parsed = Date.parse(iso);
    if (!Number.isFinite(parsed)) {
      throw badRequest(`${label} must be a valid date`);
    }
    if (parsed > Date.now() + MAX_CLOCK_SKEW_MS) {
      throw badRequest(`${label} cannot be in the future`);
    }
  }

  async submitFound(input: FoundSubmission): Promise<FoundSubmissionResult> {
    const startedAt = Date.now();
    const foundAt = new Date(input.foundAt ?? Date.now()).toISOString();
    this.assertWritableTime(foundAt, "foundAt");

    const analysis = await this.intake.analyzeFound({
      category: input.category,
      title: input.title,
      location: input.location,
      foundAt,
      dropOffDesk: input.dropOffDesk,
      notes: input.notes,
      hasImage: Boolean(input.image),
      image: input.image
    });

    const now = new Date().toISOString();
    const status: FoundItem["status"] =
      analysis.privateDetails.length < 3 ? "review" : "open";

    const item: FoundItem = {
      id: this.store.nextId("F"),
      caseId: this.store.nextId("LL-", 91, 4),
      category: analysis.category,
      title: analysis.title,
      publicTraits: analysis.publicTraits,
      privateDetails: analysis.privateDetails,
      location: input.location,
      foundAt,
      dropOffDesk: input.dropOffDesk,
      notes: input.notes,
      hasImage: Boolean(input.image),
      ...(input.image
        ? { imageMime: input.image.mime, imageBase64: input.image.base64 }
        : {}),
      visual: analysis.visual,
      status,
      warnings: analysis.warnings,
      createdAt: now
    };

    await this.store.createFound(item);
    await this.trace(
      item.caseId,
      "Intake",
      "Structured found item",
      startedAt,
      true,
      {
        category: item.category,
        model: analysis.model,
        privateDetails: item.privateDetails.length
      }
    );

    const matches = await this.matchFound(item, true);
    const updated = (await this.store.getFound(item.id)) ?? item;

    return {
      item: toPublicFound(updated),
      matches: await this.publicMatches(matches)
    };
  }

  async submitLost(input: LostSubmission): Promise<LostSubmissionResult> {
    const startedAt = Date.now();
    const lostAt = new Date(input.lostAt ?? Date.now()).toISOString();
    this.assertWritableTime(lostAt, "lostAt");

    const analysis = await this.intake.analyzeLost({
      description: input.description,
      category: input.category,
      locationName: input.location.name,
      hasImage: Boolean(input.image),
      image: input.image
    });

    const now = new Date().toISOString();
    const report: LostReport = {
      id: this.store.nextId("L"),
      category: analysis.category,
      description: input.description,
      location: input.location,
      lostAt,
      contact: input.contact,
      claimantId: input.claimantId,
      hasImage: Boolean(input.image),
      ...(input.image
        ? { imageMime: input.image.mime, imageBase64: input.image.base64 }
        : {}),
      visual: analysis.visual,
      status: "open",
      createdAt: now
    };

    await this.store.createLost(report);
    await this.trace(
      report.id,
      "Intake",
      "Structured lost report",
      startedAt,
      true,
      { category: report.category, model: analysis.model }
    );

    const matches = await this.matchLost(report, true);
    const updated = (await this.store.getLost(report.id)) ?? report;

    return {
      report: toPublicLost(updated),
      matches: await this.publicMatches(matches)
    };
  }

  private async persistMatch(
    found: FoundItem,
    lost: LostReport,
    scored: ReturnType<MatchingAgent["score"]>,
    notify: boolean
  ): Promise<MatchRecord | null> {
    const existing = await this.store.getMatchByPair(found.id, lost.id);

    // Hidden pairs are not stored. An already-surfaced pair is never
    // downgraded, because that would break an admin decision or a session.
    if (scored.band === "hidden") return existing ?? null;

    const now = new Date().toISOString();
    const match: MatchRecord = {
      id: existing?.id ?? this.store.nextId("M"),
      caseId: found.caseId,
      foundItemId: found.id,
      lostReportId: lost.id,
      score: scored.score,
      signals: scored.signals,
      weights: scored.weights,
      band: scored.band,
      rationale: scored.rationale,
      verificationReady: isVerificationReady(found),
      ...(existing?.decision ? { decision: existing.decision } : {}),
      ...(existing?.decidedBy ? { decidedBy: existing.decidedBy } : {}),
      ...(existing?.decidedAt ? { decidedAt: existing.decidedAt } : {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };

    await this.store.saveMatch(match);

    if (notify && !existing && match.band === "auto") {
      await this.notifications.matchFound({
        caseId: found.caseId,
        recipient: lost.contact,
        itemTitle: found.title,
        percent: confidencePercent(match.score),
        band: "auto"
      });
    }

    return match;
  }

  private async matchFound(
    found: FoundItem,
    notify: boolean
  ): Promise<MatchRecord[]> {
    const losts = (await this.store.listLost()).filter(
      (lost) => lost.status === "open" || lost.status === "matched"
    );

    const matches: MatchRecord[] = [];
    const autoLosses = new Set<string>();

    for (const lost of losts) {
      const scored = this.matching.score(found, lost);
      const saved = await this.persistMatch(found, lost, scored, notify);
      if (saved) matches.push(saved);
      if (scored.band === "auto") {
        autoLosses.add(lost.id);
        if (lost.status === "open") {
          await this.store.updateLost({ ...lost, status: "matched" });
        }
      }
    }

    if (autoLosses.size > 0 && found.status === "open") {
      await this.store.updateFound({ ...found, status: "matched" });
    }

    return matches;
  }

  private async matchLost(
    lost: LostReport,
    notify: boolean
  ): Promise<MatchRecord[]> {
    const founds = (await this.store.listFound()).filter(
      (found) =>
        found.status === "open" ||
        found.status === "review" ||
        found.status === "matched"
    );

    const matches: MatchRecord[] = [];
    let hasAuto = false;

    for (const found of founds) {
      const scored = this.matching.score(found, lost);
      const saved = await this.persistMatch(found, lost, scored, notify);
      if (saved) matches.push(saved);
      if (scored.band === "auto") {
        hasAuto = true;
        if (found.status === "open") {
          await this.store.updateFound({ ...found, status: "matched" });
        }
      }
    }

    if (hasAuto && lost.status === "open") {
      await this.store.updateLost({ ...lost, status: "matched" });
    }

    return matches;
  }

  /**
   * Recomputes every pair from scratch. Used at boot and after a reset, so
   * freshly seeded demo data always reflects the live scoring formula rather
   * than hard-coded percentages.
   */
  async reindexAllMatches(): Promise<void> {
    const losts = (await this.store.listLost()).filter(
      (lost) => lost.status === "open" || lost.status === "matched"
    );
    const founds = (await this.store.listFound()).filter(
      (found) =>
        found.status === "open" ||
        found.status === "review" ||
        found.status === "matched"
    );

    const autoPairs: Array<{ foundId: string; lostId: string }> = [];

    for (const lost of losts) {
      for (const found of founds) {
        const scored = this.matching.score(found, lost);
        await this.persistMatch(found, lost, scored, false);
        if (scored.band === "auto") {
          autoPairs.push({ foundId: found.id, lostId: lost.id });
        }
      }
    }

    for (const pair of autoPairs) {
      const found = await this.store.getFound(pair.foundId);
      if (found && found.status === "open") {
        await this.store.updateFound({ ...found, status: "matched" });
      }
      const lost = await this.store.getLost(pair.lostId);
      if (lost && lost.status === "open") {
        await this.store.updateLost({ ...lost, status: "matched" });
      }
    }
  }

  private async publicMatches(matches: MatchRecord[]): Promise<PublicMatch[]> {
    const seen = new Set<string>();
    const output: PublicMatch[] = [];

    for (const match of matches) {
      if (match.band === "hidden" || seen.has(match.id)) continue;
      seen.add(match.id);
      const found = await this.store.getFound(match.foundItemId);
      if (!found) continue;
      const session = await this.store.findSessionByMatch(match.id);
      output.push(toPublicMatch(match, found, session));
    }

    return output.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }

  async matchesForLost(lostReportId: string): Promise<PublicMatch[]> {
    const lost = await this.store.getLost(lostReportId);
    if (!lost) throw notFound("Lost report not found");
    const matches = await this.store.listMatches({
      lostReportId,
      bands: ["auto", "review"]
    });
    return this.publicMatches(matches);
  }

  async matchesForClaimant(claimantId: string): Promise<PublicMatch[]> {
    const losts = (await this.store.listLost()).filter(
      (lost) => lost.claimantId === claimantId
    );
    const matches: MatchRecord[] = [];
    for (const lost of losts) {
      const list = await this.store.listMatches({
        lostReportId: lost.id,
        bands: ["auto", "review"]
      });
      matches.push(...list);
    }
    return this.publicMatches(matches);
  }

  async publicFound(id: string): Promise<PublicFoundItem> {
    const found = await this.store.getFound(id);
    if (!found) throw notFound("Found item not found");
    return toPublicFound(found);
  }

  /**
   * Aggregate, privacy-safe counters for the public landing page. No item,
   * claimant or contact data is included.
   */
  async stats(): Promise<{
    openFound: number;
    openLost: number;
    recovered: number;
    activeMatches: number;
    reviewQueue: number;
    generatedAt: string;
  }> {
    const founds = await this.store.listFound();
    const losts = await this.store.listLost();
    const matches = await this.store.listMatches({ bands: ["auto", "review"] });
    return {
      openFound: founds.filter(
        (found) => found.status === "open" || found.status === "matched"
      ).length,
      openLost: losts.filter(
        (lost) => lost.status === "open" || lost.status === "matched"
      ).length,
      recovered: founds.filter((found) => found.status === "recovered").length,
      activeMatches: matches.filter(
        (match) => !match.decision || match.decision === "approved"
      ).length,
      reviewQueue: matches.filter(
        (match) => match.band === "review" && !match.decision
      ).length,
      generatedAt: new Date().toISOString()
    };
  }

  async dashboard(): Promise<AdminDashboard> {
    const founds = await this.store.listFound();
    const openFound = founds
      .filter((found) => found.status === "open" || found.status === "review")
      .map(toPublicFound);

    const reviewMatches = await this.store.listMatches({ bands: ["review"] });
    const reviewMatchedIds = new Set<string>();
    const needsReview: AdminDashboard["needsReview"] = [];

    for (const match of reviewMatches) {
      if (match.decision) continue;
      const found = await this.store.getFound(match.foundItemId);
      if (!found) continue;
      reviewMatchedIds.add(found.id);
      needsReview.push({
        kind: "match",
        caseId: match.caseId,
        matchId: match.id,
        foundItemId: found.id,
        title: found.title,
        score: match.score,
        percent: confidencePercent(match.score),
        reason: match.rationale
      });
    }

    for (const found of founds) {
      if (found.status !== "review" || reviewMatchedIds.has(found.id)) continue;
      needsReview.push({
        kind: "item",
        caseId: found.caseId,
        matchId: null,
        foundItemId: found.id,
        title: found.title,
        score: null,
        percent: null,
        reason:
          found.warnings.join(" ") ||
          "Requires an in-person identity check at the desk."
      });
    }

    const handoverPending: AdminDashboard["handoverPending"] = [];
    const passedSessions = await this.store.listSessions({ status: "passed" });
    for (const session of passedSessions) {
      const pickup = await this.store.getPickupBySession(session.id);
      if (!pickup || pickup.usedAt) continue;
      const found = await this.store.getFound(session.foundItemId);
      handoverPending.push({
        sessionId: session.id,
        caseId: found?.caseId ?? "unknown",
        matchId: session.matchId,
        claimantId: session.claimantId,
        itemTitle: found?.title ?? "Item",
        issuedAt: session.issuedAt ?? null,
        expiresAt: pickup.expiresAt
      });
    }

    const recovered = founds
      .filter((found) => found.status === "recovered")
      .map((found) => ({
        caseId: found.caseId,
        foundItemId: found.id,
        title: found.title,
        recoveredAt: found.recoveredAt ?? found.createdAt
      }));

    const flags = await this.store.listFlags();
    const fraudFlags = [];
    for (const flag of flags) {
      const found = await this.store.getFound(flag.foundItemId);
      const match = await this.store.getMatch(flag.matchId);
      fraudFlags.push(
        toPublicFraudFlag(flag, found?.caseId ?? match?.caseId ?? "unknown")
      );
    }

    return {
      generatedAt: new Date().toISOString(),
      counts: {
        openFound: openFound.length,
        needsReview: needsReview.length,
        handoverPending: handoverPending.length,
        recovered: recovered.length,
        flaggedClaims: fraudFlags.length
      },
      openFound,
      needsReview,
      handoverPending,
      recovered,
      fraudFlags
    };
  }

  async reviewMatch(
    matchId: string,
    decision: ReviewDecision,
    adminId: string
  ): Promise<PublicMatch> {
    const startedAt = Date.now();
    const match = await this.store.getMatch(matchId);
    if (!match) throw notFound("Match not found");
    if (match.band === "hidden") throw notFound("Match not found");
    if (match.band === "auto") {
      throw conflict("Automatic matches do not require manual review");
    }
    if (match.decision) {
      throw conflict("This match has already been reviewed");
    }

    const now = new Date().toISOString();
    const updated: MatchRecord = {
      ...match,
      decision,
      decidedBy: adminId,
      decidedAt: now,
      updatedAt: now
    };
    await this.store.saveMatch(updated);

    const found = await this.store.getFound(match.foundItemId);
    if (!found) throw notFound("Matched item not found");
    const lost = await this.store.getLost(match.lostReportId);
    if (!lost) throw notFound("Lost report not found");

    if (decision === "approved" && lost.status === "open") {
      await this.store.updateLost({ ...lost, status: "matched" });
    }

    await this.notifications.matchDecision(
      match.caseId,
      lost.contact,
      found.title,
      decision
    );
    await this.trace(
      match.caseId,
      "Supervisor",
      "Manual match review",
      startedAt,
      true,
      {
        matchId: match.id,
        decision
      }
    );

    const session = await this.store.findSessionByMatch(match.id);
    return toPublicMatch(updated, found, session);
  }

  async reset(): Promise<AdminDashboard> {
    await this.store.reset();
    if (this.config.seedDemo) {
      await seedDemo(this.store);
    }
    await this.reindexAllMatches();
    this.logger.info("Store reset", { seeded: this.config.seedDemo });
    return this.dashboard();
  }

  async tracesFor(caseId: string): Promise<TraceRecord[]> {
    return this.store.listTraces(caseId);
  }

  async notificationsFor(recipient: string): Promise<NotificationRecord[]> {
    return this.store.listNotifications({ recipient });
  }

  async startVerification(
    matchId: string,
    claimantId: string
  ): Promise<Awaited<ReturnType<RecoveryAgent["start"]>>> {
    return this.recovery.start(matchId, claimantId);
  }

  async submitVerification(
    sessionId: string,
    claimantId: string,
    answers: Array<{ questionId: string; answer: string }>
  ): Promise<Awaited<ReturnType<RecoveryAgent["submitAnswers"]>>> {
    return this.recovery.submitAnswers(sessionId, claimantId, answers);
  }

  async issueImageToken(
    sessionId: string,
    claimantId: string
  ): Promise<Awaited<ReturnType<RecoveryAgent["issueImageToken"]>>> {
    return this.recovery.issueImageToken(sessionId, claimantId);
  }

  async protectedImage(
    itemId: string,
    token: string
  ): Promise<Awaited<ReturnType<RecoveryAgent["protectedImage"]>>> {
    return this.recovery.protectedImage(itemId, token);
  }

  async handover(
    code: string,
    desk?: string
  ): Promise<Awaited<ReturnType<RecoveryAgent["handover"]>>> {
    return this.recovery.handover(code, desk);
  }

  async verificationSession(
    sessionId: string,
    claimantId: string
  ): Promise<{
    session: VerificationSession;
    questions: Array<{ id: string; prompt: string }>;
  }> {
    return this.recovery.getSession(sessionId, claimantId);
  }

  meta(): Record<string, unknown> {
    return {
      product: "LostLink AI",
      version: this.config.version,
      environment: this.config.nodeEnv,
      persistence: {
        backend: this.config.storeBackend,
        durable: this.config.storeBackend === "file"
      },
      categories: [...CATEGORIES],
      lostCategoryInputs: [...LOST_CATEGORY_INPUTS],
      dropOffDesks: [...DROP_OFF_DESKS],
      scoring: {
        weights: { ...DEFAULT_WEIGHTS },
        noImageWeights: { ...NO_IMAGE_WEIGHTS },
        autoThreshold: AUTO_THRESHOLD,
        reviewThreshold: REVIEW_THRESHOLD,
        locationRadiusMeters: LOCATION_RADIUS_METERS,
        timeTauMinutes: TIME_TAU_MINUTES,
        rules: {
          foundBeforeLost: 0,
          sameBuilding: 1,
          imageProtectedUntilVerified: true
        }
      },
      verification: {
        questions: 3,
        requiredCorrect: 2,
        maxAttempts: 2,
        onExhaustion: "flagged"
      },
      pickupCode: {
        format: "LNK + 6 characters",
        ttlHours: this.config.pickupCodeTtlHours,
        singleUse: true
      },
      imageAccess: {
        tokenTtlSeconds: this.config.imageTokenTtlSeconds,
        requiresPassedVerification: true
      },
      agents: [
        "Intake",
        "Matching",
        "Verification",
        "Notification",
        "Recovery",
        "Supervisor"
      ],
      vision: {
        provider: "Google Gemini",
        model: this.config.geminiModel,
        configured: Boolean(this.config.geminiApiKey),
        fallback: "deterministic offline extractor"
      }
    };
  }
}
