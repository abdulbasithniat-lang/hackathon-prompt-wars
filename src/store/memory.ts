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
import type { PickupConsumeResult, Store } from "./repository.js";

type Filter<K extends string, V> = Partial<Record<K, V>>;

function clone<T>(value: T): T {
  return structuredClone(value);
}

/** Serialisable full-store snapshot used by the durable file adapter. */
export interface StoreSnapshot {
  version: 1;
  found: FoundItem[];
  lost: LostReport[];
  matches: MatchRecord[];
  sessions: VerificationSession[];
  pickups: PickupCodeRecord[];
  flags: FraudFlag[];
  notifications: NotificationRecord[];
  traces: TraceRecord[];
  handovers: HandoverRecord[];
  counters: Record<string, number>;
  sequence: number;
}

/**
 * In-memory Store implementation. Every method clones on read/write so agents
 * cannot mutate shared state by accident.
 *
 * Production swap: implement this interface with Firestore transactions. The
 * `consumePickup` check-and-set must be a transaction in that adapter.
 */
export class MemoryStore implements Store {
  private found = new Map<string, FoundItem>();
  private lost = new Map<string, LostReport>();
  private matches = new Map<string, MatchRecord>();
  private matchByPair = new Map<string, string>();
  private sessions = new Map<string, VerificationSession>();
  private pickups = new Map<string, PickupCodeRecord>();
  private flags: FraudFlag[] = [];
  private notifications: NotificationRecord[] = [];
  private traces: TraceRecord[] = [];
  private handovers: HandoverRecord[] = [];
  private counters = new Map<string, number>();
  private sequence = 0;

  async reset(): Promise<void> {
    this.found.clear();
    this.lost.clear();
    this.matches.clear();
    this.matchByPair.clear();
    this.sessions.clear();
    this.pickups.clear();
    this.flags = [];
    this.notifications = [];
    this.traces = [];
    this.handovers = [];
    this.counters.clear();
    this.sequence = 0;
  }

  /** Full, structured clone of the store. Safe to persist as JSON. */
  snapshot(): StoreSnapshot {
    return {
      version: 1,
      found: [...this.found.values()].map(clone),
      lost: [...this.lost.values()].map(clone),
      matches: [...this.matches.values()].map(clone),
      sessions: [...this.sessions.values()].map(clone),
      pickups: [...this.pickups.values()].map(clone),
      flags: this.flags.map(clone),
      notifications: this.notifications.map(clone),
      traces: this.traces.map(clone),
      handovers: this.handovers.map(clone),
      counters: Object.fromEntries(this.counters),
      sequence: this.sequence
    };
  }

  /** Rehydrates from a snapshot produced by `snapshot()`. */
  restore(snapshot: StoreSnapshot): void {
    this.found.clear();
    this.lost.clear();
    this.matches.clear();
    this.matchByPair.clear();
    this.sessions.clear();
    this.pickups.clear();
    this.flags = [];
    this.notifications = [];
    this.traces = [];
    this.handovers = [];
    this.counters.clear();
    this.sequence = 0;
    for (const item of snapshot.found ?? [])
      this.found.set(item.id, clone(item));
    for (const report of snapshot.lost ?? []) {
      this.lost.set(report.id, clone(report));
    }
    for (const match of snapshot.matches ?? []) {
      this.matches.set(match.id, clone(match));
      this.matchByPair.set(
        `${match.foundItemId}|${match.lostReportId}`,
        match.id
      );
    }
    for (const session of snapshot.sessions ?? []) {
      this.sessions.set(session.id, clone(session));
    }
    for (const pickup of snapshot.pickups ?? []) {
      this.pickups.set(pickup.hash, clone(pickup));
    }
    this.flags = (snapshot.flags ?? []).map(clone);
    this.notifications = (snapshot.notifications ?? []).map(clone);
    this.traces = (snapshot.traces ?? []).map(clone);
    this.handovers = (snapshot.handovers ?? []).map(clone);
    this.counters = new Map(Object.entries(snapshot.counters ?? {}));
    this.sequence = snapshot.sequence ?? 0;
  }

