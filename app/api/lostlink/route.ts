import { NextRequest, NextResponse } from "next/server";
import { dispatchAction } from "../../../lib/agents/supervisor";
import {
  checkRateLimit,
  getClientIp,
  SECURITY_HEADERS,
  verifyAdminAccess,
} from "../../../lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Redirect browser visits to the React App Router UI at `/`,
 * or return the bootstrap JSON snapshot for API/JSON clients.
 */
export async function GET(req: NextRequest) {
  const accept = req.headers.get("accept") || "";
  if (accept.includes("application/json")) {
    const boot = await dispatchAction({ action: "bootstrap" });
    return NextResponse.json(boot, { headers: SECURITY_HEADERS });
  }
  return NextResponse.redirect(new URL("/", req.url), {
    status: 307,
    headers: SECURITY_HEADERS,
  });
}

/**
 * Handle LostLink AI multi-agent workflow actions with rate limiting,
 * input validation, and optional admin API key verification.
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const globalRate = checkRateLimit(`api:${ip}`, 120, 60_000);
  if (!globalRate.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many requests. Please slow down." },
      {
        status: 429,
        headers: {
          ...SECURITY_HEADERS,
          "Retry-After": String(globalRate.retryAfterSec),
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { ok: false, error: "Request body must be a JSON object." },
      { status: 400, headers: SECURITY_HEADERS }
    );
  }

  const payload = body as Record<string, unknown>;
  const actionType = typeof payload.action === "string" ? payload.action : "";

  if (actionType === "verify") {
    const verifyRate = checkRateLimit(`verify:${ip}`, 20, 60_000);
    if (!verifyRate.allowed) {
      return NextResponse.json(
        { ok: false, error: "Too many verification attempts. Try again shortly." },
        {
          status: 429,
          headers: {
            ...SECURITY_HEADERS,
            "Retry-After": String(verifyRate.retryAfterSec),
          },
        }
      );
    }
  }

  if (
    (actionType === "handover" || actionType === "reset") &&
    !verifyAdminAccess(req.headers)
  ) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized administrative action." },
      { status: 403, headers: SECURITY_HEADERS }
    );
  }

  try {
    const result = await dispatchAction(payload);
    const status = result && result.ok === false && !result.locked ? 400 : 200;
    return NextResponse.json(result, { status, headers: SECURITY_HEADERS });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Server error.",
      },
      { status: 500, headers: SECURITY_HEADERS }
    );
  }
}
