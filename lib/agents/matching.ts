import type {
  FoundItem,
  LostReport,
  MatchBand,
  MatchBreakdown,
} from "../types";

export function clamp(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function degToRad(deg: number): number {
  return deg * (Math.PI / 180);
}

/** Haversine distance in kilometres between two campus coordinates. */
export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const dLat = degToRad(b.lat - a.lat);
  const dLng = degToRad(b.lng - a.lng);

  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(degToRad(a.lat)) *
      Math.cos(degToRad(b.lat)) *
      Math.sin(dLng / 2) ** 2;

  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

/** Cosine similarity between two embedding vectors clamped to [0, 1]. */
export function cosineSimilarity(a: number[] = [], b: number[] = []): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }

  if (!magA || !magB) return 0;
  return clamp(dot / (Math.sqrt(magA) * Math.sqrt(magB)));
}

/** Location proximity score: 1.0 for same building, decaying linearly to 0 at 2 km. */
export function locationScore(
  lost: Pick<LostReport, "buildingId" | "lat" | "lng">,
  found: Pick<FoundItem, "buildingId" | "lat" | "lng">
): number {
  if (lost.buildingId === found.buildingId) return 1;
  return clamp(1 - haversineKm(lost, found) / 2);
}

/** Temporal score: 0 if found >30m before lost, 1.0 within 2h, decaying to 0 at 7 days. */
export function timeScore(lostAtIso: string, foundAtIso: string): number {
  const lostAt = new Date(lostAtIso).getTime();
  const foundAt = new Date(foundAtIso).getTime();

  if (Number.isNaN(lostAt) || Number.isNaN(foundAt)) return 0;

  const diffHours = (foundAt - lostAt) / (1000 * 60 * 60);

  if (diffHours < -0.5) return 0;
  if (diffHours <= 2) return 1;
  if (diffHours >= 24 * 7) return 0;

  return clamp(1 - (diffHours - 2) / (24 * 7 - 2));
}

/** Compute visual similarity when the lost report includes an image. */
export function visualAttributeScore(
  lost: LostReport,
  found: FoundItem,
  textSim: number
): number {
  if (!lost.hasPhoto) return 0;

  let score = 0.35 * textSim;
  if (lost.attributes.category === found.publicAttributes.category) score += 0.3;
  if (
    lost.attributes.primaryColour !== "unknown" &&
    lost.attributes.primaryColour.toLowerCase() ===
      found.publicAttributes.primaryColour.toLowerCase()
  ) {
    score += 0.2;
  }
  if (
    lost.attributes.material !== "unknown" &&
    lost.attributes.material.toLowerCase() ===
      found.publicAttributes.material.toLowerCase()
  ) {
    score += 0.15;
  }

  return clamp(score);
}

export interface MatchScoreResult {
  score: number;
  breakdown: MatchBreakdown;
  band: MatchBand;
}

/**
 * Matching Agent: Pure weighted multi-signal scoring across image, text,
 * location, and time, routing scores into auto (>=0.75), review (>=0.55), or ignored.
 */
export function scoreMatch(
  lost: LostReport,
  found: FoundItem
): MatchScoreResult {
  const baseSim = cosineSimilarity(lost.embedding, found.embedding);
  let text = baseSim;

  if (lost.attributes.category === found.publicAttributes.category) text += 0.1;
  else text -= 0.15;

  const lostColour = lost.attributes.primaryColour.toLowerCase();
  const foundColour = found.publicAttributes.primaryColour.toLowerCase();
  if (
    lostColour &&
    foundColour &&
    lostColour !== "unknown" &&
    foundColour !== "unknown"
  ) {
    if (lostColour === foundColour) text += 0.08;
    else text -= 0.08;
  }

  text = clamp(text);

  const image = visualAttributeScore(lost, found, baseSim);
  const location = locationScore(lost, found);
  const time = timeScore(lost.lostAt, found.foundAt);

  const score = lost.hasPhoto
    ? 0.4 * image + 0.3 * text + 0.15 * location + 0.15 * time
    : 0.6 * text + 0.2 * location + 0.2 * time;

  const finalScore = round(score);
  const band: MatchBand =
    finalScore >= 0.75 ? "auto" : finalScore >= 0.55 ? "review" : "ignored";

  return {
    score: finalScore,
    breakdown: {
      image: round(image),
      text: round(text),
      location: round(location),
      time: round(time),
    },
    band,
  };
}
