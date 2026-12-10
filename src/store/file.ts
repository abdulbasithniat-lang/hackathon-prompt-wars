import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from "node:fs";
import { dirname } from "node:path";
import type {
  FoundItem,
  FraudFlag,
  HandoverRecord,
  LostReport,
  MatchRecord,
  NotificationRecord,
  PickupCodeRecord,
  TraceRecord,
  VerificationSession
} from "../types.js";
import type { PickupConsumeResult, Store } from "./repository.js";
import { MemoryStore, type StoreSnapshot } from "./memory.js";

/**
 * Durable Store implementation.
 *
 * It keeps the same hot path as `MemoryStore` and writes an atomic snapshot
 * (temp file + rename) after every mutation. Data therefore survives restarts
 * without introducing a database dependency for the demo. The snapshot format
 * is deliberately plain JSON so a Firestore/Postgres adapter can replace it
 * behind the same `Store` interface.
 */
export class FileStore extends MemoryStore implements Store {
  constructor(private readonly filePath: string) {
    super();
    this.load();
  }

  private load(): void {
    if (!existsSync(this.filePath)) return;
    try {
      const parsed = JSON.parse(
        readFileSync(this.filePath, "utf8")
      ) as StoreSnapshot;
      if (parsed && parsed.version === 1) this.restore(parsed);
    } catch {
      // A corrupt snapshot must not stop the service booting. Keep the bad
      // file for inspection and start from a clean, seeded state.
      try {
        renameSync(this.filePath, `${this.filePath}.corrupt`);
      } catch {
        /* best effort */
      }
    }
  }

  private persist(): void {
    const directory = dirname(this.filePath);
    mkdirSync(directory, { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    writeFileSync(temporary, JSON.stringify(this.snapshot()), "utf8");
    renameSync(temporary, this.filePath);
  }

  /** Flush hook for graceful shutdown; writes are already synchronous. */
  flush(): void {
    this.persist();
  }

  override nextId(prefix: string, start = 1, pad = 0): string {
    const id = super.nextId(prefix, start, pad);
    this.persist();
    return id;
  }

  override async reset(): Promise<void> {
    await super.reset();
    this.persist();
  }

  override async createFound(item: FoundItem): Promise<FoundItem> {
    const result = await super.createFound(item);
    this.persist();
    return result;
  }

  override async updateFound(item: FoundItem): Promise<FoundItem> {
    const result = await super.updateFound(item);
    this.persist();
    return result;
  }

  override async createLost(report: LostReport): Promise<LostReport> {
    const result = await super.createLost(report);
    this.persist();
    return result;
  }

  override async updateLost(report: LostReport): Promise<LostReport> {
    const result = await super.updateLost(report);
    this.persist();
    return result;
  }

  override async saveMatch(match: MatchRecord): Promise<MatchRecord> {
    const result = await super.saveMatch(match);
    this.persist();
    return result;
  }

  override async createSession(
    session: VerificationSession
  ): Promise<VerificationSession> {
    const result = await super.createSession(session);
    this.persist();
    return result;
  }

  override async updateSession(
    session: VerificationSession
  ): Promise<VerificationSession> {
    const result = await super.updateSession(session);
    this.persist();
    return result;
  }

  override async savePickup(
    record: PickupCodeRecord
  ): Promise<PickupCodeRecord> {
    const result = await super.savePickup(record);
    this.persist();
    return result;
  }

  override async updatePickup(
    record: PickupCodeRecord
  ): Promise<PickupCodeRecord> {
    const result = await super.updatePickup(record);
    this.persist();
    return result;
  }

  override async consumePickup(
    hash: string,
    at: string
  ): Promise<PickupConsumeResult> {
    const result = await super.consumePickup(hash, at);
    if (result.status === "ok") this.persist();
    return result;
  }

  override async createFlag(flag: FraudFlag): Promise<FraudFlag> {
    const result = await super.createFlag(flag);
    this.persist();
    return result;
  }

  override async createNotification(
    notification: NotificationRecord
  ): Promise<NotificationRecord> {
    const result = await super.createNotification(notification);
    this.persist();
    return result;
  }

  override async addTrace(
    trace: Omit<TraceRecord, "id">
  ): Promise<TraceRecord> {
    const result = await super.addTrace(trace);
    this.persist();
    return result;
  }

  override async createHandover(
    handover: HandoverRecord
  ): Promise<HandoverRecord> {
    const result = await super.createHandover(handover);
    this.persist();
    return result;
  }
}

export function createFileStore(filePath: string): Store {
  return new FileStore(filePath);
}
