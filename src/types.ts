/**
 * Domain types for LostLink AI.
 *
 * Privacy invariant: `FoundItem.notes`, `FoundItem.privateDetails` and
 * `FoundItem.imageBase64` are server-only. Nothing in `http/dto.ts` may
 * serialise them into a public response.
 */

export const CATEGORIES = [
  "Wallet",
  "Phone",
  "ID card",
  "Earbuds",
  "Keys",
  "Bag",
  "Other"
] as const;

export type Category = (typeof CATEGORIES)[number];

export const LOST_CATEGORY_INPUTS = [...CATEGORIES, "Not sure"] as const;
export type LostCategoryInput = (typeof LOST_CATEGORY_INPUTS)[number];

export interface CampusLocation {
  name: string;
  lat: number;
  lng: number;
}

export interface VisualAttributes {
  colors: string[];
  materials: string[];
  shape?: string;
  features: string[];
}

export interface PrivateDetail {
  id: string;
  prompt: string;
  answer: string;
  aliases: string[];
  source: "gemini" | "heuristic" | "seed";
}

export type FoundStatus =
  "open" | "review" | "matched" | "claimed" | "recovered";

export interface FoundItem {
  id: string;
  /** Human-readable case id, e.g. LL-0091. One case per found item. */
  caseId: string;
  category: Category;
  title: string;
  publicTraits: string[];
  /** Never serialise. Used only to generate and grade ownership questions. */
  privateDetails: PrivateDetail[];
  location: CampusLocation;
  foundAt: string;
  dropOffDesk: string;
  /** Never serialise — free text may contain private identifiers. */
  notes: string;
  hasImage: boolean;
  /** Never serialise. Served only via a signed, post-verification token. */
  imageMime?: string;
  /** Never serialise. */
  imageBase64?: string;
  visual: VisualAttributes;
  status: FoundStatus;
  warnings: string[];
  recoveredAt?: string;
  createdAt: string;
}

export type LostStatus = "open" | "matched" | "verified" | "closed";

export interface LostReport {
  id: string;
  category: Category;
  /** Owner's description. Only returned to the owner. */
  description: string;
  location: CampusLocation;
  lostAt: string;
  contact: string;
  claimantId: string;
  hasImage: boolean;
  imageMime?: string;
  imageBase64?: string;
  visual: VisualAttributes;
  status: LostStatus;
  createdAt: string;
}

export type MatchBand = "auto" | "review" | "hidden";
export type ReviewDecision = "approved" | "rejected";

export interface MatchSignals {
  /** null when the image signal is unavailable (at least one side has no photo). */
  image: number | null;
  text: number;
  location: number;
  time: number;
}

export interface MatchWeights {
  image: number;
  text: number;
  location: number;
  time: number;
}

export interface MatchRecord {
  id: string;
  caseId: string;
  foundItemId: string;
  lostReportId: string;
  score: number;
  signals: MatchSignals;
  weights: MatchWeights;
  band: MatchBand;
  rationale: string;
  verificationReady: boolean;
  decision?: ReviewDecision;
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type SessionStatus = "pending" | "passed" | "flagged";

export interface VerificationQuestion {
  id: string;
  prompt: string;
}

export interface VerificationSession {
  id: string;
  matchId: string;
  foundItemId: string;
  lostReportId: string;
  claimantId: string;
  questionIds: string[];
  attemptsUsed: number;
  maxAttempts: number;
  status: SessionStatus;
  /** SHA-256 hash of the single-use handover code; plaintext is never stored. */
  pickupCodeHash?: string;
  pickupCodeExpiresAt?: string;
  passedAt?: string;
  issuedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PickupCodeRecord {
  hash: string;
  sessionId: string;
  matchId: string;
  foundItemId: string;
  lostReportId: string;
  expiresAt: string;
  createdAt: string;
  usedAt?: string;
}

export interface FraudFlag {
  id: string;
  sessionId: string;
  matchId: string;
  foundItemId: string;
  lostReportId: string;
  claimantId: string;
  answers: Array<{ questionId: string; answer: string }>;
  correctCount: number;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  caseId: string;
  recipient: string;
  channel: "in_app";
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
}

export interface TraceRecord {
  id: string;
  caseId: string;
  agent: string;
  action: string;
  durationMs: number;
  ok: boolean;
  at: string;
  meta?: Record<string, unknown>;
}

export interface HandoverRecord {
  id: string;
  sessionId: string;
  matchId: string;
  foundItemId: string;
  lostReportId: string;
  codeHash: string;
  desk: string;
  closedAt: string;
}

/* ── API DTOs (safe to serialise) ─────────────────────────────────────────── */

export interface PublicFoundItem {
  id: string;
  caseId: string;
  category: Category;
  title: string;
  publicTraits: string[];
  location: string;
  foundAt: string;
  dropOffDesk: string;
  hasImage: boolean;
  /** Images are never public before ownership verification. */
  imageProtected: true;
  /** How many private questions this item can support. Never the answers. */
  privateDetailCount: number;
  status: FoundStatus;
  warnings: string[];
}

export interface PublicVerificationState {
  sessionId: string;
  status: SessionStatus;
  attemptsRemaining: number;
}

export interface PublicMatch {
  id: string;
  caseId: string;
  score: number;
  percent: number;
  band: MatchBand;
  signals: MatchSignals;
  weights: MatchWeights;
  rationale: string;
  canVerify: boolean;
  reviewStatus: "none" | "approved" | "rejected";
  item: PublicFoundItem;
  verification: PublicVerificationState | null;
  createdAt: string;
}

export interface PublicLostReport {
  id: string;
  category: Category;
  description: string;
  location: string;
  lostAt: string;
  status: LostStatus;
  createdAt: string;
}

export interface PublicFraudFlag {
  id: string;
  caseId: string;
  sessionId: string;
  claimantId: string;
  correctCount: number;
  answers: Array<{ questionId: string; answer: string }>;
  createdAt: string;
}

export interface AdminDashboard {
  generatedAt: string;
  counts: {
    openFound: number;
    needsReview: number;
    handoverPending: number;
    recovered: number;
    flaggedClaims: number;
  };
  openFound: PublicFoundItem[];
  needsReview: Array<{
    kind: "match" | "item";
    caseId: string;
    matchId: string | null;
    foundItemId: string;
    title: string;
    score: number | null;
    percent: number | null;
    reason: string;
  }>;
  handoverPending: Array<{
    sessionId: string;
    caseId: string;
    matchId: string;
    claimantId: string;
    itemTitle: string;
    issuedAt: string | null;
    expiresAt: string | null;
  }>;
  recovered: Array<{
    caseId: string;
    foundItemId: string;
    title: string;
    recoveredAt: string;
  }>;
  fraudFlags: PublicFraudFlag[];
}
