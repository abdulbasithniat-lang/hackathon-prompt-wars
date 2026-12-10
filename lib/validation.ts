import {
  ALLOWED_CATEGORIES,
  type Category,
  type ImagePayload,
} from "./types";

const MAX_TEXT_LEN = 2000;
const MAX_SHORT_LEN = 120;
const MAX_IMAGE_DATA_URL_LEN = 7_000_000;

/** Clamp and sanitize a plain text field to a bounded length. */
export function cleanText(value: unknown, maxLen = MAX_TEXT_LEN): string {
  if (typeof value !== "string") return "";
  return value.replace(/\0/g, "").trim().slice(0, maxLen);
}

/** Validate an ISO timestamp string, returning a fallback ISO timestamp if invalid. */
export function cleanIsoDate(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    return new Date().toISOString();
  }
  const ts = Date.parse(value);
  if (Number.isNaN(ts)) return new Date().toISOString();
  return new Date(ts).toISOString();
}

/** Validate an optional category hint against the allowed enum list. */
export function cleanCategory(value: unknown): Category | undefined {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim().toLowerCase().replace(/\s+/g, "_");
  if (normalized === "not_sure") return undefined;
  return (ALLOWED_CATEGORIES as readonly string[]).includes(normalized)
    ? (normalized as Category)
    : undefined;
}

/** Validate a client-supplied base64 image data URL (JPEG, PNG, or WebP, <= 5 MB). */
export function parseImageDataUrl(dataUrl: unknown): ImagePayload | null {
  if (typeof dataUrl !== "string" || !dataUrl) return null;
  if (dataUrl.length > MAX_IMAGE_DATA_URL_LEN) return null;
  const match = dataUrl.match(
    /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) return null;
  return { mimeType: match[1], data: match[2], dataUrl };
}

/** Validate Found item submission payload. */
export function validateFoundInput(body: Record<string, unknown>) {
  const notes = cleanText(body.notes);
  const photo = parseImageDataUrl(body.photoDataUrl);
  if (!notes && !photo) {
    return {
      ok: false as const,
      error: "Provide finder notes or an item photo.",
    };
  }
  if (body.photoDataUrl && !photo) {
    return {
      ok: false as const,
      error: "Photo must be a valid JPG, PNG, or WebP under 5 MB.",
    };
  }
  return {
    ok: true as const,
    data: {
      notes,
      category: cleanCategory(body.category),
      buildingId: cleanText(body.buildingId, MAX_SHORT_LEN) || "lib",
      foundAt: cleanIsoDate(body.foundAt),
      dropOffDesk: cleanText(body.dropOffDesk, MAX_SHORT_LEN) || "Main Security Desk",
      uid: cleanText(body.uid, MAX_SHORT_LEN) || "demo_finder",
      photo,
    },
  };
}

/** Validate Lost report submission payload. */
export function validateLostInput(body: Record<string, unknown>) {
  const rawText = cleanText(body.rawText);
  if (rawText.length < 3) {
    return {
      ok: false as const,
      error: "Please describe the lost item (at least 3 characters).",
    };
  }
  if (body.photoDataUrl && !parseImageDataUrl(body.photoDataUrl)) {
    return {
      ok: false as const,
      error: "Photo must be a valid JPG, PNG, or WebP under 5 MB.",
    };
  }
  const photo = parseImageDataUrl(body.photoDataUrl);
  return {
    ok: true as const,
    data: {
      rawText,
      category: cleanCategory(body.category),
      buildingId: cleanText(body.buildingId, MAX_SHORT_LEN) || "lib",
      lostAt: cleanIsoDate(body.lostAt),
      contact: cleanText(body.contact, MAX_SHORT_LEN) || "student@campus.edu",
      uid: cleanText(body.uid, MAX_SHORT_LEN) || "demo_owner",
      hasPhoto: Boolean(photo || body.hasPhoto),
      photo,
    },
  };
}

/** Validate ownership verification answers payload. */
export function validateVerifyInput(body: Record<string, unknown>) {
  const matchId = cleanText(body.matchId, MAX_SHORT_LEN);
  if (!matchId) {
    return { ok: false as const, error: "matchId is required." };
  }
  if (!Array.isArray(body.answers) || body.answers.length === 0) {
    return { ok: false as const, error: "Answers array is required." };
  }
  const answers = body.answers.slice(0, 5).map((a) => cleanText(a, 200));
  return {
    ok: true as const,
    data: { matchId, answers },
  };
}

/** Validate single-use pickup code input. */
export function validateHandoverInput(body: Record<string, unknown>) {
  const pickupCode = cleanText(body.pickupCode, 16)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (pickupCode.length < 4) {
    return { ok: false as const, error: "Valid pickup code is required." };
  }
  return { ok: true as const, data: { pickupCode } };
}
