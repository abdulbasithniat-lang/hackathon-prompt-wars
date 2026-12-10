import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { makeApp } from "./helpers.js";

function asset(name: string): string {
  return readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");
}

const html = asset("index.html");
const script = asset("app.js");

describe("API-backed demo frontend", () => {
  it("contains no hard-coded demo scores, codes or answers", () => {
    for (const value of ["LNK7R2", "Demo answers", "91%", "62%"]) {
      expect(html).not.toContain(value);
      expect(script).not.toContain(value);
    }
  });

  it("talks to the live API instead of simulating results", () => {
    for (const endpoint of [
      "/found",
      "/lost",
      "/matches",
      "/verify/start",
      "/answers",
      "/handover",
      "/admin/dashboard"
    ]) {
      expect(script).toContain(endpoint);
    }
    expect(script).toContain("fetch(");
    expect(script).toContain("x-claimant-id");
    expect(script).toContain("x-admin-key");
  });

  it("uses external assets so the strict CSP needs no inline allowances", () => {
    expect(html).toContain('<script src="/app.js" defer></script>');
    expect(html).toContain('<link rel="stylesheet" href="/styles.css">');
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/);
    expect(html).not.toMatch(/<style[\s>]/);
  });

  it("ships accessibility basics", () => {
    expect(html).toContain('class="skip-link"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('lang="en"');
  });

  it("serves a CSP without script or style unsafe-inline", async () => {
    const ctx = await makeApp();
    const response = await request(ctx.app).get("/").expect(200);
    const csp = String(response.headers["content-security-policy"] ?? "");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("script-src-attr 'none'");
    expect(csp).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toContain("style-src 'self' 'unsafe-inline'");
  });
});
