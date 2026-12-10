import type {
  FoundItem,
  FraudFlag,
  HandoverRecord,
  LostReport,
  MatchRecord,
  PickupCodeRecord,
  VerificationQuestion,
  VerificationSession
} from "../types.js";
import type { Store } from "../store/repository.js";
import type { Logger } from "../lib/logger.js";
import type { VerificationAgent } from "./verification.js";
import type { NotificationAgent } from "./notification.js";
import {
  conflict,
  forbidden,
  gone,
  locked,
  notFound,
  unauthorized
} from "../lib/errors.js";
import {
  addHours,
  generatePickupCode,
  hashPickupCode,
  newSessionId,
  normalizePickupCode,
  signImageToken,
  verifyImageToken
} from "../lib/security.js";

export interface RecoveryConfig {
  pickupCodePepper: string;
  pickupCodeTtlHours: number;
  imageTokenSecret: string;
  imageTokenTtlSeconds: number;
}

export interface StartVerificationResult {
  session: VerificationSession;
  questions: VerificationQuestion[];
  reused: boolean;
}

export interface AnswerResult {
  passed: boolean;
  flagged: boolean;
  correctCount: number;
  total: number;
  attemptsRemaining: number;
  pickupCode?: string;
  pickupExpiresAt?: string;
  imageToken?: string;
  imageUrl?: string;
}

export interface HandoverResult {
  handoverId: string;
  caseId: string;
  matchId: string;
  itemTitle: string;
  desk: string;
  closedAt: string;
}

export interface ProtectedImage {
  buffer: Buffer;
  mime: string;
}

export interface ImageAccess {
  token: string;
  url: string;
  expiresAt: string;
}

const MAX_ATTEMPTS = 2;

export function sessionState(session: VerificationSession): {
  id: string;
  status: VerificationSession["status"];
  attemptsRemaining: number;
} {
  return {
    id: session.id,
    status: session.status,
    attemptsRemaining: Math.max(0, session.maxAttempts - session.attemptsUsed)
  };
}

/**
 * Recovery Agent: owns everything between "a match exists" and "the item is
 * in the owner's hands". It is the only module that can mint or consume a
 * pickup code, and it never exposes an expected answer.
 */
export class RecoveryAgent {
  constructor(
    private readonly store: Store,
    private readonly verification: VerificationAgent,
    private readonly notifications: NotificationAgent,
    private readonly logger: Logger,
    private readonly config: RecoveryConfig
  ) {}

  private async trace(
    caseId: string,
    action: string,
    startedAt: number,
    ok: boolean,
    meta?: Record<string, unknown>
  ): Promise<void> {
    await this.store.addTrace({
      caseId,
      agent: "Recovery",
      action,
      durationMs: Math.max(0, Date.now() - startedAt),
      ok,
      at: new Date().toISOString(),
      ...(meta ? { meta } : {})
    });
  }

  private async loadContext(matchId: string): Promise<{
    match: MatchRecord;
    found: FoundItem;
    lost: LostReport;
  }> {
    const match = await this.store.getMatch(matchId);
    if (!match) throw notFound("Match not found");
    const found = await this.store.getFound(match.foundItemId);
    if (!found) throw notFound("Matched item not found");
    const lost = await this.store.getLost(match.lostReportId);
    if (!lost) throw notFound("Lost report not found");
    return { match, found, lost };
  }

  private assertOwner(lost: LostReport, claimantId: string): void {
    if (lost.claimantId && lost.claimantId !== claimantId) {
      throw forbidden("This case belongs to a different claimant");
    }
  }

  private questionsFor(
    session: VerificationSession,
    prompts: Map<string, string>
  ): VerificationQuestion[] {
    return session.questionIds
      .map((id) => {
        const prompt = prompts.get(id);
        return prompt ? { id, prompt } : null;
      })
      .filter(
        (question): question is VerificationQuestion => question !== null
      );
  }

