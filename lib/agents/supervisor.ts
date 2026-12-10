import { nanoid } from "nanoid";
import { geminiReady } from "../gemini";
import {
  addDoc,
  firebaseReady,
  getDocById,
  listDocs,
  resetMemoryStore,
  updateDoc,
} from "../store";
import {
  getBuilding,
  type AdminSnapshot,
  type AgentName,
  type AgentTrace,
  type FoundItem,
  type FoundItemSummary,
  type LostReport,
  type MatchBand,
  type MatchRecord,
  type NotificationRecord,
} from "../types";
import {
  validateFoundInput,
  validateHandoverInput,
  validateLostInput,
  validateVerifyInput,
} from "../validation";
import { normaliseItem } from "./intake";
import { scoreMatch } from "./matching";
import { createPickupCode, createQr, notifyUser } from "./recovery";
import { createQuestions, gradeAnswers } from "./verification";

/** Strip private attributes, raw notes, embeddings, and unverified photos. */
export function foundSummary(item: FoundItem): FoundItemSummary {
  return {
    id: item.id,
    publicCaption: item.publicCaption,
    publicAttributes: item.publicAttributes,
    buildingId: item.buildingId,
    buildingName: item.buildingName,
    foundAt: item.foundAt,
    dropOffDesk: item.dropOffDesk,
    status: item.status,
    hasPhoto: Boolean(item.hasPhoto),
    privateDetailCount: item.privateAttributes.length,
    createdAt: item.createdAt,
  };
}

export async function recordTrace(
  caseId: string,
  agent: AgentName,
  step: string,
  detail: string,
  durationMs = 45
): Promise<AgentTrace> {
  const data: AgentTrace = {
    id: `trace_${nanoid(8)}`,
    caseId,
    agent,
    step,
    detail,
    durationMs,
    createdAt: new Date().toISOString(),
  };
  await addDoc("agentTraces", data.id, data);
  return data;
}

/** Seed realistic demo found items (including two similar black wallets). */
export async function seedDemo() {
  const existing = await listDocs<FoundItem>("foundItems");
  if (existing.length) return { seeded: false, foundCount: existing.length };

  const now = Date.now();
  const iso = (hoursAgo: number) =>
    new Date(now - hoursAgo * 60 * 60 * 1000).toISOString();

  const rows = [
    {
      id: "found_wallet_black_leather",
      caption: "Black leather bifold wallet",
      colour: "black",
      material: "leather",
      text: "Black leather wallet with blue sticker inside, initials R.K. on ID card, torn right corner.",
      category: "wallet" as const,
      building: "lib",
      foundAt: iso(1.8),
      privateAttributes: [
        { key: "sticker colour", value: "blue", confidence: 0.95 },
        { key: "id initial", value: "R", confidence: 0.9 },
        { key: "visible damage", value: "torn corner", confidence: 0.88 },
      ],
    },
    {
      id: "found_wallet_black_fabric",
      caption: "Black fabric wallet",
      colour: "black",
      material: "fabric",
      text: "Black fabric wallet with red stitching and two metro cards, no ID.",
      category: "wallet" as const,
      building: "can",
      foundAt: iso(22),
      privateAttributes: [
        { key: "stitching colour", value: "red", confidence: 0.92 },
        { key: "contents", value: "metro cards", confidence: 0.86 },
      ],
    },
    {
      id: "found_earbuds_white",
      caption: "White wireless earbuds case",
      colour: "white",
      material: "plastic",
      text: "White wireless earbuds case with small scratch and green sticker.",
      category: "earbuds" as const,
      building: "lib",
      foundAt: iso(4),
      privateAttributes: [
        { key: "visible mark", value: "scratch", confidence: 0.91 },
        { key: "sticker colour", value: "green", confidence: 0.87 },
      ],
    },
    {
      id: "found_bottle_blue",
      caption: "Blue steel water bottle",
      colour: "blue",
      material: "steel",
      text: "Blue steel water bottle with dent near cap.",
      category: "bottle" as const,
      building: "sports",
      foundAt: iso(9),
      privateAttributes: [
        { key: "visible damage", value: "dent near cap", confidence: 0.86 },
      ],
    },
    {
      id: "found_id_card",
      caption: "College ID card in transparent holder",
      colour: "yellow",
      material: "plastic",
      text: "College ID card in transparent holder with yellow lanyard.",
      category: "id_card" as const,
      building: "cs",
      foundAt: iso(7),
      privateAttributes: [
        { key: "lanyard colour", value: "yellow", confidence: 0.9 },
      ],
    },
  ];

  const { embedText } = await import("../gemini");

  await Promise.all(
    rows.map(async (row) => {
      const building = getBuilding(row.building);
      const vectorText = [
        `${row.colour} ${row.material} ${row.category.replace("_", " ")}`,
        row.category,
        row.colour,
        row.material,
        row.text,
      ].join(" ");
      const embedding = await embedText(vectorText);

      const doc: FoundItem = {
        id: row.id,
        publicCaption: row.caption,
        publicAttributes: {
          category: row.category,
          primaryColour: row.colour,
          material: row.material,
          brandGuess: "unknown",
        },
        privateAttributes: row.privateAttributes,
        buildingId: building.id,
        buildingName: building.name,
        lat: building.lat,
        lng: building.lng,
        foundAt: row.foundAt,
        dropOffDesk: "Main Security Desk",
        notes: row.text,
        embedding,
        status: "open",
        createdBy: "seed",
        createdAt: new Date().toISOString(),
      };

      await addDoc("foundItems", doc.id, doc);
    })
  );

  await recordTrace(
    "seed",
    "supervisor",
    "Seed demo dataset",
    "Created near-duplicate found items for reliable judging demo.",
    40
  );

  return { seeded: true, foundCount: rows.length };
}

