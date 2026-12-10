import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FileStore } from "../src/store/file.js";
import { CAMPUS_LOCATIONS } from "../src/lib/campus.js";
import type { FoundItem, PickupCodeRecord } from "../src/types.js";

const directories: string[] = [];

function tempFile(): string {
  const directory = mkdtempSync(join(tmpdir(), "lostlink-store-"));
  directories.push(directory);
  return join(directory, "store.json");
}

function makeFound(id: string, caseId: string): FoundItem {
  const now = new Date().toISOString();
  return {
    id,
    caseId,
    category: "Wallet",
    title: "Persistent wallet",
    publicTraits: ["wallet", "black"],
    privateDetails: [],
    location: CAMPUS_LOCATIONS.Library,
    foundAt: now,
    dropOffDesk: "Main Security Desk",
    notes: "server-only note",
    hasImage: false,
    visual: { colors: ["black"], materials: [], features: [] },
    status: "open",
    warnings: [],
    createdAt: now
  };
}

function makePickup(hash: string): PickupCodeRecord {
  const now = new Date();
  return {
    hash,
    sessionId: "V-persist",
    matchId: "M1",
    foundItemId: "F1",
    lostReportId: "L1",
    expiresAt: new Date(now.getTime() + 60_000).toISOString(),
    createdAt: now.toISOString()
  };
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("durable file store", () => {
  it("survives a restart and keeps deterministic ids", async () => {
    const file = tempFile();
    const first = new FileStore(file);
    const id = first.nextId("F");
    await first.createFound(makeFound(id, first.nextId("LL-", 91, 4)));
    expect(first.nextId("F")).toBe("F2");

    const second = new FileStore(file);
    const loaded = await second.getFound("F1");
    expect(loaded?.title).toBe("Persistent wallet");
    expect(loaded?.notes).toBe("server-only note");
    expect(second.nextId("F")).toBe("F3");
    expect(await second.listFound()).toHaveLength(1);
  });

  it("persists single-use pickup redemption atomically", async () => {
    const file = tempFile();
    const first = new FileStore(file);
    await first.savePickup(makePickup("hash-1"));

    const second = new FileStore(file);
    const consumed = await second.consumePickup(
      "hash-1",
      new Date().toISOString()
    );
    expect(consumed.status).toBe("ok");

    const third = new FileStore(file);
    const reused = await third.consumePickup(
      "hash-1",
      new Date().toISOString()
    );
    expect(reused.status).toBe("used");
  });

  it("recovers from a corrupt snapshot instead of failing to boot", async () => {
    const file = tempFile();
    const store = new FileStore(file);
    await store.createFound(makeFound("F1", "LL-0091"));

    const fs = await import("node:fs");
    fs.writeFileSync(file, "not-json", "utf8");

    const recovered = new FileStore(file);
    expect(await recovered.listFound()).toHaveLength(0);
    expect(fs.existsSync(`${file}.corrupt`)).toBe(true);
  });
});