  private async promptMap(itemId: string): Promise<Map<string, string>> {
    const found = await this.store.getFound(itemId);
    const map = new Map<string, string>();
    for (const detail of found?.privateDetails ?? []) {
      map.set(detail.id, detail.prompt);
    }
    return map;
  }

  async start(
    matchId: string,
    claimantId: string
  ): Promise<StartVerificationResult> {
    const startedAt = Date.now();
    const { match, found, lost } = await this.loadContext(matchId);
    this.assertOwner(lost, claimantId);

    if (match.band === "hidden") {
      throw notFound("Match not found");
    }
    if (!match.verificationReady) {
      throw conflict(
        "This item needs an in-person identity check at the security desk."
      );
    }
    if (match.band === "review" && match.decision !== "approved") {
      throw conflict("This match is still waiting for security desk review.");
    }
    if (found.status === "recovered" || found.status === "claimed") {
      throw conflict("This item has already been recovered.");
    }

    const existing = await this.store.findSessionByMatch(match.id);
    if (existing) {
      if (existing.status === "flagged") {
        throw locked(
          "This claim was flagged for review. Please contact the security desk."
        );
      }
      if (existing.status === "passed") {
        throw conflict(
          "Ownership is already verified. Use your pickup code to collect the item."
        );
      }
      const prompts = await this.promptMap(existing.foundItemId);
      return {
        session: existing,
        questions: this.questionsFor(existing, prompts),
        reused: true
      };
    }

    const questions = this.verification.buildQuestions(found);
    if (questions.length < 3) {
      throw conflict(
        "This item needs an in-person identity check at the security desk."
      );
    }

    const now = new Date().toISOString();
    const session: VerificationSession = {
      id: newSessionId(),
      matchId: match.id,
      foundItemId: match.foundItemId,
      lostReportId: match.lostReportId,
      claimantId,
      questionIds: questions.map((question) => question.id),
      attemptsUsed: 0,
      maxAttempts: MAX_ATTEMPTS,
      status: "pending",
      createdAt: now,
      updatedAt: now
    };

    await this.store.createSession(session);
    await this.trace(
      match.caseId,
      "Opened verification session",
      startedAt,
      true,
      {
        sessionId: session.id,
        matchId: match.id
      }
    );

    return { session, questions, reused: false };
  }

  async getSession(
    sessionId: string,
    claimantId: string
  ): Promise<{
    session: VerificationSession;
    questions: VerificationQuestion[];
  }> {
    const session = await this.store.getSession(sessionId);
    if (!session) throw notFound("Verification session not found");
    const lost = await this.store.getLost(session.lostReportId);
    if (!lost) throw notFound("Lost report not found");
    this.assertOwner(lost, claimantId);
    const prompts = await this.promptMap(session.foundItemId);
    return {
      session,
      questions:
        session.status === "pending" ? this.questionsFor(session, prompts) : []
    };
  }