export async function handleFound(body: Record<string, unknown>) {
  const parsed = validateFoundInput(body);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const startedAt = Date.now();
  const id = `found_${nanoid(10)}`;
  const building = getBuilding(parsed.data.buildingId);

  const intake = await normaliseItem({
    mode: "found",
    notes: parsed.data.notes,
    category: parsed.data.category,
    image: parsed.data.photo
      ? { mimeType: parsed.data.photo.mimeType, data: parsed.data.photo.data }
      : null,
  });

  const item: FoundItem = {
    id,
    publicCaption: intake.publicCaption,
    publicAttributes: intake.publicAttributes,
    privateAttributes: intake.privateAttributes,
    buildingId: building.id,
    buildingName: building.name,
    lat: building.lat,
    lng: building.lng,
    foundAt: parsed.data.foundAt,
    dropOffDesk: parsed.data.dropOffDesk,
    notes: parsed.data.notes,
    hasPhoto: Boolean(parsed.data.photo),
    photoDataUrl: parsed.data.photo ? parsed.data.photo.dataUrl : null,
    embedding: intake.embedding,
    status: "open",
    createdBy: parsed.data.uid,
    createdAt: new Date().toISOString(),
  };

  const [, t1, t2] = await Promise.all([
    addDoc("foundItems", id, item),
    recordTrace(
      id,
      "intake",
      "Extract found item attributes",
      `Generated public caption and locked ${item.privateAttributes.length} private owner-only details.`,
      Math.max(15, Date.now() - startedAt)
    ),
    recordTrace(
      id,
      "supervisor",
      "Found item stored",
      "Item is open and available for matching.",
      10
    ),
  ]);

  return {
    ok: true,
    foundItem: foundSummary(item),
    traces: [t1, t2],
  };
}

