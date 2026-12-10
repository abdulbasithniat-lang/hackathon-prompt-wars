import type {
  CampusLocation,
  Category,
  MatchBand,
  MatchSignals,
  MatchWeights,
  VisualAttributes
} from "../types.js";

export const DEFAULT_WEIGHTS: MatchWeights = {
  image: 0.4,
  text: 0.3,
  location: 0.15,
  time: 0.15
};

/**
 * When either side has no photo the image signal collapses to zero and its
 * weight is redistributed: text 0.50, location 0.25, time 0.25.
 */
export const NO_IMAGE_WEIGHTS: MatchWeights = {
  image: 0,
  text: 0.5,
  location: 0.25,
  time: 0.25
};

export const AUTO_THRESHOLD = 0.75;
export const REVIEW_THRESHOLD = 0.55;
export const LOCATION_RADIUS_METERS = 2000;
/** Exponential time decay: 15 minutes ≈ 0.92, 90 minutes ≈ 0.61. */
export const TIME_TAU_MINUTES = 180;

const EARTH_RADIUS_METERS = 6_371_000;

const STOPWORDS = new Set([
  "a",
  "an",
  "the",
  "my",
  "our",
  "your",
  "i",
  "im",
  "it",
  "its",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "and",
  "or",
  "but",
  "with",
  "has",
  "have",
  "had",
  "near",
  "around",
  "at",
  "on",
  "in",
  "to",
  "from",
  "for",
  "of",
  "by",
  "after",
  "before",
  "found",
  "lost",
  "about",
  "this",
  "that",
  "these",
  "those",
  "just",
  "some",
  "very",
  "inside",
  "pm",
  "am",
  "today",
  "yesterday",
  "contains",
  "containing",
  "right"
]);

const SYNONYMS: Record<string, string> = {
  purses: "wallet",
  purse: "wallet",
  cellphone: "phone",
  mobile: "phone",
  iphone: "phone",
  android: "phone",
  airpods: "earbuds",
  airpod: "earbuds",
  buds: "earbuds",
  earphones: "earbuds",
  headphones: "earbuds",
  backpack: "bag",
  rucksack: "bag",
  handbag: "bag",
  satchel: "bag",
  gray: "grey",
  colour: "color",
  colours: "colors",
  torn: "torn",
  ripped: "torn",
  tear: "torn"
};

const COLOR_TOKENS = new Set([
  "black",
  "white",
  "blue",
  "navy",
  "red",
  "green",
  "grey",
  "brown",
  "silver",
  "gold",
  "pink",
  "purple",
  "orange",
  "yellow",
  "beige",
  "clear",
  "transparent"
]);

const MATERIAL_TOKENS = new Set([
  "leather",
  "fabric",
  "metal",
  "plastic",
  "steel",
  "denim",
  "canvas",
  "glass",
  "silicone",
  "wood",
  "rubber",
  "aluminium"
]);

const DISTINCTIVE_TOKENS = new Set([
  ...COLOR_TOKENS,
  ...MATERIAL_TOKENS,
  "sticker",
  "initial",
  "initials",
  "engraving",
  "engraved",
  "zip",
  "zipper",
  "pocket",
  "torn",
  "scratch",
  "scratched",
  "dent",
  "dented",
  "stain",
  "logo",
  "badge",
  "strap",
  "handle",
  "lid",
  "cap",
  "keychain",
  "lanyard",
  "card",
  "id",
  "mark"
]);

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

export function haversineMeters(
  a: Pick<CampusLocation, "lat" | "lng">,
  b: Pick<CampusLocation, "lat" | "lng">
): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

/** Same building = 1.0; linear decay to 0 at 2 km. */
export function locationScore(a: CampusLocation, b: CampusLocation): number {
  if (a.name.trim().toLowerCase() === b.name.trim().toLowerCase()) return 1;
  const distance = haversineMeters(a, b);
  return round4(clamp01(1 - distance / LOCATION_RADIUS_METERS));
}

/** Found-before-lost is impossible and scores 0. */
export function timeScore(lostAt: string, foundAt: string): number {
  const lost = Date.parse(lostAt);
  const found = Date.parse(foundAt);
  if (!Number.isFinite(lost) || !Number.isFinite(found)) return 0;
  const deltaMinutes = (found - lost) / 60_000;
  if (deltaMinutes < 0) return 0;
  return round4(Math.exp(-deltaMinutes / TIME_TAU_MINUTES));
}

function normalizeToken(token: string): string {
  const lower = token.toLowerCase();
  return SYNONYMS[lower] ?? lower;
}

export function tokenize(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map(normalizeToken)
    .filter(
      (token) =>
        token.length > 1 && !STOPWORDS.has(token) && /[a-z]/.test(token)
    );
  return [...new Set(tokens)];
}

function tokenWeight(token: string): number {
  return DISTINCTIVE_TOKENS.has(token) ? 2 : 1;
}

/**
 * Weighted Dice overlap. Distinctive tokens such as colours, materials and
 * "sticker" count double so a shared blue sticker is evidence, not noise.
 */