  async submitAnswers(
    sessionId: string,
    claimantId: string,
    answers: Array<{ questionId: string; answer: string }>
  ): Promise<AnswerResult> {
    const startedAt = Date.now();
    const session = await this.store.getSession(sessionId);
    if (!session) throw notFound("Verification session not found");

    const found = await this.store.getFound(session.foundItemId);
    if (!found) throw notFound("Item not found");
    const lost = await this.store.getLost(session.lostReportId);
    if (!lost) throw notFound("Lost report not found");
    this.assertOwner(lost, claimantId);

    if (session.status === "flagged") {
      throw locked(
        "This claim was flagged for review. Please contact the security desk."
      );
    }
    if (session.status === "passed") {
      throw conflict(
        "Ownership is already verified. Use your pickup code to collect the item."
      );
    }
    if (session.attemptsUsed >= session.maxAttempts) {
      throw locked("No verification attempts remaining.");
    }

    const prompts = await this.promptMap(session.foundItemId);
    const questions = this.questionsFor(session, prompts);
    const grade = this.verification.grade(found, questions, answers);

    const now = new Date();
    const attemptsUsed = session.attemptsUsed + 1;
    const updated: VerificationSession = {
      ...session,
      attemptsUsed,
      updatedAt: now.toISOString()
    };

    if (grade.passed) {
      const code = generatePickupCode();
      const hash = hashPickupCode(code, this.config.pickupCodePepper);
      const expiresAt = addHours(
        now.toISOString(),
        this.config.pickupCodeTtlHours
      );

      const pickup: PickupCodeRecord = {
        hash,
        sessionId: session.id,
        matchId: session.matchId,
        foundItemId: session.foundItemId,
        lostReportId: session.lostReportId,
        expiresAt,
        createdAt: now.toISOString()
      };

      updated.status = "passed";
      updated.passedAt = now.toISOString();
      updated.issuedAt = now.toISOString();
      updated.pickupCodeHash = hash;
      updated.pickupCodeExpiresAt = expiresAt;

      await this.store.savePickup(pickup);
      await this.store.updateSession(updated);
      await this.notifications.ownershipVerified(
        found.caseId,
        lost.contact,
        found.title
      );

      let imageToken: string | undefined;
      let imageUrl: string | undefined;
      if (found.hasImage && found.imageBase64) {
        const access = this.mintImageToken(session.id, found.id);
        imageToken = access.token;
        imageUrl = access.url;
      }

      await this.trace(found.caseId, "Ownership verified", startedAt, true, {
        sessionId: session.id,
        correctCount: grade.correctCount,
        total: grade.total
      });

      return {
        passed: true,
        flagged: false,
        correctCount: grade.correctCount,
        total: grade.total,
        attemptsRemaining: Math.max(0, updated.maxAttempts - attemptsUsed),
        pickupCode: code,
        pickupExpiresAt: expiresAt,
        ...(imageToken ? { imageToken } : {}),
        ...(imageUrl ? { imageUrl } : {})
      };
    }

    const attemptsRemaining = Math.max(0, updated.maxAttempts - attemptsUsed);

    if (attemptsRemaining === 0) {
      updated.status = "flagged";
      await this.store.updateSession(updated);

      const flag: FraudFlag = {
        id: this.store.nextId("FR"),
        sessionId: session.id,
        matchId: session.matchId,
        foundItemId: session.foundItemId,
        lostReportId: session.lostReportId,
        claimantId,
        answers: answers.map((answer) => ({
          questionId: answer.questionId.slice(0, 120),
          answer: answer.answer.slice(0, 200)
        })),
        correctCount: grade.correctCount,
        createdAt: now.toISOString()
      };
      await this.store.createFlag(flag);

      this.logger.warn("Verification claim flagged", {
        sessionId: session.id,
        caseId: found.caseId,
        correctCount: grade.correctCount
      });
      await this.trace(
        found.caseId,
        "Claim flagged after failed attempts",
        startedAt,
        false,
        {
          sessionId: session.id,
          correctCount: grade.correctCount,
          total: grade.total
        }
      );

      return {
        passed: false,
        flagged: true,
        correctCount: grade.correctCount,
        total: grade.total,
        attemptsRemaining: 0
      };
    }

    await this.store.updateSession(updated);
    await this.trace(
      found.caseId,
      "Verification attempt failed",
      startedAt,
      true,
      {
        sessionId: session.id,
        correctCount: grade.correctCount,
        total: grade.total,
        attemptsRemaining
      }
    );

    return {
      passed: false,
      flagged: false,
      correctCount: grade.correctCount,
      total: grade.total,
      attemptsRemaining
    };
  }

  private mintImageToken(sessionId: string, itemId: string): ImageAccess {
    const exp =
      Math.floor(Date.now() / 1000) + this.config.imageTokenTtlSeconds;
    const token = signImageToken(
      { itemId, sessionId, exp },
      this.config.imageTokenSecret
    );
    return {
      token,
      url: `/api/found/${encodeURIComponent(itemId)}/image?token=${encodeURIComponent(token)}`,
      expiresAt: new Date(exp * 1000).toISOString()
    };
  }

