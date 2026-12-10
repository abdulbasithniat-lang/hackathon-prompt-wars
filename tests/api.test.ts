import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET as getHealth } from "../app/api/health/route";
import { GET as getLostLink, POST as postLostLink } from "../app/api/lostlink/route";
import { resetRateLimits } from "../lib/security";

function jsonReq(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost:3000/api/lostlink", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("HTTP Route Handlers", () => {
  const originalAdminKey = process.env.ADMIN_API_KEY;

  beforeEach(async () => {
    process.env.LOSTLINK_NO_DISK = "1";
    delete process.env.ADMIN_API_KEY;
    resetRateLimits();
    await postLostLink(jsonReq({ action: "reset" }));
  });

  afterEach(() => {
    resetRateLimits();
    if (originalAdminKey === undefined) delete process.env.ADMIN_API_KEY;
    else process.env.ADMIN_API_KEY = originalAdminKey;
  });

  it("returns 200 and service readiness from GET /api/health", async () => {
    const res = await getHealth();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.services.maps, true);
    assert.equal(data.campusBuildings, 8);
  });

  it("handles GET /api/lostlink for JSON clients and browser redirects", async () => {
    const jsonRes = await getLostLink(
      new NextRequest("http://localhost:3000/api/lostlink", {
        headers: { accept: "application/json" },
      })
    );
    assert.equal(jsonRes.status, 200);
    const data = await jsonRes.json();
    assert.equal(data.ok, true);
    assert.equal(data.metrics.found, 5);

    const htmlRes = await getLostLink(
      new NextRequest("http://localhost:3000/api/lostlink", {
        headers: { accept: "text/html" },
      })
    );
    assert.equal(htmlRes.status, 307);
    assert.ok(htmlRes.headers.get("location")?.endsWith("/"));
  });

  it("rejects malformed JSON and non-object bodies with 400", async () => {
    const badJson = await postLostLink(jsonReq("{not-json"));
    assert.equal(badJson.status, 400);

    const arrayBody = await postLostLink(jsonReq([1, 2, 3]));
    assert.equal(arrayBody.status, 400);

    const unknownAction = await postLostLink(jsonReq({ action: "nope" }));
    assert.equal(unknownAction.status, 400);
  });

  it("protects admin actions when ADMIN_API_KEY is configured", async () => {
    process.env.ADMIN_API_KEY = "desk-key-99";
    const denied = await postLostLink(jsonReq({ action: "reset" }));
    assert.equal(denied.status, 403);

    const allowed = await postLostLink(
      jsonReq({ action: "reset" }, { "x-admin-key": "desk-key-99" })
    );
    assert.equal(allowed.status, 200);
  });
});