export function textScore(description: string, notes: string): number {
  const a = tokenize(description);
  const b = tokenize(notes);
  if (a.length === 0 || b.length === 0) return 0;

  const bSet = new Set(b);
  const aWeight = a.reduce((sum, token) => sum + tokenWeight(token), 0);
  const bWeight = b.reduce((sum, token) => sum + tokenWeight(token), 0);
  const commonWeight = a
    .filter((token) => bSet.has(token))
    .reduce((sum, token) => sum + tokenWeight(token), 0);

  if (commonWeight === 0) return 0;
  return round4((2 * commonWeight) / (aWeight + bWeight));
}

function overlapRatio(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const aSet = new Set(a.map((value) => normalizeToken(value)));
  const bSet = new Set(b.map((value) => normalizeToken(value)));
  const common = [...aSet].filter((value) => bSet.has(value)).length;
  return round4((2 * common) / (aSet.size + bSet.size));
}

export function imageScore(
  foundCategory: Category,
  foundVisual: VisualAttributes,
  lostCategory: Category,
  lostVisual: VisualAttributes
): number {
  const category = foundCategory === lostCategory ? 1 : 0;
  const colors = overlapRatio(foundVisual.colors, lostVisual.colors);
  const materials = overlapRatio(foundVisual.materials, lostVisual.materials);
  const features = overlapRatio(foundVisual.features, lostVisual.features);
  return round4(
    0.35 * category + 0.25 * colors + 0.2 * materials + 0.2 * features
  );
}

export function classifyBand(
  score: number,
  verificationReady = true,
  timelineValid = true
): MatchBand {
  if (!timelineValid) return "hidden";
  if (score >= AUTO_THRESHOLD && verificationReady) return "auto";
  if (score >= REVIEW_THRESHOLD) return "review";
  return "hidden";
}

export interface ScoreSide {
  category: Category;
  visual: VisualAttributes;
  location: CampusLocation;
  foundAt: string;
  notes: string;
  hasImage: boolean;
}

export interface LostScoreSide {
  category: Category;
  visual: VisualAttributes;
  location: CampusLocation;
  lostAt: string;
  description: string;
  hasImage: boolean;
}

export interface MatchScoreInput {
  found: ScoreSide;
  lost: LostScoreSide;
  verificationReady: boolean;
}

export interface MatchScoreResult {
  score: number;
  signals: MatchSignals;
  weights: MatchWeights;
  band: MatchBand;
  rationale: string;
  timelineValid: boolean;
}

function evidenceFor(
  signals: MatchSignals,
  verificationReady: boolean
): string[] {
  const evidence: string[] = [];
  if (signals.location >= 0.9) evidence.push("same building");
  else if (signals.location >= 0.5) evidence.push("nearby location");
  if (signals.time >= 0.8) evidence.push("found shortly after the loss");
  if (signals.text >= 0.7) evidence.push("strong description overlap");
  else if (signals.text < 0.35) evidence.push("weak description overlap");
  if (signals.image !== null && signals.image >= 0.7) {
    evidence.push("similar photos");
  }
  if (!verificationReady) {
    evidence.push("fewer than three private details");
  }
  return evidence;
}

function buildRationale(
  score: number,
  signals: MatchSignals,
  band: MatchBand,
  timelineValid: boolean,
  verificationReady: boolean
): string {
  if (!timelineValid) {
    return "Found before the reported loss; excluded as an impossible timeline.";
  }

  const evidence = evidenceFor(signals, verificationReady);
  const suffix = evidence.length > 0 ? `${evidence.join(", ")}.` : "";

  if (band === "auto") {
    return `Auto-match: ${suffix || "combined signals cleared the threshold."}`.slice(
      0,
      280
    );
  }
  if (band === "review") {
    if (!verificationReady && score >= REVIEW_THRESHOLD) {
      return `Strong signals, ${suffix} Manual verification required.`.slice(
        0,
        280
      );
    }
    return `Routed to the security desk: ${suffix || "confidence is below the auto-match threshold."}`.slice(
      0,
      280
    );
  }
  return `Below the review threshold. ${suffix}`.trim().slice(0, 280);
}

export function scoreMatch(input: MatchScoreInput): MatchScoreResult {
  const { found, lost } = input;

  const foundMs = Date.parse(found.foundAt);
  const lostMs = Date.parse(lost.lostAt);
  const timelineValid =
    Number.isFinite(foundMs) && Number.isFinite(lostMs) && foundMs >= lostMs;

  const bothHaveImages = found.hasImage && lost.hasImage;
  const weights = bothHaveImages ? DEFAULT_WEIGHTS : NO_IMAGE_WEIGHTS;

  const signals: MatchSignals = {
    image: bothHaveImages
      ? imageScore(
          found.category,
          found.visual,
          lost.category,
          lost.visual
        )
      : null,
    text: textScore(lost.description, found.notes),
    location: locationScore(lost.location, found.location),
    time: timelineValid ? timeScore(lost.lostAt, found.foundAt) : 0
  };

  const combined =
    weights.image * (signals.image ?? 0) +
    weights.text * signals.text +
    weights.location * signals.location +
    weights.time * signals.time;

  const score = timelineValid ? round4(clamp01(combined)) : 0;
  const band = classifyBand(score, input.verificationReady, timelineValid);

  return {
    score,
    signals,
    weights,
    band,
    rationale: buildRationale(
      score,
      signals,
      band,
      timelineValid,
      input.verificationReady
    ),
    timelineValid
  };
}

export function confidencePercent(score: number): number {
  return Math.round(score * 100);
}