export async function handleLost(body: Record<string, unknown>) {
  const parsed = validateLostInput(body);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const startedAt = Date.now();
  const id = `lost_${nanoid(10)}`;
  const building = getBuilding(parsed.data.buildingId);

  const intake = await normaliseItem({
    mode: "lost",
    notes: parsed.data.rawText,
    category: parsed.data.category,
    image: parsed.data.photo
      ? { mimeType: parsed.data.photo.mimeType, data: parsed.data.photo.data }
      : null,
  });

  const lost: LostReport = {
    id,
    rawText: parsed.data.rawText,
    normalisedText: intake.normalisedText,
    attributes: intake.publicAttributes,
    claimedPrivateDetails: intake.privateAttributes.map((x) => x.value),
    buildingId: building.id,
    buildingName: building.name,
    lat: building.lat,
    lng: building.lng,
    lostAt: parsed.data.lostAt,
    hasPhoto: parsed.data.hasPhoto,
    embedding: intake.embedding,
    status: "open",
    contact: parsed.data.contact,
    createdBy: parsed.data.uid,
    createdAt: new Date().toISOString(),
  };

  const [, allFound, t1] = await Promise.all([
    addDoc("lostReports", id, lost),
    listDocs<FoundItem>("foundItems"),
    recordTrace(
      id,
      "intake",
      "Normalise lost report",
      "Extracted item type, colour, location and time hints.",
      Math.max(15, Date.now() - startedAt)
    ),
  ]);

  const foundItems = allFound.filter((x) => x.status === "open");
  const matches: Array<MatchRecord & { foundItemSummary: FoundItemSummary }> = [];
  const pendingWrites: Promise<any>[] = [];

  for (const found of foundItems) {
    const scored = scoreMatch(lost, found);
    if (scored.band === "ignored") continue;

    const match: MatchRecord = {
      id: `match_${nanoid(10)}`,
      lostReportId: lost.id,
      foundItemId: found.id,
      score: scored.score,
      breakdown: scored.breakdown,
      band: scored.band as MatchBand,
      questions: [],
      attempts: 0,
      verified: false,
      fraudFlag: false,
      pickupCode: null,
      qrDataUrl: null,
      status: "proposed",
      createdAt: new Date().toISOString(),
    };

    pendingWrites.push(addDoc("matches", match.id, match));
    matches.push({ ...match, foundItemSummary: foundSummary(found) });
  }

  matches.sort((a, b) => b.score - a.score);

  const autoTop = matches.find((m) => m.band === "auto");
  if (autoTop) {
    pendingWrites.push(
      notifyUser({
        toUid: lost.createdBy,
        title: "Potential match found",
        body: `${Math.round(autoTop.score * 100)}% match: ${
          autoTop.foundItemSummary.publicCaption
        } at ${autoTop.foundItemSummary.buildingName}. Complete verification to claim.`,
        matchId: autoTop.id,
      })
    );
  }

  const [, t2, t3] = await Promise.all([
    Promise.all(pendingWrites),
    recordTrace(
      id,
      "matching",
      "Score candidates",
      `Compared against ${foundItems.length} open found items using image, text, location and time.`,
      Math.max(12, Date.now() - startedAt)
    ),
    recordTrace(
      id,
      "supervisor",
      "Apply thresholds",
      `${matches.filter((m) => m.band === "auto").length} auto, ${
        matches.filter((m) => m.band === "review").length
      } review.`,
      8
    ),
  ]);

  return {
    ok: true,
    lostReportId: id,
    durationMs: Math.max(15, Date.now() - startedAt),
    matches,
    traces: [t1, t2, t3],
  };
}

export async function handleQuestions(matchIdRaw: unknown) {
  const matchId = typeof matchIdRaw === "string" ? matchIdRaw.trim() : "";
  if (!matchId) return { ok: false, error: "matchId is required." };

  const match = await getDocById<MatchRecord>("matches", matchId);
  if (!match) return { ok: false, error: "Match not found." };

  if (match.questions.length) {
    return {
      ok: true,
      matchId,
      questions: match.questions.map((q, index) => ({ index, q: q.q })),
    };
  }

  const found = await getDocById<FoundItem>("foundItems", match.foundItemId);
  if (!found) return { ok: false, error: "Found item not found." };

  const questions = await createQuestions(found);

  await Promise.all([
    updateDoc("matches", matchId, { questions }),
    recordTrace(
      matchId,
      "verification",
      "Generate ownership quiz",
      "Created three questions from hidden private attributes."
    ),
  ]);

  return {
    ok: true,
    matchId,
    questions: questions.map((q, index) => ({ index, q: q.q })),
  };
}

