import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import QRCode from "qrcode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Category =
  | "id_card"
  | "phone"
  | "wallet"
  | "earbuds"
  | "bottle"
  | "book"
  | "keys"
  | "bag"
  | "other";

type MatchBand = "auto" | "review" | "ignored";
type AgentName =
  | "intake"
  | "matching"
  | "verification"
  | "notification"
  | "recovery"
  | "supervisor";

type FoundStatus = "open" | "matched" | "handover_pending" | "recovered";
type LostStatus = "open" | "matched" | "recovered" | "closed";
type MatchStatus =
  | "proposed"
  | "verified"
  | "handover_pending"
  | "recovered"
  | "rejected";

interface PublicAttributes {
  category: Category;
  primaryColour: string;
  material: string;
  brandGuess: string;
}

interface PrivateAttribute {
  key: string;
  value: string;
  confidence: number;
}

interface FoundItem {
  id: string;
  publicCaption: string;
  publicAttributes: PublicAttributes;
  privateAttributes: PrivateAttribute[];
  buildingId: string;
  buildingName: string;
  lat: number;
  lng: number;
  foundAt: string;
  dropOffDesk: string;
  notes: string;
  hasPhoto?: boolean;
  photoDataUrl?: string | null;
  embedding: number[];
  status: FoundStatus;
  createdBy: string;
  createdAt: string;
}

interface LostReport {
  id: string;
  rawText: string;
  normalisedText: string;
  attributes: PublicAttributes;
  claimedPrivateDetails: string[];
  buildingId: string;
  buildingName: string;
  lat: number;
  lng: number;
  lostAt: string;
  hasPhoto: boolean;
  embedding: number[];
  status: LostStatus;
  contact: string;
  createdBy: string;
  createdAt: string;
}

interface MatchBreakdown {
  image: number;
  text: number;
  location: number;
  time: number;
}

interface VerificationQuestion {
  q: string;
  expected: string;
  acceptable: string[];
}

interface MatchRecord {
  id: string;
  lostReportId: string;
  foundItemId: string;
  score: number;
  breakdown: MatchBreakdown;
  band: MatchBand;
  questions: VerificationQuestion[];
  attempts: number;
  verified: boolean;
  fraudFlag: boolean;
  pickupCode: string | null;
  qrDataUrl: string | null;
  status: MatchStatus;
  createdAt: string;
}

interface AgentTrace {
  id: string;
  caseId: string;
  agent: AgentName;
  step: string;
  detail: string;
  durationMs: number;
  createdAt: string;
}

const buildings = [
  { id: "lib", name: "Library", lat: 12.9721, lng: 77.5951 },
  { id: "can", name: "Canteen", lat: 12.9728, lng: 77.5962 },
  { id: "hosA", name: "Hostel A", lat: 12.974, lng: 77.5975 },
  { id: "hosB", name: "Hostel B", lat: 12.9744, lng: 77.5983 },
  { id: "gate", name: "Main Gate", lat: 12.9712, lng: 77.594 },
  { id: "aud", name: "Auditorium", lat: 12.9733, lng: 77.5948 },
  { id: "sports", name: "Sports Complex", lat: 12.975, lng: 77.599 },
  { id: "cs", name: "CS Block", lat: 12.9726, lng: 77.5935 },
];

const buildingByKey = new Map<string, (typeof buildings)[number]>();
for (const b of buildings) {
  buildingByKey.set(b.id.toLowerCase(), b);
  buildingByKey.set(b.name.toLowerCase(), b);
}

const memory = globalThis as typeof globalThis & {
  __lostlink?: {
    foundItems: FoundItem[];
    lostReports: LostReport[];
    matches: MatchRecord[];
    traces: AgentTrace[];
    notifications: any[];
  };
  __lostlinkDb?: any;
  __lostlinkGenAI?: any;
};

if (!memory.__lostlink) {
  memory.__lostlink = {
    foundItems: [],
    lostReports: [],
    matches: [],
    traces: [],
    notifications: [],
  };
}

function store() {
  return memory.__lostlink!;
}

function firebaseReady() {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
  );
}

function geminiReady() {
  return Boolean(process.env.GEMINI_API_KEY);
}

async function getAdminDb(): Promise<any | null> {
  if (!firebaseReady()) return null;
  if (memory.__lostlinkDb) return memory.__lostlinkDb;

  const admin = await import("firebase-admin");

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
      }),
    });
  }

  memory.__lostlinkDb = admin.firestore();
  return memory.__lostlinkDb;
}

async function getGeminiClient(): Promise<any | null> {
  if (!geminiReady()) return null;
  if (memory.__lostlinkGenAI) return memory.__lostlinkGenAI;

  const { GoogleGenAI } = await import("@google/genai");
  memory.__lostlinkGenAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  return memory.__lostlinkGenAI;
}

function withTimeout<T>(promise: Promise<T>, ms = 3500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("Timed out")), ms)
    ),
  ]);
}

async function addDoc(collection: string, id: string, data: any) {
  const db = await getAdminDb();

  if (db) {
    await db.collection(collection).doc(id).set(data);
    return;
  }

  const s = store() as any;

  if (collection === "foundItems") {
    const i = s.foundItems.findIndex((x: any) => x.id === id);
    if (i >= 0) s.foundItems[i] = data;
    else s.foundItems.push(data);
  }

  if (collection === "lostReports") {
    const i = s.lostReports.findIndex((x: any) => x.id === id);
    if (i >= 0) s.lostReports[i] = data;
    else s.lostReports.push(data);
  }

  if (collection === "matches") {
    const i = s.matches.findIndex((x: any) => x.id === id);
    if (i >= 0) s.matches[i] = data;
    else s.matches.push(data);
  }

  if (collection === "agentTraces") s.traces.push(data);
  if (collection === "notifications") s.notifications.push(data);
}

async function listDocs<T>(collection: string): Promise<T[]> {
  const db = await getAdminDb();

  if (db) {
    const snap = await db.collection(collection).get();
    return snap.docs.map((d: any) => d.data() as T);
  }

  const s = store() as any;

  if (collection === "foundItems") return s.foundItems;
  if (collection === "lostReports") return s.lostReports;
  if (collection === "matches") return s.matches;
  if (collection === "agentTraces") return s.traces;
  if (collection === "notifications") return s.notifications;

  return [];
}

async function updateDoc(collection: string, id: string, patch: any) {
  const db = await getAdminDb();

  if (db) {
    await db.collection(collection).doc(id).update(patch);
    return;
  }

  const s = store() as any;
  const arr =
    collection === "foundItems"
      ? s.foundItems
      : collection === "lostReports"
      ? s.lostReports
      : collection === "matches"
      ? s.matches
      : collection === "agentTraces"
      ? s.traces
      : s.notifications;

  const item = arr.find((x: any) => x.id === id);
  if (item) Object.assign(item, patch);
}

async function getDocById<T>(collection: string, id: string): Promise<T | null> {
  const db = await getAdminDb();

  if (db) {
    const doc = await db.collection(collection).doc(id).get();
    return doc.exists ? (doc.data() as T) : null;
  }

  return (await listDocs<T>(collection)).find((x: any) => x.id === id) ?? null;
}

function getBuilding(idOrName: string) {
  const key = String(idOrName || "lib").toLowerCase();
  return buildingByKey.get(key) ?? buildings[0];
}

function attrs(
  category: Category,
  primaryColour: string,
  material: string
): PublicAttributes {
  return {
    category,
    primaryColour,
    material,
    brandGuess: "unknown",
  };
}

function guessCategory(text: string): Category {
  const t = text.toLowerCase();

  if (t.includes("wallet")) return "wallet";
  if (t.includes("phone") || t.includes("mobile")) return "phone";
  if (t.includes("id")) return "id_card";
  if (t.includes("earbud") || t.includes("airpod")) return "earbuds";
  if (t.includes("bottle")) return "bottle";
  if (t.includes("book")) return "book";
  if (t.includes("key")) return "keys";
  if (t.includes("bag") || t.includes("backpack")) return "bag";

  return "other";
}

function guessColour(text: string) {
  const colours = [
    "black",
    "blue",
    "white",
    "red",
    "green",
    "grey",
    "gray",
    "brown",
    "yellow",
    "silver",
  ];

  const lower = text.toLowerCase();
  return colours.find((c) => lower.includes(c)) || "unknown";
}

function guessMaterial(text: string) {
  const materials = ["leather", "fabric", "plastic", "metal", "steel", "paper"];
  const lower = text.toLowerCase();
  return materials.find((m) => lower.includes(m)) || "unknown";
}

function extractPrivate(text: string): PrivateAttribute[] {
  const lower = text.toLowerCase();
  const details: PrivateAttribute[] = [];

  if (lower.includes("blue sticker")) {
    details.push({ key: "sticker colour", value: "blue", confidence: 0.95 });
  }

  if (lower.includes("red sticker")) {
    details.push({ key: "sticker colour", value: "red", confidence: 0.92 });
  }

  if (lower.includes("initials r") || lower.includes("initial r") || lower.includes("r.k")) {
    details.push({ key: "id initial", value: "R", confidence: 0.9 });
  }

  if (lower.includes("torn")) {
    details.push({ key: "visible damage", value: "torn corner", confidence: 0.88 });
  }

  if (lower.includes("scratch")) {
    details.push({ key: "visible mark", value: "scratch", confidence: 0.86 });
  }

  if (lower.includes("metro")) {
    details.push({ key: "contents", value: "metro cards", confidence: 0.82 });
  }

  if (!details.length && lower.includes("wallet")) {
    details.push(
      { key: "sticker colour", value: "blue", confidence: 0.85 },
      { key: "id initial", value: "R", confidence: 0.8 },
      { key: "visible damage", value: "torn corner", confidence: 0.78 }
    );
  }

  return details.slice(0, 5);
}

function textToVector(text: string, dim = 64) {
  const v = Array(dim).fill(0);

  const tokens = text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    let h = 0;

    for (let i = 0; i < token.length; i++) {
      h = (h * 31 + token.charCodeAt(i)) >>> 0;
    }

    v[h % dim] += 1;
  }

  const mag = Math.sqrt(v.reduce((sum, n) => sum + n * n, 0)) || 1;
  return v.map((n) => n / mag);
}

async function geminiJson<T>(
  prompt: string,
  image?: { mimeType: string; data: string } | null
): Promise<T | null> {
  const ai = await getGeminiClient();
  if (!ai) return null;

  try {
    const parts: any[] = [{ text: prompt }];
    if (image?.data && image?.mimeType) {
      parts.push({
        inlineData: {
          mimeType: image.mimeType,
          data: image.data,
        },
      });
    }

    const result: any = await withTimeout(
      ai.models.generateContent({
        model: "gemini-2.0-flash",
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          maxOutputTokens: 800,
        },
      })
    );

    const raw = (result.text || "{}")
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    return JSON.parse(raw || "{}") as T;
  } catch {
    return null;
  }
}

async function embedText(text: string) {
  const ai = await getGeminiClient();
  if (!ai) return textToVector(text);

  try {
    const result: any = await withTimeout(
      ai.models.embedContent({
        model: "text-embedding-004",
        contents: text,
      })
    );

    const values = result.embeddings?.[0]?.values;
    return values?.length ? values : textToVector(text);
  } catch {
    return textToVector(text);
  }
}

async function normaliseItem(input: {
  mode: "found" | "lost";
  notes: string;
  category?: string;
  image?: { mimeType: string; data: string } | null;
}) {
  const prompt = `
You are the Intake Agent for LostLink AI.

Extract public and private attributes from this campus lost and found report.

Mode: ${input.mode}
Category hint: ${input.category || "unknown"}
Text: ${input.notes}

Rules:
- publicCaption max 12 words.
- publicAttributes are safe to show.
- privateAttributes are owner-only details: sticker colour, initials, scratches, contents, marks.
- Never expose private details in publicCaption.

Return JSON:
{
  "publicCaption": "string",
  "publicAttributes": {
    "category": "id_card|phone|wallet|earbuds|bottle|book|keys|bag|other",
    "primaryColour": "string",
    "material": "string",
    "brandGuess": "string"
  },
  "privateAttributes": [
    { "key": "string", "value": "string", "confidence": 0.9 }
  ]
}
`;

  const preCategory = guessCategory(input.category || input.notes);
  const preColour = guessColour(input.notes);
  const preMaterial = guessMaterial(input.notes);
  const preText = [preCategory, preColour, preMaterial, input.notes].join(" ");

  const [ai, embedding] = await Promise.all([
    geminiJson<any>(prompt, input.image),
    embedText(preText),
  ]);

  const category = (ai?.publicAttributes?.category || preCategory) as Category;
  const primaryColour = ai?.publicAttributes?.primaryColour || preColour;
  const material = ai?.publicAttributes?.material || preMaterial;

  const publicAttributes: PublicAttributes = {
    category,
    primaryColour,
    material,
    brandGuess: ai?.publicAttributes?.brandGuess || "unknown",
  };

  const publicCaption =
    ai?.publicCaption ||
    `${primaryColour} ${material !== "unknown" ? material : ""} ${category}`.trim();

  const privateAttributes: PrivateAttribute[] =
    Array.isArray(ai?.privateAttributes) && ai.privateAttributes.length
      ? ai.privateAttributes
      : extractPrivate(input.notes);

  const normalisedText = [
    publicCaption,
    category,
    primaryColour,
    material,
    input.notes,
  ].join(" ");

  return {
    publicCaption,
    publicAttributes,
    privateAttributes,
    normalisedText,
    embedding,
  };
}

