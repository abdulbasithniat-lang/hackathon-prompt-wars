import type {
  FoundItem,
  FraudFlag,
  LostReport,
  MatchRecord,
  PublicFoundItem,
  PublicFraudFlag,
  PublicLostReport,
  PublicMatch,
  VerificationSession
} from "../types.js";
import { confidencePercent } from "../lib/scoring.js";

/**
 * Public projections are explicit allow-lists. They must never spread a
 * FoundItem, because notes, privateDetails and image bytes are sensitive.
 */
export function toPublicFound(item: FoundItem): PublicFoundItem {
  return {
    id: item.id,
    caseId: item.caseId,
    category: item.category,
    title: item.title,
    publicTraits: [...item.publicTraits],
    location: item.location.name,
    foundAt: item.foundAt,
    dropOffDesk: item.dropOffDesk,
    hasImage: item.hasImage,
    imageProtected: true,
    privateDetailCount: item.privateDetails.length,
    status: item.status,
    warnings: [...item.warnings]
  };
}

export function toPublicLost(report: LostReport): PublicLostReport {
  return {
    id: report.id,
    category: report.category,
    description: report.description,
    location: report.location.name,
    lostAt: report.lostAt,
    status: report.status,
    createdAt: report.createdAt
  };
}

export function toPublicMatch(
  match: MatchRecord,
  found: FoundItem,
  session?: VerificationSession
): PublicMatch {
  const verificationDone =
    session?.status === "passed" || session?.status === "flagged";
  const reviewApproved = match.band === "auto" || match.decision === "approved";

  return {
    id: match.id,
    caseId: match.caseId,
    score: match.score,
    percent: confidencePercent(match.score),
    band: match.band,
    signals: { ...match.signals },
    weights: { ...match.weights },
    rationale: match.rationale,
    canVerify:
      match.verificationReady &&
      reviewApproved &&
      !verificationDone &&
      found.status !== "recovered" &&
      found.status !== "claimed",
    reviewStatus: match.decision ?? "none",
    item: toPublicFound(found),
    verification: session
      ? {
          sessionId: session.id,
          status: session.status,
          attemptsRemaining: Math.max(
            0,
            session.maxAttempts - session.attemptsUsed
          )
        }
      : null,
    createdAt: match.createdAt
  };
}

export function toPublicFraudFlag(
  flag: FraudFlag,
  caseId: string
): PublicFraudFlag {
  return {
    id: flag.id,
    caseId,
    sessionId: flag.sessionId,
    claimantId: flag.claimantId,
    correctCount: flag.correctCount,
    answers: flag.answers.map((answer) => ({ ...answer })),
    createdAt: flag.createdAt
  };
}