export async function handleVerify(body: Record<string, unknown>) {
  const parsed = validateVerifyInput(body);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const { matchId, answers } = parsed.data;
  const match = await getDocById<MatchRecord>("matches", matchId);
  if (!match) return { ok: false, error: "Match not found." };

  if (match.fraudFlag || match.attempts >= 2) {
    return {
      ok: false,
      locked: true,
      error: "This claim is locked for manual review.",
    };
  }

  let actualQuestions = match.questions;
  if (!actualQuestions.length) {
    const foundForQ = await getDocById<FoundItem>("foundItems", match.foundItemId);
    if (!foundForQ) return { ok: false, error: "Found item not found." };
    actualQuestions = await createQuestions(foundForQ);
    await updateDoc("matches", matchId, { questions: actualQuestions });
  }

  const grading = await gradeAnswers(actualQuestions, answers);
  const attempts = match.attempts + 1;

  if (grading.verdict === "pass") {
    const pickupCode = createPickupCode();
    const [qrDataUrl, found] = await Promise.all([
      createQr(pickupCode),
      getDocById<FoundItem>("foundItems", match.foundItemId),
    ]);

    await Promise.all([
      recordTrace(
        matchId,
        "verification",
        "Grade ownership answers",
        `${grading.correctCount}/3 answers matched hidden details.`
      ),
      updateDoc("matches", matchId, {
        attempts,
        verified: true,
        pickupCode,
        qrDataUrl,
        status: "handover_pending",
      }),
      updateDoc("foundItems", match.foundItemId, {
        status: "handover_pending",
      }),
      notifyUser({
        toUid: "demo_owner",
        title: "Ownership verified",
        body: `Your pickup code is ${pickupCode}. Visit the ${
          found?.dropOffDesk || "Main Security Desk"
        }.`,
        matchId,
      }),
      recordTrace(
        matchId,
        "recovery",
        "Create pickup code",
        "Generated single-use pickup code and QR handover ticket."
      ),
    ]);

    return {
      ok: true,
      verdict: "pass",
      correctCount: grading.correctCount,
      pickupCode,
      qrDataUrl,
      unlockedPhotoDataUrl: found?.photoDataUrl || null,
      foundItemSummary: found ? foundSummary(found) : null,
      grading,
    };
  }

  const fraudFlag = attempts >= 2;

  await Promise.all([
    recordTrace(
      matchId,
      "verification",
      "Grade ownership answers",
      `${grading.correctCount}/3 answers matched hidden details.`
    ),
    updateDoc("matches", matchId, {
      attempts,
      fraudFlag,
      status: fraudFlag ? "rejected" : "proposed",
    }),
    fraudFlag
      ? Promise.all([
          recordTrace(
            matchId,
            "supervisor",
            "Flag suspicious claim",
            `Locked after ${attempts} failed verification attempts and escalated to security desk.`
          ),
          notifyUser({
            toUid: "security_desk",
            title: "Suspicious claim flagged",
            body: `Match ${matchId} locked after ${attempts} failed verification attempts.`,
            matchId,
          }),
        ])
      : Promise.resolve(),
  ]);

  return {
    ok: true,
    verdict: "fail",
    attempts,
    fraudFlag,
    grading,
  };
}

