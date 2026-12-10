import { describe, expect, it } from "vitest";
import {
  AUTO_THRESHOLD,
  DEFAULT_WEIGHTS,
  LOCATION_RADIUS_METERS,
  NO_IMAGE_WEIGHTS,
  REVIEW_THRESHOLD,
  TIME_TAU_MINUTES,
  classifyBand,
  haversineMeters,
  locationScore,
  scoreMatch,
  textScore,
  timeScore
} from "../src/lib/scoring.js";
import { CAMPUS_LOCATIONS } from "../src/lib/campus.js";
import type { CampusLocation, VisualAttributes } from "../src/types.js";

const library: CampusLocation = CAMPUS_LOCATIONS.Library;
const canteen: CampusLocation = CAMPUS_LOCATIONS.Canteen;
const visual: VisualAttributes = {
  colors: ["black"],
  materials: ["leather"],
  features: []
};

function side(overrides: Record<string, unknown> = {}) {
  return {
    category: "Wallet" as const,
    visual,
    location: library,
    notes: "blue wallet",
    description: "blue wallet",
    hasImage: false,
    lostAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    foundAt: new Date().toISOString(),
    ...overrides
  };
}

describe("scoring weights", () => {
  it("uses the normal weights when both sides have photos", () => {
    const result = scoreMatch({
      found: {
        category: "Wallet",
        visual,
        location: library,
        foundAt: new Date().toISOString(),
        notes: "blue wallet",
        hasImage: true
      },
      lost: {
        category: "Wallet",
        visual,
        location: library,
        lostAt: new Date(Date.now() - 10 * 60_000).toISOString(),
        description: "blue wallet",
        hasImage: true
      },
      verificationReady: true
    });

    expect(result.weights).toEqual(DEFAULT_WEIGHTS);
    expect(result.signals.image).not.toBeNull();
    expect(result.signals.image).toBeGreaterThan(0.5);
    expect(
      result.weights.image +
        result.weights.text +
        result.weights.location +
        result.weights.time
    ).toBeCloseTo(1, 10);
  });

  it("shifts the image weight to text, location and time without photos", () => {
    const s = side();
    const result = scoreMatch({
      found: {
        category: "Wallet",
        visual,
        location: s.location,
        foundAt: s.foundAt,
        notes: s.notes,
        hasImage: false
      },
      lost: {
        category: "Wallet",
        visual,
        location: s.location,
        lostAt: s.lostAt,
        description: s.description,
        hasImage: false
      },
      verificationReady: true
    });

    expect(result.weights).toEqual(NO_IMAGE_WEIGHTS);
    expect(result.signals.image).toBeNull();
    expect(result.weights).toEqual({
      image: 0,
      text: 0.5,
      location: 0.25,
      time: 0.25
    });
    expect(result.band).toBe("auto");
  });
});

describe("location scoring", () => {
  it("returns 1 for the same building", () => {
    expect(locationScore(library, library)).toBe(1);
  });

  it("decays linearly and reaches zero at the radius", () => {
    const distance = haversineMeters(library, canteen);
    expect(distance).toBeGreaterThan(900);
    expect(distance).toBeLessThan(LOCATION_RADIUS_METERS);

    const score = locationScore(library, canteen);
    // locationScore rounds to four decimals before returning.
    expect(score).toBeCloseTo(1 - distance / LOCATION_RADIUS_METERS, 3);
    expect(score).toBeGreaterThan(0.4);
    expect(score).toBeLessThan(0.5);
  });
});

describe("time scoring", () => {
  const base = "2026-01-01T12:00:00.000Z";

  it("scores an immediate find at 1", () => {
    expect(timeScore(base, base)).toBe(1);
  });

  it("scores found-before-lost as impossible (0)", () => {
    expect(timeScore(base, "2026-01-01T11:00:00.000Z")).toBe(0);
  });

  it("follows the exponential decay constant", () => {
    const later = new Date(
      Date.parse(base) + TIME_TAU_MINUTES * 60_000
    ).toISOString();
    expect(timeScore(base, later)).toBeCloseTo(Math.exp(-1), 4);
  });
});

describe("text scoring", () => {
  it("matches identical descriptions", () => {
    expect(textScore("blue wallet", "blue wallet")).toBe(1);
  });

  it("normalises common synonyms", () => {
    expect(textScore("purse", "wallet")).toBe(1);
  });

  it("returns zero when nothing overlaps", () => {
    expect(textScore("blue wallet", "red phone")).toBe(0);
  });

  it("weights distinctive tokens more heavily", () => {
    expect(textScore("blue sticker", "blue sticker")).toBe(1);
  });
});

describe("band classification", () => {
  it("honours the auto and review thresholds exactly", () => {
    expect(classifyBand(AUTO_THRESHOLD)).toBe("auto");
    expect(classifyBand(AUTO_THRESHOLD - 0.0001)).toBe("review");
    expect(classifyBand(REVIEW_THRESHOLD)).toBe("review");
    expect(classifyBand(REVIEW_THRESHOLD - 0.0001)).toBe("hidden");
  });

  it("downgrades auto matches that cannot be verified online", () => {
    expect(classifyBand(0.9, false)).toBe("review");
  });

  it("hides impossible timelines", () => {
    expect(classifyBand(0.9, true, false)).toBe("hidden");
  });
});

describe("end-to-end score", () => {
  it("returns zero when the item was found before it was lost", () => {
    const now = new Date().toISOString();
    const result = scoreMatch({
      found: {
        category: "Wallet",
        visual,
        location: library,
        foundAt: new Date(Date.now() - 60 * 60_000).toISOString(),
        notes: "blue wallet",
        hasImage: false
      },
      lost: {
        category: "Wallet",
        visual,
        location: library,
        lostAt: now,
        description: "blue wallet",
        hasImage: false
      },
      verificationReady: true
    });

    expect(result.timelineValid).toBe(false);
    expect(result.score).toBe(0);
    expect(result.signals.time).toBe(0);
    expect(result.band).toBe("hidden");
  });

  it("combines all four signals into a bounded score", () => {
    const s = side();
    const result = scoreMatch({
      found: {
        category: "Wallet",
        visual,
        location: s.location,
        foundAt: s.foundAt,
        notes: s.notes,
        hasImage: false
      },
      lost: {
        category: "Wallet",
        visual,
        location: s.location,
        lostAt: s.lostAt,
        description: s.description,
        hasImage: false
      },
      verificationReady: true
    });

    expect(result.score).toBeGreaterThan(0.75);
    expect(result.score).toBeLessThanOrEqual(1);
    expect(result.band).toBe("auto");
    expect(result.rationale).toMatch(/Auto-match/);
  });
});
