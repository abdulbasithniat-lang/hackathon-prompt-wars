import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} from "node:crypto";

const PICKUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type SupportedImageMime = "image/jpeg" | "image/png" | "image/webp";

export const SUPPORTED_IMAGE_MIMES: readonly SupportedImageMime[] = [
  "image/jpeg",
  "image/png",
  "image/webp"
];

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** LNK + 6 characters = ~1.07 billion combinations, no ambiguous 0/O/1/I. */
export function generatePickupCode(): string {
  const bytes = randomBytes(6);
  let code = "LNK";
  for (let index = 0; index < 6; index += 1) {
    code += PICKUP_ALPHABET[bytes[index] % PICKUP_ALPHABET.length];
  }
  return code;
}

export function normalizePickupCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function hashPickupCode(code: string, pepper: string): string {
  return createHash("sha256")
    .update(`${pepper}:${normalizePickupCode(code)}`)
    .digest("hex");
}

export function safeSecretEqual(a: string, b: string): boolean {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
}

export function newSessionId(): string {
  return `V${randomBytes(8).toString("hex")}`;
}

export interface ImageTokenPayload {
  itemId: string;
  sessionId: string;
  exp: number;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signImageToken(
  payload: ImageTokenPayload,
  secret: string
): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  return `${encoded}.${sign(encoded, secret)}`;
}

export function verifyImageToken(
  token: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): ImageTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encoded, signature] = parts;
  if (!encoded || !signature) return null;

  const expected = sign(encoded, secret);
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const candidate = parsed as Record<string, unknown>;
    const itemId = candidate.itemId;
    const sessionId = candidate.sessionId;
    const exp = candidate.exp;
    if (
      typeof itemId !== "string" ||
      typeof sessionId !== "string" ||
      typeof exp !== "number" ||
      !Number.isInteger(exp) ||
      exp <= nowSeconds
    ) {
      return null;
    }
    return { itemId, sessionId, exp };
  } catch {
    return null;
  }
}

/** Checks file magic bytes instead of trusting a client-supplied MIME type. */
export function detectImageMime(buffer: Buffer): SupportedImageMime | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function addHours(iso: string, hours: number): string {
  return new Date(Date.parse(iso) + hours * 3_600_000).toISOString();
}