  async issueImageToken(
    sessionId: string,
    claimantId: string
  ): Promise<ImageAccess> {
    const session = await this.store.getSession(sessionId);
    if (!session) throw notFound("Verification session not found");
    const lost = await this.store.getLost(session.lostReportId);
    if (!lost) throw notFound("Lost report not found");
    this.assertOwner(lost, claimantId);
    if (session.status !== "passed") {
      throw forbidden("Verify ownership before viewing the item photo");
    }
    const found = await this.store.getFound(session.foundItemId);
    if (!found || !found.hasImage || !found.imageBase64) {
      throw notFound("This item has no protected photo");
    }
    return this.mintImageToken(session.id, found.id);
  }

  async protectedImage(itemId: string, token: string): Promise<ProtectedImage> {
    const payload = verifyImageToken(token, this.config.imageTokenSecret);
    if (!payload) {
      throw unauthorized("Image link is invalid or has expired");
    }
    if (payload.itemId !== itemId) {
      throw forbidden("Image token does not belong to this item");
    }
    const session = await this.store.getSession(payload.sessionId);
    if (
      !session ||
      session.status !== "passed" ||
      session.foundItemId !== itemId
    ) {
      throw forbidden("Image access requires a verified ownership session");
    }
    const found = await this.store.getFound(itemId);
    if (!found || !found.imageBase64 || !found.imageMime) {
      throw notFound("Photo not found");
    }
    return {
      buffer: Buffer.from(found.imageBase64, "base64"),
      mime: found.imageMime
    };
  }

  async handover(
    code: string,
    desk: string | undefined
  ): Promise<HandoverResult> {
    const startedAt = Date.now();
    const normalized = normalizePickupCode(code);
    if (normalized.length < 4) {
      throw conflict("Enter a valid pickup code.");
    }

    const hash = hashPickupCode(normalized, this.config.pickupCodePepper);
    const now = new Date().toISOString();
    const consumed = await this.store.consumePickup(hash, now);

    if (consumed.status === "missing") {
      throw notFound("Pickup code not recognised");
    }
    if (consumed.status === "used") {
      throw conflict("This pickup code has already been used");
    }
    if (consumed.status === "expired") {
      throw gone("This pickup code has expired. Ask the desk to reissue it.");
    }

    const record = consumed.record;
    const session = await this.store.getSession(record.sessionId);
    if (!session || session.status !== "passed") {
      throw conflict("This pickup code is not linked to a verified claim");
    }
    const found = await this.store.getFound(record.foundItemId);
    if (!found) throw notFound("Item not found");
    const lost = await this.store.getLost(record.lostReportId);
    if (!lost) throw notFound("Lost report not found");
    if (found.status === "recovered" || found.status === "claimed") {
      throw conflict("This item has already been recovered");
    }

    const closedAt = now;
    await this.store.updateFound({
      ...found,
      status: "recovered",
      recoveredAt: closedAt
    });
    await this.store.updateLost({ ...lost, status: "closed" });

    const handover: HandoverRecord = {
      id: this.store.nextId("H"),
      sessionId: session.id,
      matchId: session.matchId,
      foundItemId: found.id,
      lostReportId: lost.id,
      codeHash: hash,
      desk: desk ?? "Main Security Desk",
      closedAt
    };
    await this.store.createHandover(handover);
    await this.notifications.handoverComplete(
      found.caseId,
      lost.contact,
      found.title,
      handover.desk
    );
    await this.trace(found.caseId, "Pickup code redeemed", startedAt, true, {
      handoverId: handover.id,
      sessionId: session.id,
      desk: handover.desk
    });

    return {
      handoverId: handover.id,
      caseId: found.caseId,
      matchId: session.matchId,
      itemTitle: found.title,
      desk: handover.desk,
      closedAt
    };
  }
}
