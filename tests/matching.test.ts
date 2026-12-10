import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cosineSimilarity,
  haversineKm,
  locationScore,
  scoreMatch,
  timeScore,
} from "../lib/agents/matching";
import { textToVector } from "../lib/gemini";
import type { FoundItem, LostReport } from "../lib/types";

function makeFound(overrides: Partial<FoundItem> = {}): FoundItem {
  const text = "black leather wallet library";
  return {
    id: "found_1",
    publicCaption: "black leather wallet",
    publicAttributes: {
      category: "wallet",
      primaryColour: "black",
      material: "leather",
      brandGuess: "unknown",
    },
    privateAttributes: [{ key: "sticker colour", value: "blue", confidence: 0.9 }],
    buildingId: "lib",
    buildingName: "Library",
    lat: 12.9721,
    lng: 77.5951,
    foundAt: "2026-12-10T10:00:00.000Z",
    dropOffDesk: "Main Security Desk",
    notes: text,
    embedding: textToVector(text),
    status: "open",
    createdBy: "finder",
    createdAt: "2026-12-10T10:00:00.000Z",
    ...overrides,
  };
}

function makeLost(overrides: Partial<LostReport> = {}): LostReport {
  const text = "black leather wallet library";
  return {
    id: "lost_1",
    rawText: text,
    normalisedText: text,
    attributes: {
      category: "wallet",
      primaryColour: "black",
      material: "leather",
      brandGuess: "unknown",
    },
    claimedPrivateDetails: [],
    buildingId: "lib",
    buildingName: "Library",
    lat: 12.9721,
    lng: 77.5951,
    lostAt: "2026-12-10T09:30:00.000Z",
    hasPhoto: false,
    embedding: textToVector(text),
    status: "open",
    contact: "student@campus.edu",
    createdBy: "owner",
    createdAt: "2026-12-10T10:05:00.000Z",
    ...overrides,
  };
}

describe("Matching Agent", () => {
  it("computes cosine similarity accurately", () => {
    const v = textToVector("black leather wallet");
    assert.equal(Math.round(cosineSimilarity(v, v) * 100), 100);
    assert.equal(cosineSimilarity([], v), 0);
  });

  it("scores same-building location as 1.0 and decays past 2 km", () => {
    const lost = makeLost();
    const same = makeFound();
    assert.equal(locationScore(lost, same), 1);

    const far = makeFound({
      buildingId: "other",
      lat: 12.999,
      lng: 77.62,
    });
    assert.ok(haversineKm(lost, far) > 2);
    assert.equal(locationScore(lost, far), 0);
  });

  it("scores time as 0 when found >30m before lost and 1.0 within 2 hours", () => {
    const lostIso = "2026-12-10T10:00:00.000Z";
    assert.equal(timeScore(lostIso, "2026-12-10T08:00:00.000Z"), 0);
    assert.equal(timeScore(lostIso, "2026-12-10T10:30:00.000Z"), 1);
    assert.equal(timeScore(lostIso, "2026-12-20T10:30:00.000Z"), 0);
  });

  it("shifts weight when hasPhoto is true vs false and routes into auto/review/ignored", () => {
    const found = makeFound();
    const lostNoPhoto = makeLost({ hasPhoto: false });
    const resNoPhoto = scoreMatch(lostNoPhoto, found);
    assert.equal(resNoPhoto.breakdown.image, 0);
    assert.equal(resNoPhoto.band, "auto");
    assert.ok(resNoPhoto.score >= 0.75);

    const lostWithPhoto = makeLost({ hasPhoto: true });
    const resWithPhoto = scoreMatch(lostWithPhoto, found);
    assert.ok(resWithPhoto.breakdown.image > 0.7);
    assert.equal(resWithPhoto.band, "auto");

    const mismatch = makeFound({
      publicAttributes: {
        category: "bottle",
        primaryColour: "yellow",
        material: "steel",
        brandGuess: "unknown",
      },
      buildingId: "sports",
      lat: 12.999,
      lng: 77.62,
      foundAt: "2026-12-10T01:00:00.000Z",
      embedding: textToVector("yellow steel bottle sports complex"),
    });
    const resIgnored = scoreMatch(lostNoPhoto, mismatch);
    assert.equal(resIgnored.band, "ignored");
    assert.ok(resIgnored.score < 0.55);
  });
});
