import crypto from "node:crypto";

interface RateBucket {
  count: number;
  resetAt: number;
}

const globalForRateLimit = globalThis as typeof globalThis & {
  __lostlinkRateMap?: Map<string, RateBucket>;
};

const buckets =
  globalForRateLimit.__lostlinkRateMap ?? new Map<string, RateBucket>();
globalForRateLimit.__lostlinkRateMap = buckets;

export const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

/** Sliding-window in-memory rate limiter for API routes. */
export function checkRateLimit(
  key: string,
  limit = 60,
  windowMs = 60_000,
  now = Date.now()
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const existing = buckets.get(key);
  if (!existing || now >= existing.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSec: 0,
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSec: 0,
  };
}

/** Clear rate-limit buckets (used by unit tests). */
export function resetRateLimits(): void {
  buckets.clear();
}

/** Extract client IP key safely from request headers. */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim() || "unknown";
  return headers.get("x-real-ip")?.trim() || "local";
}

/**
 * Verify optional ADMIN_API_KEY using constant-time comparison when configured.
 * In demo mode (no ADMIN_API_KEY set), administrative actions remain accessible.
 */
export function verifyAdminAccess(headers: Headers): boolean {
  const expected = process.env.ADMIN_API_KEY?.trim();
  if (!expected) return true;

  const provided = headers.get("x-admin-key")?.trim() || "";
  if (provided.length !== expected.length) return false;

  return crypto.timingSafeEqual(
    Buffer.from(provided, "utf8"),
    Buffer.from(expected, "utf8")
  );
}
