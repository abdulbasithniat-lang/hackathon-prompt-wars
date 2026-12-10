import { NextResponse } from "next/server";
import { geminiReady } from "../../../lib/gemini";
import { SECURITY_HEADERS } from "../../../lib/security";
import { firebaseReady } from "../../../lib/store";
import { CAMPUS_BUILDINGS } from "../../../lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Health & Google Services readiness endpoint. */
export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: "lostlink-ai",
      storageMode: firebaseReady() ? "firestore" : "file-persisted",
      services: {
        firestore: firebaseReady(),
        gemini: geminiReady(),
        maps: true,
      },
      campusBuildings: CAMPUS_BUILDINGS.length,
      timestamp: new Date().toISOString(),
    },
    { headers: SECURITY_HEADERS }
  );
}
