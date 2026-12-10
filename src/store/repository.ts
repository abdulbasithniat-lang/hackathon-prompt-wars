import type {
  FoundItem,
  FoundStatus,
  FraudFlag,
  HandoverRecord,
  LostReport,
  LostStatus,
  MatchBand,
  MatchRecord,
  NotificationRecord,
  PickupCodeRecord,
  SessionStatus,
  TraceRecord,
  VerificationSession
} from "../types.js";

export type PickupConsumeResult =
  | { status: "missing" }
  | { status: "used" | "expired"; record: PickupCodeRecord }
  | { status: "ok"; record: PickupCodeRecord };

/**
 * Persistence boundary. The in-memory implementation backs the demo; a
 * Firestore adapter should implement the same contract with transactions for
 * `consumePickup`, `updateSession` and `saveMatch`.
 */
export interface Store {
  reset(): Promise<void>;
  /** Deterministic ids for the demo. A production adapter may use UUIDs. */
  nextId(prefix: string, start?: number, pad?: number): string;

  createFound(item: FoundItem): Promise<FoundItem>;
  updateFound(item: FoundItem): Promise<FoundItem>;
  getFound(id: string): Promise<FoundItem | undefined>;
  listFound(filter?: { status?: FoundStatus }): Promise<FoundItem[]>;

  createLost(report: LostReport): Promise<LostReport>;
  updateLost(report: LostReport): Promise<LostReport>;
  getLost(id: string): Promise<LostReport | undefined>;
  listLost(filter?: { status?: LostStatus }): Promise<LostReport[]>;

  saveMatch(match: MatchRecord): Promise<MatchRecord>;
  getMatch(id: string): Promise<MatchRecord | undefined>;
  getMatchByPair(
    foundItemId: string,
    lostReportId: string
  ): Promise<MatchRecord | undefined>;
  listMatches(filter?: {
    lostReportId?: string;
    foundItemId?: string;
    bands?: MatchBand[];
  }): Promise<MatchRecord[]>;

  createSession(session: VerificationSession): Promise<VerificationSession>;
  updateSession(session: VerificationSession): Promise<VerificationSession>;
  getSession(id: string): Promise<VerificationSession | undefined>;
  findSessionByMatch(
    matchId: string
  ): Promise<VerificationSession | undefined>;
  listSessions(filter?: {
    status?: SessionStatus;
  }): Promise<VerificationSession[]>;

  savePickup(record: PickupCodeRecord): Promise<PickupCodeRecord>;
  getPickupByHash(hash: string): Promise<PickupCodeRecord | undefined>;
  getPickupBySession(
    sessionId: string
  ): Promise<PickupCodeRecord | undefined>;
  updatePickup(record: PickupCodeRecord): Promise<PickupCodeRecord>;
  listPickups(): Promise<PickupCodeRecord[]>;
  consumePickup(hash: string, at: string): Promise<PickupConsumeResult>;

  createFlag(flag: FraudFlag): Promise<FraudFlag>;
  listFlags(): Promise<FraudFlag[]>;

  createNotification(
    notification: NotificationRecord
  ): Promise<NotificationRecord>;
  listNotifications(filter?: {
    recipient?: string;
  }): Promise<NotificationRecord[]>;

  addTrace(trace: Omit<TraceRecord, "id">): Promise<TraceRecord>;
  listTraces(caseId: string): Promise<TraceRecord[]>;

  createHandover(handover: HandoverRecord): Promise<HandoverRecord>;
  listHandovers(): Promise<HandoverRecord[]>;
}