  nextId(prefix: string, start = 1, pad = 0): string {
    const current = this.counters.get(prefix) ?? start - 1;
    const next = current + 1;
    this.counters.set(prefix, next);
    if (pad > 0) return `${prefix}${String(next).padStart(pad, "0")}`;
    return `${prefix}${next}`;
  }

  private traceId(): string {
    this.sequence += 1;
    return `T${this.sequence}`;
  }

  async createFound(item: FoundItem): Promise<FoundItem> {
    if (this.found.has(item.id))
      throw new Error(`Found item ${item.id} exists`);
    this.found.set(item.id, clone(item));
    return clone(item);
  }

  async updateFound(item: FoundItem): Promise<FoundItem> {
    if (!this.found.has(item.id))
      throw new Error(`Found item ${item.id} missing`);
    this.found.set(item.id, clone(item));
    return clone(item);
  }

  async getFound(id: string): Promise<FoundItem | undefined> {
    const value = this.found.get(id);
    return value ? clone(value) : undefined;
  }

  async listFound(
    filter?: Filter<"status", FoundStatus>
  ): Promise<FoundItem[]> {
    const values = [...this.found.values()];
    const filtered = filter?.status
      ? values.filter((item) => item.status === filter.status)
      : values;
    return filtered.map(clone);
  }

  async createLost(report: LostReport): Promise<LostReport> {
    if (this.lost.has(report.id))
      throw new Error(`Lost report ${report.id} exists`);
    this.lost.set(report.id, clone(report));
    return clone(report);
  }

  async updateLost(report: LostReport): Promise<LostReport> {
    if (!this.lost.has(report.id)) {
      throw new Error(`Lost report ${report.id} missing`);
    }
    this.lost.set(report.id, clone(report));
    return clone(report);
  }

  async getLost(id: string): Promise<LostReport | undefined> {
    const value = this.lost.get(id);
    return value ? clone(value) : undefined;
  }

  async listLost(filter?: Filter<"status", LostStatus>): Promise<LostReport[]> {
    const values = [...this.lost.values()];
    const filtered = filter?.status
      ? values.filter((report) => report.status === filter.status)
      : values;
    return filtered.map(clone);
  }

  async saveMatch(match: MatchRecord): Promise<MatchRecord> {
    this.matches.set(match.id, clone(match));
    this.matchByPair.set(
      `${match.foundItemId}|${match.lostReportId}`,
      match.id
    );
    return clone(match);
  }

  async getMatch(id: string): Promise<MatchRecord | undefined> {
    const value = this.matches.get(id);
    return value ? clone(value) : undefined;
  }

  async getMatchByPair(
    foundItemId: string,
    lostReportId: string
  ): Promise<MatchRecord | undefined> {
    const id = this.matchByPair.get(`${foundItemId}|${lostReportId}`);
    if (!id) return undefined;
    const value = this.matches.get(id);
    return value ? clone(value) : undefined;
  }

  async listMatches(
    filter?: Filter<"lostReportId" | "foundItemId", string> & {
      bands?: MatchBand[];
    }
  ): Promise<MatchRecord[]> {
    let values = [...this.matches.values()];
    if (filter?.lostReportId) {
      values = values.filter(
        (match) => match.lostReportId === filter.lostReportId
      );
    }
    if (filter?.foundItemId) {
      values = values.filter(
        (match) => match.foundItemId === filter.foundItemId
      );
    }
    if (filter?.bands && filter.bands.length > 0) {
      const allowed = new Set(filter.bands);
      values = values.filter((match) => allowed.has(match.band));
    }
    return values.map(clone);
  }

  async createSession(
    session: VerificationSession
  ): Promise<VerificationSession> {
    if (this.sessions.has(session.id)) {
      throw new Error(`Session ${session.id} exists`);
    }
    this.sessions.set(session.id, clone(session));
    return clone(session);
  }

