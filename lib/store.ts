import fs from "node:fs";
import path from "node:path";
import type {
  AgentTrace,
  FoundItem,
  LostReport,
  MatchRecord,
  NotificationRecord,
} from "./types";

export type CollectionName =
  | "foundItems"
  | "lostReports"
  | "matches"
  | "agentTraces"
  | "notifications";

interface MemoryStore {
  foundItems: FoundItem[];
  lostReports: LostReport[];
  matches: MatchRecord[];
  traces: AgentTrace[];
  notifications: NotificationRecord[];
}

const memory = globalThis as typeof globalThis & {
  __lostlink?: MemoryStore;
  __lostlinkHydrated?: boolean;
  __lostlinkDb?: any;
  __lostlinkPersistTimer?: ReturnType<typeof setTimeout> | null;
};

function resolveDbFilePath(): string {
  const baseDir = process.env.VERCEL
    ? "/tmp"
    : path.join(process.cwd(), "data");
  return path.join(baseDir, "lostlink-db.json");
}

function emptyStore(): MemoryStore {
  return {
    foundItems: [],
    lostReports: [],
    matches: [],
    traces: [],
    notifications: [],
  };
}

function hydrateFromDisk(): MemoryStore {
  if (memory.__lostlink && memory.__lostlinkHydrated) {
    return memory.__lostlink;
  }

  let initial = emptyStore();
  try {
    const filePath = resolveDbFilePath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        initial = {
          foundItems: Array.isArray(parsed.foundItems) ? parsed.foundItems : [],
          lostReports: Array.isArray(parsed.lostReports) ? parsed.lostReports : [],
          matches: Array.isArray(parsed.matches) ? parsed.matches : [],
          traces: Array.isArray(parsed.traces) ? parsed.traces : [],
          notifications: Array.isArray(parsed.notifications)
            ? parsed.notifications
            : [],
        };
      }
    }
  } catch {
    // Fall back to clean in-memory store if disk read is unavailable.
  }

  memory.__lostlink = initial;
  memory.__lostlinkHydrated = true;
  return initial;
}

/** Coalesce disk writes asynchronously so request paths stay sub-millisecond. */
function persistToDisk(): void {
  if (process.env.NODE_ENV === "test" || process.env.LOSTLINK_NO_DISK === "1") {
    return;
  }
  if (memory.__lostlinkPersistTimer) return;
  memory.__lostlinkPersistTimer = setTimeout(async () => {
    memory.__lostlinkPersistTimer = null;
    try {
      const filePath = resolveDbFilePath();
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
      const tmpPath = `${filePath}.tmp`;
      await fs.promises.writeFile(
        tmpPath,
        JSON.stringify(memory.__lostlink ?? emptyStore())
      );
      await fs.promises.rename(tmpPath, filePath);
    } catch {
      // Ignore read-only filesystem errors; in-memory state remains active.
    }
  }, 25);
  memory.__lostlinkPersistTimer.unref?.();
}

function getMemoryArray(collection: CollectionName): any[] {
  const s = hydrateFromDisk();
  if (collection === "foundItems") return s.foundItems;
  if (collection === "lostReports") return s.lostReports;
  if (collection === "matches") return s.matches;
  if (collection === "agentTraces") return s.traces;
  return s.notifications;
}

/** Check whether Firebase Admin credentials are configured in the environment. */
export function firebaseReady(): boolean {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
  );
}

/** Return a cached Firestore instance when configured, or null for local/file DB mode. */
export async function getAdminDb(): Promise<any | null> {
  if (!firebaseReady()) return null;
  if (memory.__lostlinkDb) return memory.__lostlinkDb;

  const admin = await import("firebase-admin");
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      }),
    });
  }

  memory.__lostlinkDb = admin.firestore();
  return memory.__lostlinkDb;
}

/** Upsert a document in Firestore or the persistent JSON-backed memory store. */
export async function addDoc(
  collection: CollectionName,
  id: string,
  data: any
): Promise<void> {
  const db = await getAdminDb();
  if (db) {
    await db.collection(collection).doc(id).set(data);
    return;
  }

  const arr = getMemoryArray(collection);
  const idx = arr.findIndex((x) => x.id === id);
  if (idx >= 0) arr[idx] = data;
  else arr.push(data);
  persistToDisk();
}

/** List all documents in a collection from Firestore or local store. */
export async function listDocs<T>(collection: CollectionName): Promise<T[]> {
  const db = await getAdminDb();
  if (db) {
    const snap = await db.collection(collection).get();
    return snap.docs.map((d: any) => d.data()) as T[];
  }
  return getMemoryArray(collection) as T[];
}

/** Partially update a document by ID in Firestore or local store. */
export async function updateDoc(
  collection: CollectionName,
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  const db = await getAdminDb();
  if (db) {
    await db.collection(collection).doc(id).update(patch);
    return;
  }
  const item = getMemoryArray(collection).find((x) => x.id === id);
  if (item) {
    Object.assign(item, patch);
    persistToDisk();
  }
}

/** Fetch a single document by ID from Firestore or local store. */
export async function getDocById<T>(
  collection: CollectionName,
  id: string
): Promise<T | null> {
  const db = await getAdminDb();
  if (db) {
    const doc = await db.collection(collection).doc(id).get();
    return doc.exists ? (doc.data() as T) : null;
  }
  return (
    (getMemoryArray(collection).find((x) => x.id === id) as T | undefined) ?? null
  );
}

/** Clear all local store collections and persisted JSON snapshot. */
export function resetMemoryStore(): void {
  memory.__lostlink = emptyStore();
  memory.__lostlinkHydrated = true;
  persistToDisk();
}