export async function handleHandover(body: Record<string, unknown>) {
  const parsed = validateHandoverInput(body);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const code = parsed.data.pickupCode;
  const matches = await listDocs<MatchRecord>("matches");
  const match = matches.find(
    (m) => m.pickupCode === code && m.status === "handover_pending"
  );

  if (!match) {
    return { ok: false, error: "Code not recognised or already used." };
  }

  await Promise.all([
    updateDoc("matches", match.id, { status: "recovered", pickupCode: null }),
    updateDoc("foundItems", match.foundItemId, { status: "recovered" }),
    updateDoc("lostReports", match.lostReportId, { status: "recovered" }),
    notifyUser({
      toUid: "demo_owner",
      title: "Case closed — item recovered",
      body: `Pickup verified and case ${match.id} closed by security desk.`,
      matchId: match.id,
    }),
    recordTrace(
      match.id,
      "recovery",
      "Close case",
      "Security desk verified the pickup code and closed the case."
    ),
  ]);

  return { ok: true, matchId: match.id, status: "recovered" };
}

export async function handleAdmin(): Promise<AdminSnapshot> {
  const [foundItems, lostReports, matches, traces, notifications] =
    await Promise.all([
      listDocs<FoundItem>("foundItems"),
      listDocs<LostReport>("lostReports"),
      listDocs<MatchRecord>("matches"),
      listDocs<AgentTrace>("agentTraces"),
      listDocs<NotificationRecord>("notifications"),
    ]);

  const foundMap = new Map(foundItems.map((item) => [item.id, item]));
  const lostMap = new Map(lostReports.map((report) => [report.id, report]));

  const safeMatches = matches.map((m) => {
    const found = foundMap.get(m.foundItemId);
    const lost = lostMap.get(m.lostReportId);
    return {
      ...m,
      questions: undefined,
      foundItemSummary: found ? foundSummary(found) : null,
      lostReportSummary: lost
        ? {
            id: lost.id,
            rawText: lost.rawText,
            buildingName: lost.buildingName,
            lostAt: lost.lostAt,
            contact: lost.contact,
          }
        : null,
    };
  });

  return {
    ok: true,
    mode: firebaseReady() ? "firebase" : "file-persisted",
    services: {
      firebase: firebaseReady(),
      gemini: geminiReady(),
      maps: true,
    },
    metrics: {
      found: foundItems.length,
      lost: lostReports.length,
      matches: matches.length,
      openFound: foundItems.filter((x) => x.status === "open").length,
      needsReview: matches.filter(
        (x) => x.band === "review" && x.status === "proposed"
      ).length,
      pending: matches.filter((x) => x.status === "handover_pending").length,
      recovered: matches.filter((x) => x.status === "recovered").length,
      fraud: matches.filter((x) => x.fraudFlag).length,
    },
    foundItems: foundItems.map(foundSummary),
    matches: safeMatches,
    traces: [...traces]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 30),
    notifications: [...notifications]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 20),
  };
}

/** Dispatch any LostLink API action with optional single-round-trip admin snapshot. */
export async function dispatchAction(body: Record<string, unknown>) {
  const type = body?.action;
  const includeAdmin = Boolean(body?.includeAdmin);

  const attachAdmin = async (res: any) => {
    if (includeAdmin && res && res.ok !== false) {
      return { ...res, admin: await handleAdmin() };
    }
    return res;
  };

  if (type === "bootstrap") {
    const [existingFound, existingLost] = await Promise.all([
      listDocs<FoundItem>("foundItems"),
      listDocs<LostReport>("lostReports"),
    ]);
    if (!existingFound.length && !existingLost.length) {
      await seedDemo();
    }
    return handleAdmin();
  }

  if (type === "seed") return attachAdmin(await seedDemo());
  if (type === "found") return attachAdmin(await handleFound(body));
  if (type === "lost") return attachAdmin(await handleLost(body));
  if (type === "questions") return handleQuestions(body.matchId);
  if (type === "verify") return attachAdmin(await handleVerify(body));
  if (type === "handover") return attachAdmin(await handleHandover(body));
  if (type === "admin") return handleAdmin();
  if (type === "reset") {
    resetMemoryStore();
    return attachAdmin({ ok: true, reset: true });
  }

  return { ok: false, error: "Unknown action." };
}