  async updateSession(
    session: VerificationSession
  ): Promise<VerificationSession> {
    if (!this.sessions.has(session.id)) {
      throw new Error(`Session ${session.id} missing`);
    }
    this.sessions.set(session.id, clone(session));
    return clone(session);
  }

  async getSession(id: string): Promise<VerificationSession | undefined> {
    const value = this.sessions.get(id);
    return value ? clone(value) : undefined;
  }

  async findSessionByMatch(
    matchId: string
  ): Promise<VerificationSession | undefined> {
    const found = [...this.sessions.values()].find(
      (session) => session.matchId === matchId
    );
    return found ? clone(found) : undefined;
  }

  async listSessions(
    filter?: Filter<"status", SessionStatus>
  ): Promise<VerificationSession[]> {
    const values = [...this.sessions.values()];
    const filtered = filter?.status
      ? values.filter((session) => session.status === filter.status)
      : values;
    return filtered.map(clone);
  }

  async savePickup(record: PickupCodeRecord): Promise<PickupCodeRecord> {
    if (this.pickups.has(record.hash)) {
      throw new Error("Pickup code collision");
    }
    this.pickups.set(record.hash, clone(record));
    return clone(record);
  }

  async getPickupByHash(hash: string): Promise<PickupCodeRecord | undefined> {
    const value = this.pickups.get(hash);
    return value ? clone(value) : undefined;
  }

  async getPickupBySession(
    sessionId: string
  ): Promise<PickupCodeRecord | undefined> {
    const found = [...this.pickups.values()].find(
      (pickup) => pickup.sessionId === sessionId
    );
    return found ? clone(found) : undefined;
  }

  async updatePickup(record: PickupCodeRecord): Promise<PickupCodeRecord> {
    if (!this.pickups.has(record.hash)) {
      throw new Error("Pickup code missing");
    }
    this.pickups.set(record.hash, clone(record));
    return clone(record);
  }

  async listPickups(): Promise<PickupCodeRecord[]> {
    return [...this.pickups.values()].map(clone);
  }

  /**
   * Atomic in-process check-and-set. This body performs no `await`, so the
   * read/validate/write sequence cannot interleave with another request.
   */
  async consumePickup(hash: string, at: string): Promise<PickupConsumeResult> {
    const record = this.pickups.get(hash);
    if (!record) return { status: "missing" };
    if (record.usedAt) return { status: "used", record: clone(record) };
    if (Date.parse(record.expiresAt) <= Date.parse(at)) {
      return { status: "expired", record: clone(record) };
    }
    const updated: PickupCodeRecord = { ...record, usedAt: at };
    this.pickups.set(hash, updated);
    return { status: "ok", record: clone(updated) };
  }

  async createFlag(flag: FraudFlag): Promise<FraudFlag> {
    this.flags.push(clone(flag));
    return clone(flag);
  }

  async listFlags(): Promise<FraudFlag[]> {
    return this.flags.map(clone);
  }

  async createNotification(
    notification: NotificationRecord
  ): Promise<NotificationRecord> {
    this.notifications.push(clone(notification));
    return clone(notification);
  }

  async listNotifications(
    filter?: Filter<"recipient", string>
  ): Promise<NotificationRecord[]> {
    const values = filter?.recipient
      ? this.notifications.filter(
          (notification) => notification.recipient === filter.recipient
        )
      : this.notifications;
    return values.map(clone);
  }

  async addTrace(trace: Omit<TraceRecord, "id">): Promise<TraceRecord> {
    const record: TraceRecord = { ...trace, id: this.traceId() };
    this.traces.push(record);
    return clone(record);
  }

  async listTraces(caseId: string): Promise<TraceRecord[]> {
    return this.traces
      .filter((trace) => trace.caseId === caseId)
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      .map(clone);
  }

  async createHandover(handover: HandoverRecord): Promise<HandoverRecord> {
    this.handovers.push(clone(handover));
    return clone(handover);
  }

  async listHandovers(): Promise<HandoverRecord[]> {
    return this.handovers.map(clone);
  }
}

export function createMemoryStore(): Store {
  return new MemoryStore();
}