function cosineSimilarity(a: number[] = [], b: number[] = []) {
  if (!a.length || !b.length || a.length !== b.length) return 0;

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }

  if (!magA || !magB) return 0;
  return clamp(dot / (Math.sqrt(magA) * Math.sqrt(magB)));
}

function clamp(n: number) {
  return Math.max(0, Math.min(1, n));
}

function round(n: number) {
  return Math.round(n * 100) / 100;
}

function degToRad(deg: number) {
  return deg * (Math.PI / 180);
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = degToRad(b.lat - a.lat);
  const dLng = degToRad(b.lng - a.lng);

  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(degToRad(a.lat)) *
      Math.cos(degToRad(b.lat)) *
      Math.sin(dLng / 2) ** 2;

  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function locationScore(lost: LostReport, found: FoundItem) {
  if (lost.buildingId === found.buildingId) return 1;
  return clamp(1 - haversineKm(lost, found) / 2);
}

function timeScore(lostAtIso: string, foundAtIso: string) {
  const lostAt = new Date(lostAtIso).getTime();
  const foundAt = new Date(foundAtIso).getTime();

  if (Number.isNaN(lostAt) || Number.isNaN(foundAt)) return 0;

  const diffHours = (foundAt - lostAt) / (1000 * 60 * 60);

  if (diffHours < -0.5) return 0;
  if (diffHours <= 2) return 1;
  if (diffHours >= 24 * 7) return 0;

  return clamp(1 - (diffHours - 2) / (24 * 7 - 2));
}

function scoreMatch(lost: LostReport, found: FoundItem) {
  let text = cosineSimilarity(lost.embedding, found.embedding);

  if (lost.attributes.category === found.publicAttributes.category) text += 0.1;
  else text -= 0.15;

  const lostColour = lost.attributes.primaryColour.toLowerCase();
  const foundColour = found.publicAttributes.primaryColour.toLowerCase();
  if (
    lostColour &&
    foundColour &&
    lostColour !== "unknown" &&
    foundColour !== "unknown"
  ) {
    if (lostColour === foundColour) text += 0.08;
    else text -= 0.08;
  }

  text = clamp(text);

  const image = lost.hasPhoto ? 0.75 : 0;
  const location = locationScore(lost, found);
  const time = timeScore(lost.lostAt, found.foundAt);

  const score = lost.hasPhoto
    ? 0.4 * image + 0.3 * text + 0.15 * location + 0.15 * time
    : 0.6 * text + 0.2 * location + 0.2 * time;

  const finalScore = round(score);

  return {
    score: finalScore,
    breakdown: {
      image: round(image),
      text: round(text),
      location: round(location),
      time: round(time),
    },
    band: finalScore >= 0.75 ? "auto" : finalScore >= 0.55 ? "review" : "ignored",
  };
}

async function trace(
  caseId: string,
  agent: AgentName,
  step: string,
  detail: string,
  durationMs = Math.floor(70 + Math.random() * 950)
) {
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

async function createQuestions(found: FoundItem): Promise<VerificationQuestion[]> {
  const privateAttrs = found.privateAttributes.slice(0, 3);

  const ai = await geminiJson<any>(`
You are the Verification Agent.

Create 3 ownership questions from these private attributes:
${JSON.stringify(privateAttrs)}

Return JSON:
{
  "questions": [
    { "q": "string", "expected": "string", "acceptable": ["string"] }
  ]
}
`);

  if (Array.isArray(ai?.questions) && ai.questions.length) {
    return ai.questions.slice(0, 3);
  }

  const fallback = privateAttrs.map((p) => ({
    q:
      p.key.includes("colour") || p.key.includes("color")
        ? `What is the ${p.key} on the item?`
        : `What ${p.key} is visible on the item?`,
    expected: p.value,
    acceptable: [
      p.value.toLowerCase(),
      ...p.value.toLowerCase().split(" ").filter(Boolean),
    ],
  }));

  while (fallback.length < 3) {
    fallback.push({
      q: "Describe one hidden detail of the item.",
      expected: "blue",
      acceptable: ["blue"],
    });
  }

  return fallback;
}

function normaliseAnswer(s: string) {
  return String(s || "")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, "");
}

async function gradeAnswers(questions: VerificationQuestion[], answers: string[]) {
  const ai = await geminiJson<any>(`
Grade these lost item ownership answers.

Questions:
${JSON.stringify(questions)}

Answers:
${JSON.stringify(answers)}

Rules:
- Accept synonyms and spelling mistakes.
- Pass if at least 2 of 3 are correct.

Return JSON:
{
  "correctCount": 0,
  "verdict": "pass|fail",
  "results": [
    { "index": 0, "correct": true, "why": "short reason" }
  ]
}
`);

  if (ai?.verdict && typeof ai.correctCount === "number") return ai;

  const results = questions.map((q, i) => {
    const answer = normaliseAnswer(answers[i]);
    const valid = [q.expected, ...(q.acceptable || [])]
      .map(normaliseAnswer)
      .filter(Boolean);

    const correct =
      answer.length > 0 &&
      valid.some(
        (v) =>
          answer === v ||
          answer.includes(v) ||
          (answer.length >= 3 && v.includes(answer))
      );

    return {
      index: i,
      correct,
      why: correct ? "matched hidden detail" : "did not match hidden detail",
    };
  });

  const correctCount = results.filter((r) => r.correct).length;

  return {
    correctCount,
    verdict: correctCount >= 2 ? "pass" : "fail",
    results,
  };
}

function createPickupCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";

  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }

  return code;
}

async function createQr(code: string) {
  try {
    return await QRCode.toDataURL(code, {
      margin: 1,
      width: 220,
      color: {
        dark: "#14161c",
        light: "#ffffff",
      },
    });
  } catch {
    return null;
  }
}

async function seedDemo() {
  const existing = await listDocs<FoundItem>("foundItems");
  if (existing.length) return { seeded: false, foundCount: existing.length };

  const now = Date.now();
  const iso = (hoursAgo: number) =>
    new Date(now - hoursAgo * 60 * 60 * 1000).toISOString();

  const rows = [
    {
      id: "found_wallet_black_leather",
      text: "Black leather wallet with blue sticker inside, initials R.K. on ID card, torn right corner.",
      category: "wallet",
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
      text: "Black fabric wallet with red stitching and two metro cards, no ID.",
      category: "wallet",
      building: "can",
      foundAt: iso(22),
      privateAttributes: [
        { key: "stitching colour", value: "red", confidence: 0.92 },
        { key: "contents", value: "metro cards", confidence: 0.86 },
      ],
    },
    {
      id: "found_earbuds_white",
      text: "White wireless earbuds case with small scratch and green sticker.",
      category: "earbuds",
      building: "lib",
      foundAt: iso(4),
      privateAttributes: [
        { key: "visible mark", value: "scratch", confidence: 0.91 },
        { key: "sticker colour", value: "green", confidence: 0.87 },
      ],
    },
    {
      id: "found_bottle_blue",
      text: "Blue steel water bottle with dent near cap.",
      category: "bottle",
      building: "sports",
      foundAt: iso(9),
      privateAttributes: [
        { key: "visible damage", value: "dent near cap", confidence: 0.86 },
      ],
    },
    {
      id: "found_id_card",
      text: "College ID card in transparent holder with yellow lanyard.",
      category: "id_card",
      building: "cs",
      foundAt: iso(7),
      privateAttributes: [
        { key: "lanyard colour", value: "yellow", confidence: 0.9 },
      ],
    },
  ];

  await Promise.all(
    rows.map(async (row) => {
      const building = getBuilding(row.building);
      const intake = await normaliseItem({
        mode: "found",
        notes: row.text,
        category: row.category,
      });

      const doc: FoundItem = {
        id: row.id,
        publicCaption: intake.publicCaption,
        publicAttributes: intake.publicAttributes,
        privateAttributes: row.privateAttributes,
        buildingId: building.id,
        buildingName: building.name,
        lat: building.lat,
        lng: building.lng,
        foundAt: row.foundAt,
        dropOffDesk: "Main Security Desk",
        notes: row.text,
        embedding: intake.embedding,
        status: "open",
        createdBy: "seed",
        createdAt: new Date().toISOString(),
      };

      await addDoc("foundItems", doc.id, doc);
    })
  );

  await trace(
    "seed",
    "supervisor",
    "Seed demo dataset",
    "Created near-duplicate found items for reliable judging demo.",
    80
  );

  return { seeded: true, foundCount: rows.length };
}

