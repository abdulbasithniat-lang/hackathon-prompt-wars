import { NextRequest, NextResponse } from "next/server";
import { dispatchAction } from "@/lib/agents/supervisor";
import { renderLostLinkHtml } from "@/lib/ui";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

let cachedHtmlTemplate: string | null = null;

/** Serve the LostLink AI web app with pre-hydrated bootstrap state and security headers. */
export async function GET() {
  if (!cachedHtmlTemplate) cachedHtmlTemplate = renderLostLinkHtml();
  const boot = await dispatchAction({ action: "bootstrap" });
  const safeJson = JSON.stringify(boot).replace(/</g, "\\u003c");
  const html = cachedHtmlTemplate.replace("__BOOTSTRAP_JSON__", () => safeJson);

  return new NextResponse(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      ...SECURITY_HEADERS,
    },
  });
}

/** Handle LostLink AI actions (bootstrap, seed, found, lost, questions, verify, handover, admin, reset). */
export async function POST(req: NextRequest) {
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

  try {
    const result = await dispatchAction(body as Record<string, unknown>);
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
