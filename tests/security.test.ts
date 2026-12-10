import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  checkRateLimit,
  getClientIp,
  resetRateLimits,
  SECURITY_HEADERS,
  verifyAdminAccess,
} from "../lib/security";

describe("Security Middleware & Rate Limiting", () => {
  const originalAdminKey = process.env.ADMIN_API_KEY;

  afterEach(() => {
    resetRateLimits();
    if (originalAdminKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = originalAdminKey;
  });

  it("enforces sliding-window rate limits and resets after window expires", () => {
    const t0 = 1_000_000;
    assert.equal(checkRateLimit("k1", 2, 1000, t0).allowed, true);
    assert.equal(checkRateLimit("k1", 2, 1000, t0 + 100).allowed, true);

    const blocked = checkRateLimit("k1", 2, 1000, t0 + 200);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);

    const afterReset = checkRateLimit("k1", 2, 1000, t0 + 1001);
    assert.equal(afterReset.allowed, true);
  });

  it("verifies optional ADMIN_API_KEY using constant-time comparison", () => {
    delete process.env.ADMIN_API_KEY;
    assert.equal(verifyAdminAccess(new Headers()), true);

    process.env.ADMIN_API_KEY = "super-secret-token";
    assert.equal(verifyAdminAccess(new Headers()), false);
    assert.equal(
      verifyAdminAccess(new Headers({ "x-admin-key": "wrong-secret-token" })),
      false
    );
    assert.equal(
      verifyAdminAccess(new Headers({ "x-admin-key": "super-secret-token" })),
      true
    );
  });

  it("extracts client IP safely and exposes hardened headers", () => {
    assert.equal(
      getClientIp(new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" })),
      "203.0.113.5"
    );
    assert.equal(SECURITY_HEADERS["X-Content-Type-Options"], "nosniff");
    assert.equal(SECURITY_HEADERS["X-Frame-Options"], "DENY");
  });
});