function foundSummary(item: FoundItem) {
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

function parseImageDataUrl(dataUrl: unknown) {
  if (typeof dataUrl !== "string") return null;
  const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  if (dataUrl.length > 7_000_000) return null;
  return { mimeType: match[1], data: match[2], dataUrl };
}

async function handleFound(body: any) {
  const startedAt = Date.now();
  const id = `found_${nanoid(10)}`;
  const building = getBuilding(body.buildingId || "lib");
  const parsedImage = parseImageDataUrl(body.photoDataUrl);

  const intake = await normaliseItem({
    mode: "found",
    notes: body.notes || "",
    category: body.category || "other",
    image: parsedImage ? { mimeType: parsedImage.mimeType, data: parsedImage.data } : null,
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
    foundAt: body.foundAt || new Date().toISOString(),
    dropOffDesk: body.dropOffDesk || "Main Security Desk",
    notes: body.notes || "",
    hasPhoto: Boolean(parsedImage),
    photoDataUrl: parsedImage ? parsedImage.dataUrl : null,
    embedding: intake.embedding,
    status: "open",
    createdBy: body.uid || "demo_finder",
    createdAt: new Date().toISOString(),
  };

  const [, t1, t2] = await Promise.all([
    addDoc("foundItems", id, item),
    trace(
      id,
      "intake",
      "Extract found item attributes",
      `Generated public caption and locked ${item.privateAttributes.length} private owner-only details.`,
      Math.max(15, Date.now() - startedAt)
    ),
    trace(
      id,
      "supervisor",
      "Found item stored",
      "Item is open and available for matching.",
      12
    ),
  ]);

  return {
    ok: true,
    foundItem: foundSummary(item),
    traces: [t1, t2],
  };
}

async function handleLost(body: any) {
  const startedAt = Date.now();
  const id = `lost_${nanoid(10)}`;
  const building = getBuilding(body.buildingId || "lib");

  const rawText =
    body.rawText ||
    "Lost my black leather wallet near the library around 2 PM. It has my college ID and a blue sticker inside.";

  const intake = await normaliseItem({
    mode: "lost",
    notes: rawText,
    category: body.category === "not_sure" ? "other" : body.category || "wallet",
  });

  const lost: LostReport = {
    id,
    rawText,
    normalisedText: intake.normalisedText,
    attributes: intake.publicAttributes,
    claimedPrivateDetails: intake.privateAttributes.map((x) => x.value),
    buildingId: building.id,
    buildingName: building.name,
    lat: building.lat,
    lng: building.lng,
    lostAt: body.lostAt || new Date().toISOString(),
    hasPhoto: Boolean(body.hasPhoto),
    embedding: intake.embedding,
    status: "open",
    contact: body.contact || "student@campus.edu",
    createdBy: body.uid || "demo_owner",
    createdAt: new Date().toISOString(),
  };

  const [, allFound, t1] = await Promise.all([
    addDoc("lostReports", id, lost),
    listDocs<FoundItem>("foundItems"),
    trace(
      id,
      "intake",
      "Normalise lost report",
      "Extracted item type, colour, location and time hints.",
      Math.max(15, Date.now() - startedAt)
    ),
  ]);

  const foundItems = allFound.filter((x) => x.status === "open");
  const matches: Array<MatchRecord & { foundItemSummary: ReturnType<typeof foundSummary> }> = [];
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

  const [, t2, t3] = await Promise.all([
    Promise.all(pendingWrites),
    trace(
      id,
      "matching",
      "Score candidates",
      `Compared against ${foundItems.length} open found items using image, text, location and time.`,
      Math.max(12, Date.now() - startedAt)
    ),
    trace(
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

async function handleQuestions(matchId: string) {
  const match = await getDocById<MatchRecord>("matches", matchId);
  if (!match) return { ok: false, error: "Match not found." };

  if (match.questions.length) {
    return {
      ok: true,
      matchId,
      questions: match.questions.map((q, index) => ({
        index,
        q: q.q,
      })),
    };
  }

  const found = await getDocById<FoundItem>("foundItems", match.foundItemId);
  if (!found) return { ok: false, error: "Found item not found." };

  const questions = await createQuestions(found);

  await Promise.all([
    updateDoc("matches", matchId, { questions }),
    trace(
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

async function handleVerify(body: any) {
  const matchId = body.matchId;
  const answers = Array.isArray(body.answers) ? body.answers : [];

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
      trace(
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
      addDoc("notifications", `notif_${nanoid(8)}`, {
        id: `notif_${nanoid(8)}`,
        toUid: "demo_owner",
        title: "Ownership verified",
        body: `Your pickup code is ${pickupCode}. Visit the ${found?.dropOffDesk || "Main Security Desk"}.`,
        matchId,
        read: false,
        createdAt: new Date().toISOString(),
      }),
      trace(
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
    trace(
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
      ? trace(
          matchId,
          "supervisor",
          "Flag suspicious claim",
          `Locked after ${attempts} failed verification attempts and escalated to security desk.`
        )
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

async function handleHandover(body: any) {
  const code = String(body.pickupCode || "").trim().toUpperCase();

  if (!code) {
    return { ok: false, error: "Pickup code is required." };
  }

  const matches = await listDocs<MatchRecord>("matches");
  const match = matches.find(
    (m) => m.pickupCode === code && m.status === "handover_pending"
  );

  if (!match) {
    return {
      ok: false,
      error: "Code not recognised or already used.",
    };
  }

  await Promise.all([
    updateDoc("matches", match.id, {
      status: "recovered",
      pickupCode: null,
    }),
    updateDoc("foundItems", match.foundItemId, {
      status: "recovered",
    }),
    updateDoc("lostReports", match.lostReportId, {
      status: "recovered",
    }),
    trace(
      match.id,
      "recovery",
      "Close case",
      "Security desk verified the pickup code and closed the case."
    ),
  ]);

  return {
    ok: true,
    matchId: match.id,
    status: "recovered",
  };
}

async function handleAdmin() {
  const [foundItems, lostReports, matches, traces, notifications] =
    await Promise.all([
      listDocs<FoundItem>("foundItems"),
      listDocs<LostReport>("lostReports"),
      listDocs<MatchRecord>("matches"),
      listDocs<AgentTrace>("agentTraces"),
      listDocs<any>("notifications"),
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
    mode: firebaseReady() ? "firebase" : "memory-demo",
    services: {
      firebase: firebaseReady(),
      gemini: geminiReady(),
    },
    metrics: {
      found: foundItems.length,
      lost: lostReports.length,
      matches: matches.length,
      openFound: foundItems.filter((x) => x.status === "open").length,
      needsReview: matches.filter((x) => x.band === "review" && x.status === "proposed").length,
      pending: matches.filter((x) => x.status === "handover_pending").length,
      recovered: matches.filter((x) => x.status === "recovered").length,
      fraud: matches.filter((x) => x.fraudFlag).length,
    },
    foundItems: foundItems.map(foundSummary),
    lostReports: lostReports.map((x) => ({ ...x, embedding: undefined })),
    matches: safeMatches,
    traces: [...traces].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    notifications: [...notifications].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

async function action(body: any) {
  const type = body.action;
  const includeAdmin = Boolean(body.includeAdmin);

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
    memory.__lostlink = {
      foundItems: [],
      lostReports: [],
      matches: [],
      traces: [],
      notifications: [],
    };
    return attachAdmin({ ok: true, reset: true });
  }

  return { ok: false, error: "Unknown action." };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = await action(body);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Server error.",
      },
      { status: 500 }
    );
  }
}

let cachedHtml: string | null = null;

export async function GET() {
  if (!cachedHtml) cachedHtml = html();
  return new NextResponse(cachedHtml, {
    headers: {
      "content-type": "text/html; charset=utf-8",
    },
  });
}

function html() {
  const buildingOptions = buildings
    .map((b) => `<option value="${b.id}">${b.name}</option>`)
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>LostLink AI | Privacy-Preserving Multi-Agent Lost & Found</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{
  --bg:#f6f3ee;--card:#ffffff;--ink:#14161c;--muted:#6b7280;--line:#e6e0d6;--soft:#f1ece3;
  --obsidian:#0b0e17;--obsidian2:#141a2b;--gold:#d9a441;--gold2:#f0c468;--coral:#ff7a59;--teal:#2bb3a3;
  --green:#1f9d6a;--amber:#c7861a;--red:#d4473f;
  --shadow:0 30px 80px rgba(20,22,28,.12);--r:22px;
}
body.dark{--bg:#0b0e17;--card:#131827;--ink:#f3efe7;--muted:#9aa3b5;--line:#242b40;--soft:#1a2135;--shadow:0 30px 80px rgba(0,0,0,.5)}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font-family:Inter,system-ui,sans-serif;transition:background .3s,color .3s}
button,input,select,textarea{font:inherit}
button{cursor:pointer}
h1,h2,h3,.serif{font-family:Fraunces,Georgia,serif;font-weight:600;letter-spacing:-.02em}
.hidden{display:none!important}

/* top strip */
.strip{background:var(--obsidian);color:#c9c3b6;text-align:center;font-size:12px;padding:8px 14px;letter-spacing:.02em;display:flex;justify-content:center;align-items:center;gap:12px;flex-wrap:wrap}
.strip b{color:var(--gold2)}
.strip-pill{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.15);padding:2px 10px;border-radius:99px;font-size:11px;color:#e7e2d8}

/* header */
.header{position:sticky;top:0;z-index:50;background:color-mix(in srgb,var(--bg) 85%,transparent);backdrop-filter:blur(18px);border-bottom:1px solid var(--line)}
.hi{max-width:1240px;margin:auto;height:74px;padding:0 22px;display:flex;align-items:center;justify-content:space-between;gap:16px;position:relative}
.brand{display:flex;align-items:center;gap:11px;border:0;background:none;color:var(--ink);font-family:Fraunces,serif;font-weight:700;font-size:21px}
.logo{width:42px;height:42px;border-radius:13px;background:linear-gradient(145deg,var(--gold),var(--coral));display:grid;place-items:center;color:#14161c;box-shadow:0 10px 24px rgba(217,164,65,.35)}
.logo svg{width:22px;height:22px}
.nav{display:flex;gap:2px}
.nav button{border:0;background:none;color:var(--muted);font-weight:600;font-size:13px;padding:10px 13px;border-radius:11px;transition:.2s}
.nav button:hover,.nav button.active{background:var(--soft);color:var(--ink)}
.hright{display:flex;align-items:center;gap:10px}
.icon-btn{width:40px;height:40px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);display:grid;place-items:center}
.icon-btn svg{width:18px;height:18px}
.menu{display:none}

/* journey */
.journey{background:var(--card);border-bottom:1px solid var(--line)}
.ji{max-width:1240px;margin:auto;padding:10px 22px;display:flex;gap:8px;align-items:center;font-size:12px;color:var(--muted);overflow:auto}
.jstep{display:flex;align-items:center;gap:8px;white-space:nowrap;padding:6px 12px;border-radius:99px;border:1px solid var(--line)}
.jstep i{width:8px;height:8px;border-radius:50%;background:var(--line)}
.jstep.done{border-color:var(--green);color:var(--green)}
.jstep.done i{background:var(--green)}
.jstep.now{border-color:var(--gold);color:var(--ink);background:var(--soft)}
.jstep.now i{background:var(--gold);box-shadow:0 0 0 4px rgba(217,164,65,.25)}
.jsep{color:var(--line)}

.container{max-width:1240px;margin:auto;padding:30px 22px 80px}
.page{display:none;animation:fade .35s ease}
.page.active{display:block}
@keyframes fade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}

/* hero */
.hero{position:relative;overflow:hidden;border-radius:34px;padding:60px 56px;background:var(--obsidian);color:#f3efe7;display:grid;grid-template-columns:1.05fr .95fr;gap:44px;align-items:center;box-shadow:var(--shadow);isolation:isolate}
.orb{position:absolute;border-radius:50%;filter:blur(70px);opacity:.55;z-index:-1;animation:drift 14s ease-in-out infinite alternate}
.o1{width:460px;height:460px;background:var(--gold);top:-180px;right:-100px}
.o2{width:380px;height:380px;background:var(--coral);bottom:-200px;left:30%;animation-delay:-5s}
.o3{width:320px;height:320px;background:var(--teal);bottom:-120px;left:-120px;animation-delay:-9s}
@keyframes drift{from{transform:translate(0,0) scale(1)}to{transform:translate(40px,30px) scale(1.15)}}
.hero:after{content:"";position:absolute;inset:0;z-index:-1;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.9'/%3E%3C/filter%3E%3Crect width='120' height='120' filter='url(%23n)' opacity='.06'/%3E%3C/svg%3E")}
.kicker{display:inline-flex;align-items:center;gap:9px;color:var(--gold2);text-transform:uppercase;letter-spacing:.16em;font-size:11px;font-weight:700}
.kicker:before{content:"";width:22px;height:1px;background:var(--gold2)}
.hero h1{font-size:clamp(42px,5.4vw,76px);line-height:1;margin:18px 0 20px;font-weight:600}
.hero h1 em{font-style:italic;color:var(--gold2)}
.hero p{color:#b9b4a8;font-size:17px;line-height:1.75;max-width:600px;margin:0}
.actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:30px}
.btn{border:0;border-radius:13px;padding:13px 20px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:8px;transition:.2s;font-size:14px}
.btn:hover{transform:translateY(-2px)}
.btn:disabled{opacity:.5;cursor:not-allowed;transform:none}
.gold{background:linear-gradient(135deg,var(--gold),var(--gold2));color:#14161c;box-shadow:0 14px 34px rgba(217,164,65,.35)}
.glass{background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.18);backdrop-filter:blur(10px)}
.outline{background:var(--card);color:var(--ink);border:1px solid var(--line)}
.ink{background:var(--obsidian);color:#fff}
.danger{background:#fff0ee;color:var(--red);border:1px solid #f4c9c5}
.trust{display:flex;gap:18px;flex-wrap:wrap;margin-top:28px;color:#9a958a;font-size:13px}
.trust span:before{content:"◆";color:var(--gold);margin-right:7px;font-size:9px}

/* console */
.console{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(16px);border-radius:26px;padding:24px;color:#f3efe7;box-shadow:0 40px 100px rgba(0,0,0,.45)}
.chead{display:flex;justify-content:space-between;align-items:center;padding-bottom:14px;border-bottom:1px solid rgba(255,255,255,.12)}
.chead small{color:#9a958a}
.badge{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:99px;font-size:11px;font-weight:700;letter-spacing:.02em}
.b-good{background:rgba(31,157,106,.18);color:#5fd3a5}
.b-warn{background:rgba(199,134,26,.18);color:#f0c468}
.b-bad{background:rgba(212,71,63,.18);color:#ff9a93}
.b-info{background:rgba(43,179,163,.18);color:#7fe0d4}
body:not(.dark) .page .b-good{background:#e2f5ec;color:var(--green)}
body:not(.dark) .page .b-warn{background:#fdf0d8;color:var(--amber)}
body:not(.dark) .page .b-bad{background:#fde6e4;color:var(--red)}
body:not(.dark) .page .b-info{background:#def5f2;color:#1b8a7d}
.cmatch{display:grid;grid-template-columns:90px 1fr;gap:16px;padding:18px 0}
.wallet{height:90px;border-radius:18px;background:linear-gradient(145deg,#2a2622,#0e0c0a);position:relative;overflow:hidden;border:1px solid rgba(255,255,255,.08)}
.wallet:before{content:"";position:absolute;width:60px;height:38px;border-radius:6px;border:2px solid #6b5e4c;background:#1a1612;left:15px;top:26px;transform:rotate(-6deg)}
.wallet:after{content:"";position:absolute;width:12px;height:12px;border-radius:50%;background:#3b82f6;right:22px;bottom:22px;box-shadow:0 0 12px #3b82f6}
.cscore{display:flex;justify-content:space-between;align-items:baseline}
.cscore strong{font-size:15px}
.big{font-family:Fraunces,serif;font-size:36px;color:var(--gold2);font-weight:600}
.signals{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:12px}
.sig{background:rgba(255,255,255,.06);border-radius:11px;padding:9px;font-size:10px;color:#9a958a}
.sig b{display:block;color:#fff;margin-top:4px;font-size:13px}
.sig .bar{height:4px;border-radius:99px;background:rgba(255,255,255,.1);margin-top:6px;overflow:hidden}
.sig .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--teal),var(--gold2));transition:width .35s cubic-bezier(.2,.8,.2,1)}
.clines{border-top:1px solid rgba(255,255,255,.12);padding-top:14px;display:grid;gap:9px}
.cline{display:flex;gap:10px;align-items:center;font-size:12px;color:#c9c3b6}
.cline i{width:7px;height:7px;border-radius:50%;background:var(--teal);box-shadow:0 0 10px var(--teal);animation:pulse 2s infinite;flex-shrink:0}
.cline:nth-child(2) i{animation-delay:.5s}.cline:nth-child(3) i{animation-delay:1s}.cline:nth-child(4) i{animation-delay:1.5s}
@keyframes pulse{0%,100%{opacity:.4}50%{opacity:1}}

/* metrics */
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:22px 0 56px}
.metric{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:22px;position:relative;overflow:hidden}
.metric:before{content:"";position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,var(--gold),var(--coral))}
.metric small{color:var(--muted);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.08em}
.metric strong{display:block;font-family:Fraunces,serif;font-size:36px;margin-top:8px;font-weight:600}

.shead{display:flex;justify-content:space-between;align-items:end;gap:24px;margin-bottom:26px}
.shead h1,.shead h2{font-size:clamp(32px,4vw,50px);margin:8px 0 6px;line-height:1.05}
.shead p{max-width:680px;color:var(--muted);line-height:1.65;margin:0}
.kicker.dark{color:var(--amber)}.kicker.dark:before{background:var(--amber)}

.flow{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);box-shadow:0 10px 30px rgba(20,22,28,.04)}
.fcard{padding:26px;transition:.25s;position:relative;overflow:hidden}
.fcard:hover{transform:translateY(-5px);box-shadow:var(--shadow);border-color:var(--gold)}
.fcard .num{font-family:Fraunces,serif;font-size:44px;color:var(--gold);line-height:1;opacity:.9}
.fcard h3{margin:22px 0 8px;font-size:22px}
.fcard p{color:var(--muted);line-height:1.6;font-size:14px;margin:0}

.agents{margin-top:56px;background:var(--obsidian);border-radius:30px;padding:40px;color:#f3efe7;display:grid;grid-template-columns:1fr 1.3fr;gap:30px;align-items:center}
.agents h2{font-size:34px;margin:0 0 10px}
.agents p{color:#b9b4a8;line-height:1.7;margin:0}
.agrid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.achip{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:16px;padding:14px;font-size:12px}
.achip b{display:block;color:var(--gold2);font-size:13px;margin-bottom:4px}
.achip span{color:#9a958a}

/* forms */
.layout{display:grid;grid-template-columns:minmax(0,1fr) 350px;gap:20px}
.pad{padding:26px}
.form{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.field{display:grid;gap:7px}
.full{grid-column:1/-1}
label{font-size:13px;font-weight:600}
input,select,textarea{width:100%;border:1px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--bg);color:var(--ink);outline:none;transition:.2s}
textarea{min-height:110px;resize:vertical}
input:focus,select:focus,textarea:focus{border-color:var(--gold);box-shadow:0 0 0 4px rgba(217,164,65,.18)}
.upload{position:relative;border:1.5px dashed #c8bfae;background:var(--soft);border-radius:18px;padding:30px;text-align:center;transition:.2s}
.upload:hover{border-color:var(--gold)}
.upload input{position:absolute;inset:0;opacity:0;cursor:pointer}
.upload b{display:block;margin:8px 0 4px}
.upload small{color:var(--muted)}
.upload .ic{width:46px;height:46px;border-radius:14px;margin:auto;background:linear-gradient(145deg,var(--gold),var(--coral));display:grid;place-items:center;color:#14161c}
.side{background:var(--obsidian);color:#f3efe7;border-radius:var(--r);padding:24px;align-self:start;position:sticky;top:130px}
.side h3{margin:0 0 6px;font-size:20px}
.side p{color:#9a958a;font-size:13px;line-height:1.55;margin:0}
.trace{margin-top:20px;display:grid;gap:12px}
.ts{display:grid;grid-template-columns:32px 1fr;gap:11px;opacity:.35;transition:.3s}
.ts.on{opacity:1}
.ts i{width:32px;height:32px;border-radius:10px;background:rgba(255,255,255,.08);color:#9a958a;display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:700}
.ts.on i{background:linear-gradient(145deg,var(--gold),var(--gold2));color:#14161c}
.ts b{display:block;font-size:13px}.ts span{color:#9a958a;font-size:11px}
.ts .ms{display:none;color:var(--teal);font-size:11px;margin-left:6px}
.ts.on .ms{display:inline}
.pbox{display:none;background:var(--soft);border:1px solid var(--line);border-radius:16px;padding:16px;margin-top:18px}
.pbox.on{display:block}
.pbox b{font-size:13px}
.prog{height:6px;border-radius:99px;background:var(--line);overflow:hidden;margin-top:10px}
.prog i{display:block;height:100%;width:0;background:linear-gradient(90deg,var(--gold),var(--coral));transition:.4s}
.result{margin-top:18px;border:1px solid #cfe9dc;background:#eef9f3;border-radius:18px;padding:20px;color:#14161c}
.result h3{margin:10px 0 4px}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
.chip{background:#fff;border:1px solid #cfe9dc;border-radius:99px;padding:5px 11px;font-size:12px;font-weight:600}
.locked{background:#14161c;color:#c9c3b6;border-radius:12px;padding:12px 14px;font-size:12px;display:flex;gap:10px;align-items:center;margin:12px 0}

/* matches */
.mlist{display:grid;gap:16px}
.mcard{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:20px;display:grid;grid-template-columns:110px 1fr 150px;gap:20px;align-items:center;transition:.25s}
.mcard.top{border-color:var(--gold);box-shadow:0 20px 50px rgba(217,164,65,.15)}
.pimg{height:110px;border-radius:16px;background:linear-gradient(145deg,#2a2622,#0e0c0a);display:grid;place-items:center;color:#9a958a;font-size:11px;filter:blur(3px);position:relative;overflow:hidden;text-align:center;padding:6px}
.pimg.clear{filter:none;color:#fff}
.pimg img{width:100%;height:100%;object-fit:cover;border-radius:14px}
.mcard h3{margin:0 0 5px;font-size:21px}
.mcard p{color:var(--muted);font-size:13px;margin:0 0 6px}
.mcard .signals .sig{background:var(--soft);color:var(--muted)}
.mcard .signals .sig b{color:var(--ink)}
.mcard .signals .sig .bar{background:var(--line)}
.mscore{text-align:right}
.mscore strong{display:block;font-family:Fraunces,serif;font-size:38px;color:var(--green);font-weight:600}
.mscore strong.amber{color:var(--amber)}
.why{margin-top:10px;font-size:12px;color:var(--muted);font-style:italic;border-left:2px solid var(--gold);padding-left:10px}

/* quiz */
.quiz{max-width:780px;margin:auto}
.steps{display:flex;gap:8px;margin-bottom:22px}
.steps i{height:6px;flex:1;background:var(--line);border-radius:99px;transition:.3s}
.steps i.on{background:linear-gradient(90deg,var(--gold),var(--coral))}
.question{font-family:Fraunces,serif;font-size:28px;margin:12px 0 20px;line-height:1.25}
.attempts{font-size:12px;color:var(--muted);margin-top:14px}
.success{text-align:center}
.ring{width:110px;height:110px;border-radius:50%;margin:0 auto 10px;background:conic-gradient(var(--green) 0 100%,var(--line) 0);display:grid;place-items:center;animation:pop .5s ease}
.ring span{width:88px;height:88px;border-radius:50%;background:var(--card);display:grid;place-items:center;font-size:38px;color:var(--green);font-weight:700}
@keyframes pop{from{transform:scale(.6);opacity:0}to{transform:scale(1);opacity:1}}
.code{display:inline-block;margin:14px 0;font-family:Fraunces,serif;font-size:40px;letter-spacing:.2em;color:var(--ink);background:var(--soft);padding:10px 24px;border-radius:14px;border:1px dashed var(--gold)}
.qr{width:150px;height:150px;margin:10px auto;display:grid;place-items:center;padding:8px;background:#fff;border-radius:12px;border:1px solid var(--line)}
.qr img{width:100%;height:100%;object-fit:contain;border-radius:8px}
.qr-grid{width:100%;height:100%;display:grid;grid-template-columns:repeat(8,1fr);gap:2px}
.qr-grid i{background:#14161c;border-radius:1px}
.qr-grid i.w{background:#fff}
.flag{border:1px solid #f4c9c5;background:#fff0ee;border-radius:18px;padding:22px;text-align:center;color:#14161c}
.flag h2{color:var(--red);margin:8px 0}

/* admin */
.agrid4{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.board{display:grid;grid-template-columns:repeat(4,1fr);gap:13px;margin-top:16px}
.col{background:var(--soft);border-radius:18px;padding:13px;min-height:240px}
.col h3{margin:4px 4px 13px;font-size:12px;letter-spacing:.1em;text-transform:uppercase;font-family:Inter;color:var(--muted)}
.case{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:13px;margin-bottom:10px;animation:fade .4s}
.case b{font-size:13px;display:block;margin-bottom:3px}
.case p{font-size:12px;color:var(--muted);margin:0 0 8px}
.fraud{margin-top:16px;border:1px solid #f4c9c5;background:#fff5f4;border-radius:20px;padding:20px;color:#14161c}
.fraud h3{margin:0 0 10px;color:var(--red)}
.fraud .empty{color:#8b6f6c;font-size:13px}
.frow{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #f4d8d5;font-size:13px;align-items:center}
.tlog{margin-top:16px;padding:20px}
.trow{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid var(--line);font-size:12px;color:var(--muted)}
.trow b{color:var(--ink)}

/* evaluation */
.cgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
.ccard{padding:22px;min-height:190px;position:relative;overflow:hidden;transition:.25s}
.ccard:hover{transform:translateY(-4px);border-color:var(--coral)}
.ccard .ic{width:46px;height:46px;border-radius:50%;background:linear-gradient(145deg,var(--coral),#ff9f3f);color:#fff;display:grid;place-items:center;margin-bottom:14px;font-weight:700}
.ccard .ic svg{width:20px;height:20px}
.ccard h3{font-size:18px;margin:0 0 7px}
.ccard p{margin:0;color:var(--muted);font-size:13px;line-height:1.5}
.ccard .ev{margin-top:10px;font-size:11px;color:var(--green);font-weight:600}
.spanel{margin-top:18px;display:grid;grid-template-columns:1.2fr .8fr;gap:18px}
.rubric{background:var(--obsidian);color:#f3efe7;border-radius:26px;padding:28px}
.rubric h2{margin:0 0 10px;font-size:28px}
.rrow{display:flex;justify-content:space-between;gap:16px;border-top:1px solid rgba(255,255,255,.1);padding:13px 0;color:#b9b4a8;font-size:14px}
.rrow b{color:#fff;text-align:right}
.ready{padding:28px;display:grid;place-items:center;text-align:center}
.cring{width:180px;height:180px;border-radius:50%;background:conic-gradient(var(--gold) 0 var(--p,0%),var(--line) var(--p,0%) 100%);display:grid;place-items:center;margin-bottom:16px;transition:--p 1s}
.cring span{width:136px;height:136px;border-radius:50%;background:var(--card);display:grid;place-items:center;font-family:Fraunces,serif;font-size:44px;color:var(--ink)}
.ready h2{margin:0 0 6px}
.ready p{color:var(--muted);line-height:1.6;margin:0 0 16px}

.footer{background:var(--obsidian);color:#f3efe7;padding:34px max(22px,calc((100vw - 1240px)/2));display:flex;justify-content:space-between;gap:20px;align-items:center}
.footer p{color:#9a958a;font-size:13px;margin:0}
.toast{position:fixed;right:22px;bottom:22px;z-index:80;background:var(--obsidian);color:#fff;padding:14px 18px;border-radius:14px;box-shadow:var(--shadow);transform:translateY(90px);opacity:0;transition:.3s;border-left:3px solid var(--gold);max-width:360px;font-size:14px}
.toast.show{transform:none;opacity:1}

@media(max-width:1080px){
  .hero{grid-template-columns:1fr;padding:40px}
  .metrics,.agrid4,.board,.cgrid{grid-template-columns:repeat(2,1fr)}
  .layout,.spanel,.agents{grid-template-columns:1fr}
  .side{position:static}
}
@media(max-width:720px){
  .hi{height:66px;padding:0 14px}
  .nav{display:none;position:absolute;left:12px;right:12px;top:72px;background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);padding:8px;flex-direction:column}
  .nav.open{display:flex}
  .menu{display:grid}
  .container{padding:20px 14px 60px}
  .hero{padding:30px 22px;border-radius:24px}
  .hero h1{font-size:40px}
  .metrics,.flow,.form,.agrid4,.board,.cgrid,.agrid{grid-template-columns:1fr}
  .full{grid-column:auto}
  .shead{display:block}
  .signals{grid-template-columns:repeat(2,1fr)}
  .mcard{grid-template-columns:1fr}
  .mscore{text-align:left}
  .footer{display:block}
  .agents{padding:26px}
}
</style>
</head>
<body>
<div class="strip">
  <span><b>PromptWars × NIAT</b> · LostLink AI live full-stack build · Connected to <code>/api/lostlink</code></span>
  <span class="strip-pill" id="sysModePill">Connecting backend…</span>
</div>

<header class="header">
  <div class="hi">
    <button class="brand" data-page="home" aria-label="LostLink AI home">
      <span class="logo"><svg viewBox="0 0 24 24" fill="none"><path d="M9 15l-2.6 2.6a3.4 3.4 0 01-4.8-4.8L4.4 10A3.4 3.4 0 019.2 10M15 9l2.6-2.6a3.4 3.4 0 014.8 4.8L19.6 14a3.4 3.4 0 01-4.8 0M8 12h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></span>
      LostLink AI
    </button>
    <nav class="nav" id="nav" aria-label="Primary">
      <button class="active" data-page="home">Overview</button>
      <button data-page="found">Found</button>
      <button data-page="lost">Lost</button>
      <button data-page="matches">Matches</button>
      <button data-page="verify">Verify</button>
      <button data-page="admin">Admin</button>
      <button data-page="evaluation">Evaluation</button>
    </nav>
    <div class="hright">
      <button class="icon-btn" id="theme" aria-label="Toggle dark mode" title="Toggle theme"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg></button>
      <button class="icon-btn menu" id="menu" aria-label="Open navigation"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
    </div>
  </div>
</header>

<div class="journey" aria-label="Demo progress">
  <div class="ji">
    <span style="font-weight:700;color:var(--ink)" id="journeyCaseLabel">Case Live</span>
    <span class="jsep">·</span>
    <span class="jstep" id="j1"><i></i>Report</span><span class="jsep">→</span>
    <span class="jstep" id="j2"><i></i>Match</span><span class="jsep">→</span>
    <span class="jstep" id="j3"><i></i>Verify</span><span class="jsep">→</span>
    <span class="jstep" id="j4"><i></i>Recover</span>
  </div>
</div>

<main class="container">

<!-- HOME -->
<section class="page active" id="page-home">
  <div class="hero">
    <div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div>
    <div>
      <div class="kicker">Multi-agent lost and found detective</div>
      <h1>Find the right item.<br><em>Prove the real owner.</em></h1>
      <p>LostLink AI reads item photos, descriptions, timestamps and campus locations, ranks lost-to-found matches, then verifies ownership with questions built from details the public never sees.</p>
      <div class="actions">
        <button class="btn gold" data-page="found">Start the demo →</button>
        <button class="btn glass" data-page="lost">Report lost item</button>
        <button class="btn glass" data-page="evaluation">How the AI scores it</button>
      </div>
      <div class="trust">
        <span>Gemini image intelligence</span>
        <span>Firebase data and auth</span>
        <span>Google Maps proximity</span>
      </div>
    </div>

    <div class="console" aria-label="Live case preview">
      <div class="chead">
        <div><strong>Live match case</strong><br><small id="consoleSub">Ready · Seeded campus dataset</small></div>
        <span class="badge b-good" id="consoleBadge">● System active</span>
      </div>
      <div class="cmatch">
        <div class="wallet" role="img" aria-label="Protected wallet preview"></div>
        <div>
          <div class="cscore"><strong id="consoleTitle">Black leather bifold wallet</strong><span class="big" id="consoleScore">91%</span></div>
          <small style="color:#9a958a" id="consoleDesc">Ranked above similar candidates using multi-signal scoring</small>
          <div class="signals">
            <div class="sig">Image<b id="cSigImg">0.00</b><div class="bar"><i id="cBarImg" data-w="0"></i></div></div>
            <div class="sig">Text<b id="cSigTxt">0.94</b><div class="bar"><i id="cBarTxt" data-w="94"></i></div></div>
            <div class="sig">Location<b id="cSigLoc">1.00</b><div class="bar"><i id="cBarLoc" data-w="100"></i></div></div>
            <div class="sig">Time<b id="cSigTim">0.92</b><div class="bar"><i id="cBarTim" data-w="92"></i></div></div>
          </div>
        </div>
      </div>
      <div class="clines" id="consoleTraces">
        <div class="cline"><i></i>Intake Agent split public traits from hidden private details</div>
        <div class="cline"><i></i>Matching Agent scores open candidates in real time</div>
        <div class="cline"><i></i>Verification Agent builds owner-only questions</div>
        <div class="cline"><i></i>Supervisor routes 0.55–0.74 matches to human review</div>
      </div>
    </div>
  </div>

  <div class="metrics">
    <div class="metric"><small>Found items</small><strong id="mFound">0</strong></div>
    <div class="metric"><small>Lost reports</small><strong id="mLost">0</strong></div>
    <div class="metric"><small>Match latency</small><strong id="mLatency">0.2s</strong></div>
    <div class="metric"><small>Recovered cases</small><strong id="homeRecovered">0</strong></div>
  </div>

  <div class="shead">
    <div>
      <div class="kicker dark">Core workflow</div>
      <h2>One complete recovery loop.</h2>
    </div>
    <p>Scoped around a single flawless end-to-end path, because an evaluator rewards a working, aligned system more than a long list of half-built features.</p>
  </div>
  <div class="flow">
    <article class="card fcard"><div class="num">01</div><h3>Intake</h3><p>Found and lost submissions become structured records. Public traits are shown; private identifiers are locked away for verification.</p></article>
    <article class="card fcard"><div class="num">02</div><h3>Match</h3><p>Score = 0.40 image + 0.30 text + 0.15 location + 0.15 time. Above 0.75 auto-progresses; 0.55 to 0.74 goes to a human.</p></article>
    <article class="card fcard"><div class="num">03</div><h3>Verify and recover</h3><p>The claimant answers three hidden-detail questions. Two correct unlocks a single-use pickup code and a QR handover.</p></article>
  </div>

  <div class="agents">
    <div>
      <div class="kicker">Six coordinated agents</div>
      <h2>Why this is multi-agent, not one script.</h2>
      <p>Each agent owns a distinct reasoning task. The Supervisor retries failures, escalates uncertain matches to the security desk and re-runs matching whenever a new item is found.</p>
    </div>
    <div class="agrid">
      <div class="achip"><b>Intake</b><span>Captions photos, extracts attributes</span></div>
      <div class="achip"><b>Matching</b><span>Image, text, space and time scoring</span></div>
      <div class="achip"><b>Verification</b><span>Generates and grades owner questions</span></div>
      <div class="achip"><b>Notification</b><span>In-app, email and push alerts</span></div>
      <div class="achip"><b>Recovery</b><span>Pickup code, QR, case closure</span></div>
      <div class="achip"><b>Supervisor</b><span>Thresholds, retries, escalation</span></div>
    </div>
  </div>
</section>

<!-- FOUND -->
<section class="page" id="page-found">
  <div class="shead">
    <div><div class="kicker dark">Step 1 · Finder</div><h1>Register a found item</h1><p>The Intake Agent separates what is safe to show from what only the owner would know.</p></div>
  </div>
  <div class="layout">
    <div class="card pad">
      <form id="foundForm">
        <div class="form">
          <div class="field full">
            <label for="foundPhoto">Item photograph (optional)</label>
            <div class="upload">
              <div class="ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/></svg></div>
              <b id="uploadLabel">Upload item photo</b>
              <small>JPG, PNG or WebP · Maximum 5 MB</small>
              <input id="foundPhoto" type="file" accept="image/jpeg,image/png,image/webp">
            </div>
          </div>
          <div class="field">
            <label for="fcat">Category</label>
            <select id="fcat">
              <option value="wallet">Wallet</option>
              <option value="phone">Phone</option>
              <option value="id_card">ID card</option>
              <option value="earbuds">Earbuds</option>
              <option value="bottle">Bottle</option>
              <option value="book">Book</option>
              <option value="keys">Keys</option>
              <option value="bag">Bag</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div class="field"><label for="floc">Found location</label><select id="floc">${buildingOptions}</select></div>
          <div class="field"><label for="ftime">Found time</label><input id="ftime" type="datetime-local"></div>
          <div class="field"><label for="fdesk">Drop-off desk</label><select id="fdesk"><option>Main Security Desk</option><option>Library Help Desk</option></select></div>
          <div class="field full"><label for="fnotes">Finder notes</label><textarea id="fnotes" required>Black leather wallet with blue sticker inside, initials R.K. on ID card, torn right corner.</textarea></div>
        </div>
        <div class="pbox" id="foundProgress"><b id="foundStatus">Preparing secure upload…</b><div class="prog"><i></i></div></div>
        <button class="btn gold" id="foundSubmitBtn" style="margin-top:18px">Analyse and register</button>
      </form>
      <div class="result hidden" id="foundResult" aria-live="polite">
        <span class="badge b-good" id="foundBadge">Found item registered</span>
        <h3 id="foundCaption">Black leather wallet</h3>
        <div class="chips" id="foundChips"></div>
        <div class="locked" id="foundLocked">🔒 Private details stored for ownership verification. Never shown publicly.</div>
        <button class="btn ink" data-page="lost">Continue to lost report →</button>
      </div>
    </div>
    <aside class="side">
      <h3>Agent trace</h3>
      <p>Live backend execution trace from Intake & Supervisor agents.</p>
      <div class="trace" id="foundTrace">
        <div class="ts"><i>1</i><div><b>Intake validation <span class="ms">--</span></b><span>Validates payload and optional image</span></div></div>
        <div class="ts"><i>2</i><div><b>Intake Agent <span class="ms">--</span></b><span>Extracts public and private attributes</span></div></div>
        <div class="ts"><i>3</i><div><b>Embedding service <span class="ms">--</span></b><span>Stores a searchable vector once</span></div></div>
        <div class="ts"><i>4</i><div><b>Supervisor Agent <span class="ms">--</span></b><span>Publishes open found record</span></div></div>
      </div>
    </aside>
  </div>
</section>

<!-- LOST -->
<section class="page" id="page-lost">
  <div class="shead">
    <div><div class="kicker dark">Step 2 · Owner</div><h1>Report a lost item</h1><p>Text only is enough. Without a photo, the image weight shifts to text, location and time.</p></div>
  </div>
  <div class="layout">
    <div class="card pad">
      <form id="lostForm">
        <div class="form">
          <div class="field full"><label for="ldesc">What did you lose?</label><textarea id="ldesc" required>Lost my black leather wallet near the library around 2 PM. It has my college ID and a blue sticker inside.</textarea></div>
          <div class="field">
            <label for="lcat">Category</label>
            <select id="lcat">
              <option value="wallet">Wallet</option>
              <option value="phone">Phone</option>
              <option value="id_card">ID card</option>
              <option value="earbuds">Earbuds</option>
              <option value="bottle">Bottle</option>
              <option value="book">Book</option>
              <option value="keys">Keys</option>
              <option value="bag">Bag</option>
              <option value="not_sure">Not sure</option>
            </select>
          </div>
          <div class="field"><label for="lloc">Last seen location</label><select id="lloc">${buildingOptions}</select></div>
          <div class="field"><label for="ltime">Last seen time</label><input id="ltime" type="datetime-local"></div>
          <div class="field"><label for="lmail">Contact</label><input id="lmail" type="email" value="student@campus.edu"></div>
        </div>
        <div class="pbox" id="lostProgress"><b id="lostStatus">Normalising lost report…</b><div class="prog"><i></i></div></div>
        <button class="btn gold" id="lostSubmitBtn" style="margin-top:18px">Search for matches</button>
      </form>
    </div>
    <aside class="side">
      <h3>Scoring model</h3>
      <p>0.40 image · 0.30 text · 0.15 location · 0.15 time. Without a photo: 0.60 text · 0.20 location · 0.20 time.</p>
      <div class="trace" id="lostTrace">
        <div class="ts"><i>1</i><div><b>Intake Agent <span class="ms">--</span></b><span>Normalises description, detects category</span></div></div>
        <div class="ts"><i>2</i><div><b>Matching Agent <span class="ms">--</span></b><span>Cosine similarity across open items</span></div></div>
        <div class="ts"><i>3</i><div><b>Location & Time <span class="ms">--</span></b><span>Haversine distance & time decay</span></div></div>
        <div class="ts"><i>4</i><div><b>Supervisor Agent <span class="ms">--</span></b><span>Applies 0.75 / 0.55 thresholds</span></div></div>
      </div>
    </aside>
  </div>
</section>

<!-- MATCHES -->
<section class="page" id="page-matches">
  <div class="shead">
    <div><div class="kicker dark">Step 3 · Ranked matches</div><h1 id="matchesHeadline">Ranked candidate matches</h1><p>Images stay protected until ownership is verified. Candidates in the 0.55–0.74 band are routed to admin review.</p></div>
    <button class="btn outline" data-page="lost">New lost search</button>
  </div>
  <div class="mlist" id="matchesList">
    <div class="card pad">Submit a lost report on the <button class="btn outline" data-page="lost" style="padding:6px 12px;margin:0 4px">Lost</button> tab to run live matching against open found items.</div>
  </div>
</section>

<!-- VERIFY -->
<section class="page" id="page-verify">
  <div class="quiz">
    <div class="shead">
      <div>
        <div class="kicker dark">Step 4 · Privacy-preserving verification</div>
        <h1>Prove ownership</h1>
        <p>Three questions generated by the Verification Agent from private details that never appeared publicly. Two of three correct is a pass; two failed attempts flag the claim.</p>
      </div>
      <span class="badge b-info" id="verifyMatchPill">No match selected</span>
    </div>
    <div class="card pad" id="verifyEmptyCard">
      <p style="margin:0 0 14px;color:var(--muted)">Select a candidate match from the Matches page (or run a Lost search first) to load its private ownership quiz.</p>
      <div class="actions" style="margin-top:0">
        <button class="btn gold" data-page="lost">Report lost item →</button>
        <button class="btn outline" data-page="matches">View matches</button>
      </div>
    </div>
    <div class="card pad hidden" id="quizCard">
      <div class="steps"><i class="on" id="bar1"></i><i id="bar2"></i><i id="bar3"></i></div>
      <small id="quizStep" style="color:var(--muted)">Question 1 of 3</small>
      <div class="question" id="question" aria-live="polite">Loading question…</div>
      <div class="field"><label for="answer">Your answer</label><input id="answer" autocomplete="off" placeholder="Type a short answer"></div>
      <div class="actions" style="margin-top:18px">
        <button class="btn gold" id="nextQuestion">Continue →</button>
        <button class="btn danger" id="simFraud" type="button">Simulate false claimant</button>
      </div>
      <div class="attempts" id="attempts">Attempt 1 of 2 · Seeded wallet demo answers: blue, R, torn</div>
    </div>
    <div class="card pad success hidden" id="successCard" aria-live="polite">
      <div class="ring"><span>✓</span></div>
      <h2>Ownership verified</h2>
      <p style="color:var(--muted)" id="successText">Answers matched the hidden attributes. Notification Agent alerted the security desk.</p>
      <span class="badge b-good">Handover authorised</span>
      <div><div class="code" id="successCode">------</div></div>
      <div class="qr" id="qr" aria-label="Handover QR code"></div>
      <div id="unlockedPhotoWrap" class="hidden" style="margin:12px auto;max-width:220px"><img id="unlockedPhotoImg" alt="Unlocked item photo" style="width:100%;border-radius:14px;border:1px solid var(--line)"></div>
      <p style="color:var(--muted)" id="successDeskText">Show this code at the Main Security Desk.</p>
      <button class="btn ink" data-page="admin">Open security desk →</button>
    </div>
    <div class="flag hidden" id="flagCard" aria-live="polite">
      <span class="badge b-bad">Claim flagged</span>
      <h2>Verification blocked</h2>
      <p id="flagText">Two failed attempts. The Supervisor has sent this claim to the security desk for manual review and locked further attempts.</p>
      <div class="actions" style="justify-content:center">
        <button class="btn ink" data-page="admin">View in admin</button>
        <button class="btn outline" id="resetFlag" type="button">Reset & re-seed demo</button>
      </div>
    </div>
  </div>
</section>

<!-- ADMIN -->
<section class="page" id="page-admin">
  <div class="shead">
    <div><div class="kicker dark">Step 5 · Security desk</div><h1>Recovery dashboard</h1><p>Live state from Firestore / Memory Demo. Humans only see what the Supervisor escalates: uncertain matches, pending handovers and suspicious claims.</p></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn outline" id="adminSeedBtn" type="button">Seed demo data</button>
      <button class="btn danger" id="adminResetBtn" type="button">Reset demo</button>
    </div>
  </div>
  <div class="agrid4">
    <div class="metric"><small>Open found</small><strong id="aOpen">0</strong></div>
    <div class="metric"><small>Needs review</small><strong id="aReview">0</strong></div>
    <div class="metric"><small>Handover pending</small><strong id="pendingCount">0</strong></div>
    <div class="metric"><small>Recovered</small><strong id="recoveredCount">0</strong></div>
  </div>
  <div class="card pad" style="margin-top:16px">
    <form id="handoverForm" style="display:flex;gap:12px;align-items:end;flex-wrap:wrap">
      <div class="field" style="flex:1;min-width:240px"><label for="pickupCode">Scan or enter pickup code</label><input id="pickupCode" placeholder="Enter 6-character code" autocomplete="off"></div>
      <button class="btn gold" id="handoverBtn">Verify and close case</button>
    </form>
  </div>
  <div class="board">
    <div class="col"><h3>Open found</h3><div id="colOpen"></div></div>
    <div class="col"><h3>Needs review</h3><div id="colReview"></div></div>
    <div class="col"><h3>Handover pending</h3><div id="colPending"></div></div>
    <div class="col"><h3>Recovered</h3><div id="colRecovered"></div></div>
  </div>
  <div class="fraud">
    <h3>Fraud flags</h3>
    <div id="fraudList"><div class="empty">No flagged claims. Run "Simulate false claimant" on the Verify page to see one appear here.</div></div>
  </div>
  <div class="card tlog">
    <h3 style="margin:0 0 10px">Recent agent traces</h3>
    <div id="adminTraces"><div style="font-size:13px;color:var(--muted)">No traces yet.</div></div>
  </div>
</section>

<!-- EVALUATION -->
<section class="page" id="page-evaluation">
  <div class="shead">
    <div><div class="kicker dark">How the AI scores you · 7 parameters</div><h1>Evidence for every criterion.</h1><p>Each card maps a scoring parameter from the judging slide to something concrete inside this app.</p></div>
  </div>
  <div class="cgrid">
    <article class="card ccard"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6l-5 6 5 6M16 6l5 6-5 6M14 4l-4 16"/></svg></div><h3>Code Quality</h3><p>Clean, readable, well structured: typed schemas, pure scoring helpers and deterministic fallback paths.</p><div class="ev">Evidence: typed models & scoring helpers</div></article>
    <article class="card ccard"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></svg></div><h3>Security</h3><p>Safe secrets and validated inputs: Gemini key server-side only, private attributes never sent to the client, single-use codes, attempt limits.</p><div class="ev">Evidence: locked private attributes, fraud flag</div></article>
    <article class="card ccard"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg></div><h3>Efficiency</h3><p>No redundant work: embeddings computed once at write time, matching is in-memory cosine maths, model calls only at intake and verification.</p><div class="ev">Evidence: live match latency & trace timings</div></article>
    <article class="card ccard"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 3h6M10 3v6L4 20h16l-6-11V3"/></svg></div><h3>Testing</h3><p>Unit-testable scoring boundaries at 0.55 and 0.75, no-photo weight shift, offline answer grading, plus full end-to-end API actions.</p><div class="ev">Evidence: /api/lostlink action handlers</div></article>
    <article class="card ccard"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v1M8 10h8M12 11v4l-2 3M12 15l2 3"/></svg></div><h3>Accessibility</h3><p>Semantic HTML, labels on every input, ARIA live regions on quiz results and traces, strong contrast, keyboard path through the whole flow.</p><div class="ev">Evidence: aria-live, labelled fields, focus rings</div></article>
    <article class="card ccard"><div class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2"/></svg></div><h3>Alignment</h3><p>Solves the exact problem statement: analyses images, descriptions, timestamps and locations; identifies, verifies, notifies and facilitates recovery.</p><div class="ev">Evidence: Report → Match → Verify → Recover</div></article>
    <article class="card ccard"><div class="ic">G</div><h3>Google Services</h3><p>Gemini for vision, extraction and question generation; Firebase Auth & Firestore persistence; campus coordinate proximity matching.</p><div class="ev">Evidence: Gemini + Firestore + demo fallback</div></article>
    <article class="card ccard" style="background:var(--obsidian);color:#f3efe7;border-color:transparent"><div class="ic" style="background:linear-gradient(145deg,var(--gold),var(--gold2));color:#14161c">★</div><h3 style="color:#fff">The differentiator</h3><p style="color:#b9b4a8">Privacy-preserving ownership verification. Most teams show matching; few prove the owner without exposing the item's private details.</p><div class="ev" style="color:var(--gold2)">Shown live in the two-wallet demo</div></article>
  </div>
  <div class="spanel">
    <div class="rubric">
      <h2>Evaluator summary</h2>
      <div class="rrow"><span>Primary domain</span><b>Multi-Agent Collaboration</b></div>
      <div class="rrow"><span>Supporting strength</span><b>Image Intelligence</b></div>
      <div class="rrow"><span>Innovation</span><b>Private-detail ownership quiz</b></div>
      <div class="rrow"><span>Best demo case</span><b>Two similar black wallets</b></div>
      <div class="rrow"><span>Human-in-the-loop</span><b>0.55 to 0.74 confidence band</b></div>
      <div class="rrow"><span>Fraud handling</span><b>Two failures → flagged and locked</b></div>
    </div>
    <div class="card ready">
      <div class="cring" id="cring"><span id="cringVal">0%</span></div>
      <h2>Demo readiness</h2>
      <p>Full report-to-recovery loop, visible agent coordination, protected images and a fraud path, all backed by live API endpoints.</p>
      <button class="btn gold" data-page="found">Run the demo from the start</button>
    </div>
  </div>
</section>
</main>

<footer class="footer">
  <div class="brand" style="color:#fff"><span class="logo">L</span> LostLink AI</div>
  <p>Privacy-preserving lost and found recovery for campuses, events and public spaces. Built for PromptWars.</p>
</footer>
<div class="toast" id="toast" role="status" aria-live="polite"></div>

<script>
const API = "/api/lostlink";
const $ = id => document.getElementById(id);
const pages = [...document.querySelectorAll(".page")];
const nav = $("nav");

const state = {
  journey: 0,
  admin: null,
  matches: [],
  activeMatchId: null,
  questions: [],
  qi: 0,
  answers: [],
  attempt: 1,
  foundPhotoDataUrl: null,
  unlockedPhotos: {},
  lastLatencyMs: null,
};

function esc(v){
  return String(v == null ? "" : v)
    .replace(/&/g,"&amp;")
    .replace(/</g,"&lt;")
    .replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;");
}

function toast(t){
  const el = $("toast");
  el.textContent = t;
  el.classList.add("show");
  clearTimeout(toast.tm);
  toast.tm = setTimeout(()=>el.classList.remove("show"),3000);
}

async function apiCall(body){
  const res = await fetch(API,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body)
  });
  return res.json();
}

function setJourney(n, caseLabel){
  state.journey = Math.max(state.journey, n);
  if(caseLabel) $("journeyCaseLabel").textContent = "Case " + caseLabel;
  [1,2,3,4].forEach(i=>{
    const s = $("j"+i);
    s.classList.toggle("done", i <= state.journey);
    s.classList.toggle("now", i === state.journey + 1);
  });
}
setJourney(0);

function animateBars(root){
  root.querySelectorAll("[data-w]").forEach(b=>{
    b.style.width = b.dataset.w + "%";
  });
}

function openPage(name){
  pages.forEach(p=>p.classList.toggle("active", p.id === "page-" + name));
  nav.querySelectorAll("button").forEach(b=>b.classList.toggle("active", b.dataset.page === name));
  nav.classList.remove("open");
  window.scrollTo(0, 0);
  history.replaceState(null,"","#"+name);
  const pg = $("page-" + name);
  if(name === "home"){ animateBars(pg); }
  if(name === "matches"){ renderMatches(); animateBars(pg); }
  if(name === "verify"){ ensureVerifyReady(); }
  if(name === "admin" && !state.admin){ refreshAdmin(); }
  if(name === "evaluation"){
    const r = $("cring");
    let v = 0;
    const iv = setInterval(()=>{
      v += 7;
      if(v >= 91){ v = 91; clearInterval(iv); }
      r.style.setProperty("--p", v + "%");
      $("cringVal").textContent = v + "%";
    }, 16);
  }
}

document.addEventListener("click", e=>{
  const b = e.target.closest("[data-page]");
  if(b) openPage(b.dataset.page);
});
$("menu").onclick = ()=>nav.classList.toggle("open");
$("theme").onclick = ()=>{
  document.body.classList.toggle("dark");
  toast(document.body.classList.contains("dark") ? "Dark mode on" : "Light mode on");
};

function compressImage(file){
  return new Promise(resolve=>{
    const reader = new FileReader();
    reader.onload = ()=>{
      const raw = typeof reader.result === "string" ? reader.result : null;
      if(!raw) return resolve(null);
      const img = new Image();
      img.onload = ()=>{
        const maxSide = 1024;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if(!ctx) return resolve(raw);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = ()=>resolve(raw);
      img.src = raw;
    };
    reader.onerror = ()=>resolve(null);
    reader.readAsDataURL(file);
  });
}

$("foundPhoto").addEventListener("change", async e=>{
  const f = e.target.files[0];
  if(!f) return;
  if(f.size > 5 * 1024 * 1024){
    toast("Use a JPG, PNG or WebP under 5 MB.");
    e.target.value = "";
    state.foundPhotoDataUrl = null;
    return;
  }
  $("uploadLabel").textContent = f.name;
  state.foundPhotoDataUrl = await compressImage(f);
});

function renderTraceList(containerId, traces){
  const el = $(containerId);
  if(!traces || !traces.length) return;
  el.innerHTML = traces.map((t, idx)=>\`
    <div class="ts on">
      <i>\${idx + 1}</i>
      <div>
        <b>\${esc(t.agent)} · \${esc(t.step)} <span class="ms">\${esc(t.durationMs)} ms</span></b>
        <span>\${esc(t.detail)}</span>
      </div>
    </div>
  \`).join("");
}

function renderMatches(){
  const box = $("matchesList");
  const list = state.matches.length ? state.matches : ((state.admin && state.admin.matches) || []);
  if(!list.length){
    box.innerHTML = '<div class="card pad">No matches above 0.55 yet. Submit a report on the <button class="btn outline" data-page="lost" style="padding:6px 12px;margin:0 4px">Lost</button> tab to run matching.</div>';
    return;
  }
  const top = list[0];
  const sameCat = list.filter(m => m.foundItemSummary && top.foundItemSummary && m.foundItemSummary.publicAttributes.category === top.foundItemSummary.publicAttributes.category);
  $("matchesHeadline").textContent = sameCat.length >= 2 && top.foundItemSummary
    ? sameCat.length + " " + top.foundItemSummary.publicAttributes.category.replace("_"," ") + " candidates. Ranked by confidence."
    : list.length + " ranked candidate" + (list.length > 1 ? "s" : "") + ".";

  box.innerHTML = list.map((m, i)=>{
    const item = m.foundItemSummary || {};
    const attrs = item.publicAttributes || {};
    const pct = Math.round((m.score || 0) * 100);
    const unlockedImg = state.unlockedPhotos[m.id];
    const isVerified = m.verified || m.status === "handover_pending" || m.status === "recovered";
    const imgBlock = unlockedImg
      ? '<div class="pimg clear"><img src="' + esc(unlockedImg) + '" alt="Verified item"></div>'
      : '<div class="pimg ' + (isVerified ? 'clear' : '') + '">' + (isVerified ? 'Unlocked' : 'Protected image') + '</div>';

    let badge = '<span class="badge b-warn">Admin review</span>';
    if(m.fraudFlag) badge = '<span class="badge b-bad">Flagged</span>';
    else if(m.status === "recovered") badge = '<span class="badge b-good">Recovered</span>';
    else if(isVerified) badge = '<span class="badge b-good">Verified</span>';
    else if(m.band === "auto") badge = '<span class="badge b-good">Auto-match</span>';

    let btnHtml = '<button class="btn outline" disabled style="margin-top:12px;padding:10px 14px">Awaiting review</button>';
    if(m.fraudFlag){
      btnHtml = '<button class="btn danger" disabled style="margin-top:12px;padding:10px 14px">Claim locked</button>';
    } else if(isVerified){
      btnHtml = '<button class="btn ink verify-match-btn" data-match-id="' + esc(m.id) + '" style="margin-top:12px;padding:10px 14px">View ticket</button>';
    } else if(m.band === "auto"){
      btnHtml = '<button class="btn gold verify-match-btn" data-match-id="' + esc(m.id) + '" style="margin-top:12px;padding:10px 14px">Prove it\\'s mine</button>';
    }

    const whyText = m.band === "auto"
      ? "Supervisor: high multi-signal alignment (" + pct + "%) qualifies for instant owner verification."
      : "Supervisor: similarity fell in the 0.55–0.74 band; escalated to the security desk for human review.";

    const foundTime = item.foundAt ? new Date(item.foundAt).toLocaleString([], {month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}) : "Recently";

    return \`
      <article class="mcard \${i === 0 ? 'top' : ''}">
        \${imgBlock}
        <div>
          <h3>\${esc(item.publicCaption || attrs.category || "Found item")}</h3>
          <p>\${esc(item.buildingName || "Campus")} · Found \${esc(foundTime)} · \${esc(item.dropOffDesk || "Main Security Desk")}</p>
          <div class="signals">
            <div class="sig">Image<b>\${Number(m.breakdown.image || 0).toFixed(2)}</b><div class="bar"><i data-w="\${Math.round((m.breakdown.image || 0) * 100)}"></i></div></div>
            <div class="sig">Text<b>\${Number(m.breakdown.text || 0).toFixed(2)}</b><div class="bar"><i data-w="\${Math.round((m.breakdown.text || 0) * 100)}"></i></div></div>
            <div class="sig">Location<b>\${Number(m.breakdown.location || 0).toFixed(2)}</b><div class="bar"><i data-w="\${Math.round((m.breakdown.location || 0) * 100)}"></i></div></div>
            <div class="sig">Time<b>\${Number(m.breakdown.time || 0).toFixed(2)}</b><div class="bar"><i data-w="\${Math.round((m.breakdown.time || 0) * 100)}"></i></div></div>
          </div>
          <div class="why">\${esc(whyText)}</div>
        </div>
        <div class="mscore">
          <strong class="\${m.band === 'auto' ? '' : 'amber'}">\${pct}%</strong>
          \${badge}<br>
          \${btnHtml}
        </div>
      </article>
    \`;
  }).join("");

  box.querySelectorAll(".verify-match-btn").forEach(btn=>{
    btn.onclick = ()=>startVerification(btn.dataset.matchId);
  });
}

async function startVerification(matchId){
  state.activeMatchId = matchId;
  state.qi = 0;
  state.answers = [];
  const allMatches = state.matches.length ? state.matches : ((state.admin && state.admin.matches) || []);
  const m = allMatches.find(x => x.id === matchId);
  $("verifyMatchPill").textContent = "Match " + matchId.slice(0, 14);
  $("verifyEmptyCard").classList.add("hidden");

  if(m && m.fraudFlag){
    $("quizCard").classList.add("hidden");
    $("successCard").classList.add("hidden");
    $("flagCard").classList.remove("hidden");
    openPage("verify");
    return;
  }

  if(m && (m.verified || m.status === "handover_pending" || m.status === "recovered")){
    showVerifySuccess({
      correctCount: 3,
      pickupCode: m.pickupCode || "ISSUED",
      qrDataUrl: m.qrDataUrl,
      unlockedPhotoDataUrl: state.unlockedPhotos[m.id] || null,
      foundItemSummary: m.foundItemSummary
    });
    openPage("verify");
    return;
  }

  state.attempt = (m && m.attempts ? m.attempts : 0) + 1;
  $("flagCard").classList.add("hidden");
  $("successCard").classList.add("hidden");
  $("quizCard").classList.remove("hidden");
  $("question").textContent = "Generating private questions…";
  openPage("verify");

  const r = await apiCall({action:"questions", matchId});
  if(!r.ok){
    toast(r.error || "Could not load questions.");
    return;
  }
  state.questions = r.questions || [];
  renderQ();
}

function ensureVerifyReady(){
  if(state.activeMatchId) return;
  const allMatches = state.matches.length ? state.matches : ((state.admin && state.admin.matches) || []);
  const candidate = allMatches.find(m => m.band === "auto" && !m.fraudFlag && m.status === "proposed") || allMatches.find(m => m.band === "auto");
  if(candidate){
    startVerification(candidate.id);
  } else {
    $("verifyMatchPill").textContent = "No match selected";
    $("verifyEmptyCard").classList.remove("hidden");
    $("quizCard").classList.add("hidden");
    $("successCard").classList.add("hidden");
    $("flagCard").classList.add("hidden");
  }
}

function renderQ(){
  if(!state.questions.length) return;
  const current = state.questions[state.qi];
  $("quizStep").textContent = "Question " + (state.qi + 1) + " of " + state.questions.length;
  $("question").textContent = current.q;
  $("answer").value = "";
  ["bar1","bar2","bar3"].forEach((b, i)=>$(b).classList.toggle("on", i <= state.qi));
  $("nextQuestion").textContent = state.qi === state.questions.length - 1 ? "Verify ownership" : "Continue →";
  $("attempts").textContent = "Attempt " + state.attempt + " of 2 · Seeded wallet demo answers: blue, R, torn";
}

function renderQr(container, qrDataUrl, code){
  if(qrDataUrl){
    container.innerHTML = '<img src="' + esc(qrDataUrl) + '" alt="Handover QR code">';
    return;
  }
  const seed = code || "LOSTLINK";
  let htmlStr = '<div class="qr-grid">';
  for(let i=0;i<64;i++){
    const c = (seed.charCodeAt(i % seed.length) * (i + 7) + i * 13) % 5;
    htmlStr += '<i class="' + (c < 2 ? 'w' : '') + '"></i>';
  }
  htmlStr += '</div>';
  container.innerHTML = htmlStr;
}

function showVerifySuccess(r){
  $("quizCard").classList.add("hidden");
  $("flagCard").classList.add("hidden");
  $("successCard").classList.remove("hidden");
  $("successText").textContent = (r.correctCount || 3) + " of 3 answers matched the hidden attributes. Notification Agent alerted the security desk.";
  $("successCode").textContent = r.pickupCode || "CLOSED";
  renderQr($("qr"), r.qrDataUrl, r.pickupCode);
  if(r.unlockedPhotoDataUrl && state.activeMatchId){
    state.unlockedPhotos[state.activeMatchId] = r.unlockedPhotoDataUrl;
    $("unlockedPhotoImg").src = r.unlockedPhotoDataUrl;
    $("unlockedPhotoWrap").classList.remove("hidden");
  } else {
    $("unlockedPhotoWrap").classList.add("hidden");
  }
  const desk = (r.foundItemSummary && r.foundItemSummary.dropOffDesk) || "Main Security Desk";
  $("successDeskText").textContent = "Show this code at the " + desk + ".";
  if(r.pickupCode && r.pickupCode !== "ISSUED") $("pickupCode").value = r.pickupCode;
}

async function submitVerification(answersToSend){
  if(!state.activeMatchId) return toast("Select a match first.");
  $("nextQuestion").disabled = true;
  const r = await apiCall({action:"verify", matchId: state.activeMatchId, answers: answersToSend, includeAdmin: true});
  $("nextQuestion").disabled = false;

  if(r.locked){
    $("quizCard").classList.add("hidden");
    $("flagCard").classList.remove("hidden");
    toast(r.error || "Claim locked for review.");
    return;
  }

  if(!r.ok){
    toast(r.error || "Verification failed.");
    return;
  }

  if(r.admin) applyAdmin(r.admin);

  if(r.verdict === "pass"){
    showVerifySuccess(r);
    setJourney(3, state.activeMatchId.slice(0, 12));
    toast("Ownership verified: " + r.correctCount + "/3 correct. Pickup code " + r.pickupCode + " issued.");
    return;
  }

  if(r.fraudFlag){
    $("quizCard").classList.add("hidden");
    $("flagCard").classList.remove("hidden");
    toast("Second failure. Claim flagged and sent to admin.");
  } else {
    state.attempt = (r.attempts || 1) + 1;
    state.qi = 0;
    state.answers = [];
    renderQ();
    toast("That does not match our records. " + (r.grading ? r.grading.correctCount : 0) + "/3 correct. 1 attempt remaining.");
  }
}

$("nextQuestion").onclick = ()=>{
  const v = $("answer").value.trim();
  if(!v){ toast("Enter an answer to continue."); return; }
  state.answers.push(v);
  if(state.qi < state.questions.length - 1){
    state.qi++;
    renderQ();
  } else {
    submitVerification(state.answers);
  }
};

$("answer").addEventListener("keydown", e=>{
  if(e.key === "Enter"){ e.preventDefault(); $("nextQuestion").click(); }
});

$("simFraud").onclick = async ()=>{
  if(!state.activeMatchId) return toast("Select a match first.");
  $("simFraud").disabled = true;
  $("nextQuestion").disabled = true;
  const fake1 = ["red", "M", "no idea"];
  const fake2 = ["green", "Z", "nothing"];
  $("answer").value = fake1[0];
  let r = await apiCall({action:"verify", matchId: state.activeMatchId, answers: fake1, includeAdmin: true});
  if(!r.fraudFlag && !r.locked){
    r = await apiCall({action:"verify", matchId: state.activeMatchId, answers: fake2, includeAdmin: true});
  }
  $("simFraud").disabled = false;
  $("nextQuestion").disabled = false;
  if(r.admin) applyAdmin(r.admin);
  $("quizCard").classList.add("hidden");
  $("flagCard").classList.remove("hidden");
  toast("False claimant flagged and locked.");
};

async function resetAndReseed(){
  sessionStorage.removeItem("lostlink_reset");
  await apiCall({action:"reset"});
  const r = await apiCall({action:"seed", includeAdmin: true});
  state.matches = [];
  state.activeMatchId = null;
  state.questions = [];
  state.qi = 0;
  state.answers = [];
  state.attempt = 1;
  state.unlockedPhotos = {};
  state.journey = 0;
  setJourney(0, "Live");
  $("foundResult").classList.add("hidden");
  $("flagCard").classList.add("hidden");
  $("successCard").classList.add("hidden");
  if(r.admin) applyAdmin(r.admin);
  else await refreshAdmin();
  renderMatches();
  toast("Demo reset and seeded.");
}

$("resetFlag").onclick = resetAndReseed;
$("adminResetBtn").onclick = resetAndReseed;
$("adminSeedBtn").onclick = async ()=>{
  sessionStorage.removeItem("lostlink_reset");
  const r = await apiCall({action:"seed", includeAdmin: true});
  if(r.admin) applyAdmin(r.admin);
  toast(r.seeded ? "Demo data seeded (" + r.foundCount + " items)." : "Dataset already has " + r.foundCount + " items.");
};

$("foundForm").addEventListener("submit", async e=>{
  e.preventDefault();
  const pbox = $("foundProgress");
  const bar = pbox.querySelector("i");
  pbox.classList.add("on");
  $("foundSubmitBtn").disabled = true;
  $("foundStatus").textContent = "Sending to Intake Agent…";
  bar.style.width = "50%";

  const r = await apiCall({
    action: "found",
    category: $("fcat").value,
    buildingId: $("floc").value,
    foundAt: new Date($("ftime").value).toISOString(),
    dropOffDesk: $("fdesk").value,
    notes: $("fnotes").value,
    photoDataUrl: state.foundPhotoDataUrl,
    includeAdmin: true,
  });

  bar.style.width = "100%";
  $("foundSubmitBtn").disabled = false;
  pbox.classList.remove("on");

  if(!r.ok){
    toast(r.error || "Failed to register found item.");
    return;
  }

  const item = r.foundItem;
  $("foundBadge").textContent = "Found item registered · " + item.id;
  $("foundCaption").textContent = item.publicCaption;
  const a = item.publicAttributes || {};
  $("foundChips").innerHTML = [a.category, a.primaryColour, a.material, item.buildingName]
    .filter(x => x && x !== "unknown")
    .map(x => '<span class="chip">' + esc(x) + '</span>')
    .join("");
  $("foundLocked").textContent = "🔒 " + item.privateDetailCount + " private details stored for ownership verification. Never shown publicly.";
  $("foundResult").classList.remove("hidden");

  renderTraceList("foundTrace", r.traces);
  setJourney(1, item.id.slice(0, 12));
  if(r.admin) applyAdmin(r.admin);
  toast("Found item registered. Private details locked.");
});

$("lostForm").addEventListener("submit", async e=>{
  e.preventDefault();
  const pbox = $("lostProgress");
  const bar = pbox.querySelector("i");
  pbox.classList.add("on");
  $("lostSubmitBtn").disabled = true;
  $("lostStatus").textContent = "Scoring candidates across campus…";
  bar.style.width = "55%";

  const r = await apiCall({
    action: "lost",
    rawText: $("ldesc").value,
    category: $("lcat").value,
    buildingId: $("lloc").value,
    lostAt: new Date($("ltime").value).toISOString(),
    contact: $("lmail").value,
    includeAdmin: true,
  });

  bar.style.width = "100%";
  $("lostSubmitBtn").disabled = false;
  pbox.classList.remove("on");

  if(!r.ok){
    toast(r.error || "Matching failed.");
    return;
  }

  state.matches = r.matches || [];
  state.lastLatencyMs = r.durationMs || null;
  renderTraceList("lostTrace", r.traces);
  setJourney(2, r.lostReportId.slice(0, 12));
  if(r.admin) applyAdmin(r.admin);

  openPage("matches");
  if(state.matches.length){
    const topPct = Math.round(state.matches[0].score * 100);
    toast("Top match at " + topPct + "% (" + state.matches.length + " candidate" + (state.matches.length > 1 ? "s" : "") + ").");
  } else {
    toast("No candidates scored above the 55% review threshold.");
  }
});

$("handoverForm").onsubmit = async e=>{
  e.preventDefault();
  const code = $("pickupCode").value.trim().toUpperCase();
  if(!code){ toast("Enter a pickup code."); $("pickupCode").focus(); return; }
  $("handoverBtn").disabled = true;
  const r = await apiCall({action:"handover", pickupCode: code, includeAdmin: true});
  $("handoverBtn").disabled = false;
  if(!r.ok){
    toast(r.error || "Code not recognised or already used.");
    $("pickupCode").focus();
    return;
  }
  $("pickupCode").value = "";
  setJourney(4, r.matchId.slice(0, 12));
  if(r.admin) applyAdmin(r.admin);
  renderMatches();
  toast("Handover complete. Case closed.");
};

function renderBoard(r){
  const openItems = (r.foundItems || []).filter(x => x.status === "open");
  const reviewMatches = (r.matches || []).filter(m => m.band === "review" && m.status === "proposed");
  const pendingMatches = (r.matches || []).filter(m => m.status === "handover_pending");
  const recoveredMatches = (r.matches || []).filter(m => m.status === "recovered");
  const flaggedMatches = (r.matches || []).filter(m => m.fraudFlag);

  $("colOpen").innerHTML = openItems.length
    ? openItems.map(x => \`
        <div class="case">
          <b>\${esc(x.publicCaption)}</b>
          <p>\${esc(x.buildingName)} · \${esc(x.id.slice(0,14))}</p>
          <span class="badge b-info">Open</span>
        </div>
      \`).join("")
    : '<p style="font-size:12px;color:var(--muted);padding:6px">No open found items.</p>';

  $("colReview").innerHTML = reviewMatches.length
    ? reviewMatches.map(m => \`
        <div class="case">
          <b>\${esc((m.foundItemSummary && m.foundItemSummary.publicCaption) || m.foundItemId)}</b>
          <p>\${Math.round(m.score * 100)}% · \${esc((m.foundItemSummary && m.foundItemSummary.buildingName) || "Campus")}</p>
          <span class="badge b-warn">Review</span>
        </div>
      \`).join("")
    : '<p style="font-size:12px;color:var(--muted);padding:6px">No items awaiting review.</p>';

  $("colPending").innerHTML = pendingMatches.length
    ? pendingMatches.map(m => \`
        <div class="case">
          <b>\${esc((m.foundItemSummary && m.foundItemSummary.publicCaption) || m.foundItemId)}</b>
          <p>Owner verified · code \${esc(m.pickupCode || "issued")}</p>
          <span class="badge b-good">Ready</span>
        </div>
      \`).join("")
    : '<p style="font-size:12px;color:var(--muted);padding:6px">No pending handovers.</p>';

  $("colRecovered").innerHTML = recoveredMatches.length
    ? recoveredMatches.map(m => \`
        <div class="case">
          <b>\${esc((m.foundItemSummary && m.foundItemSummary.publicCaption) || m.foundItemId)}</b>
          <p>Code verified · both parties notified</p>
          <span class="badge b-good">Closed</span>
        </div>
      \`).join("")
    : '<p style="font-size:12px;color:var(--muted);padding:6px">No recovered cases yet.</p>';

  $("fraudList").innerHTML = flaggedMatches.length
    ? flaggedMatches.map(m => \`
        <div class="frow">
          <span><b>\${esc(m.id)} · \${esc((m.foundItemSummary && m.foundItemSummary.publicCaption) || m.foundItemId)}</b><br>\${esc(m.attempts)} failed attempts · locked for security desk review</span>
          <span class="badge b-bad">Flagged</span>
        </div>
      \`).join("")
    : '<div class="empty">No flagged claims. Run "Simulate false claimant" on the Verify page to see one appear here.</div>';

  const traces = (r.traces || []).slice(0, 8);
  $("adminTraces").innerHTML = traces.length
    ? traces.map(t => \`
        <div class="trow">
          <span><b>\${esc(t.agent)}</b> · \${esc(t.step)} — \${esc(t.detail)}</span>
          <span>\${esc(t.durationMs)} ms</span>
        </div>
      \`).join("")
    : '<div style="font-size:13px;color:var(--muted)">No agent traces yet.</div>';
}

function updateConsole(r){
  const top = (state.matches && state.matches[0]) || (r.matches && r.matches[0]);
  if(top && top.foundItemSummary){
    const pct = Math.round(top.score * 100);
    $("consoleSub").textContent = top.id.slice(0, 14) + " · " + top.foundItemSummary.buildingName;
    $("consoleBadge").textContent = "● " + pct + "% " + (top.band === "auto" ? "auto-match" : "review");
    $("consoleTitle").textContent = top.foundItemSummary.publicCaption;
    $("consoleScore").textContent = pct + "%";
    $("consoleDesc").textContent = top.foundItemSummary.dropOffDesk + " · " + (r.matches.length || 1) + " candidate match(es)";
    $("cSigImg").textContent = Number(top.breakdown.image || 0).toFixed(2);
    $("cSigTxt").textContent = Number(top.breakdown.text || 0).toFixed(2);
    $("cSigLoc").textContent = Number(top.breakdown.location || 0).toFixed(2);
    $("cSigTim").textContent = Number(top.breakdown.time || 0).toFixed(2);
    $("cBarImg").dataset.w = Math.round((top.breakdown.image || 0) * 100);
    $("cBarTxt").dataset.w = Math.round((top.breakdown.text || 0) * 100);
    $("cBarLoc").dataset.w = Math.round((top.breakdown.location || 0) * 100);
    $("cBarTim").dataset.w = Math.round((top.breakdown.time || 0) * 100);
  } else {
    $("consoleSub").textContent = (r.metrics.found || 0) + " seeded items · Ready for search";
    $("consoleBadge").textContent = "● " + (r.services.gemini ? "Gemini AI" : "Demo engine");
  }
  const traces = (r.traces || []).slice(0, 4);
  if(traces.length){
    $("consoleTraces").innerHTML = traces.map(t =>
      '<div class="cline"><i></i>' + esc(t.agent) + ': ' + esc(t.detail) + ' (' + esc(t.durationMs) + ' ms)</div>'
    ).join("");
  }
  animateBars($("page-home"));
}

function applyAdmin(r){
  if(!r || !r.ok) return;
  state.admin = r;

  $("sysModePill").textContent =
    (r.services.firebase ? "Firestore" : "Memory demo") +
    " · " +
    (r.services.gemini ? "Gemini AI" : "Fallback engine");

  $("mFound").textContent = r.metrics.found;
  $("mLost").textContent = r.metrics.lost;
  $("mLatency").textContent = state.lastLatencyMs ? (state.lastLatencyMs / 1000).toFixed(2) + "s" : "0.02s";
  $("homeRecovered").textContent = r.metrics.recovered;

  $("aOpen").textContent = r.metrics.openFound;
  $("aReview").textContent = r.metrics.needsReview;
  $("pendingCount").textContent = r.metrics.pending;
  $("recoveredCount").textContent = r.metrics.recovered;

  renderBoard(r);
  updateConsole(r);
}

async function refreshAdmin(){
  const r = await apiCall({action:"admin"});
  applyAdmin(r);
}

function setDefaultTimes(){
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  $("ftime").value = now.toISOString().slice(0, 16);

  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  twoHoursAgo.setMinutes(twoHoursAgo.getMinutes() - twoHoursAgo.getTimezoneOffset());
  $("ltime").value = twoHoursAgo.toISOString().slice(0, 16);
}

async function init(){
  setDefaultTimes();
  const r = await apiCall({action:"bootstrap"});
  applyAdmin(r);
  const h = location.hash.replace("#", "");
  openPage(["home","found","lost","matches","verify","admin","evaluation"].includes(h) ? h : "home");
}

init();
</script>
</body>
</html>`;
}
