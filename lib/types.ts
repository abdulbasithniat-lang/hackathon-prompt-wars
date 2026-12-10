export type Category =
  | "id_card"
  | "phone"
  | "wallet"
  | "earbuds"
  | "bottle"
  | "book"
  | "keys"
  | "bag"
  | "other";

export type MatchBand = "auto" | "review" | "ignored";

export type AgentName =
  | "intake"
  | "matching"
  | "verification"
  | "notification"
  | "recovery"
  | "supervisor";

export type FoundStatus = "open" | "matched" | "handover_pending" | "recovered";
export type LostStatus = "open" | "matched" | "recovered" | "closed";
export type MatchStatus =
  | "proposed"
  | "verified"
  | "handover_pending"
  | "recovered"
  | "rejected";

export interface CampusBuilding {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface PublicAttributes {
  category: Category;
  primaryColour: string;
  material: string;
  brandGuess: string;
}

export interface PrivateAttribute {
  key: string;
  value: string;
  confidence: number;
}

export interface FoundItem {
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

export interface FoundItemSummary {
  id: string;
  publicCaption: string;
  publicAttributes: PublicAttributes;
  buildingId: string;
  buildingName: string;
  foundAt: string;
  dropOffDesk: string;
  status: FoundStatus;
  hasPhoto: boolean;
  privateDetailCount: number;
  createdAt: string;
}

export interface LostReport {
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

export interface MatchBreakdown {
  image: number;
  text: number;
  location: number;
  time: number;
}

export interface VerificationQuestion {
  q: string;
  expected: string;
  acceptable: string[];
}

export interface MatchRecord {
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

export interface AgentTrace {
  id: string;
  caseId: string;
  agent: AgentName;
  step: string;
  detail: string;
  durationMs: number;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  toUid: string;
  title: string;
  body: string;
  matchId: string;
  read: boolean;
  createdAt: string;
}

export interface ImagePayload {
  mimeType: string;
  data: string;
  dataUrl: string;
}

export interface ClientMatch extends Omit<MatchRecord, "questions"> {
  foundItemSummary: FoundItemSummary | null;
  lostReportSummary?: {
    id: string;
    rawText: string;
    buildingName: string;
    lostAt: string;
    contact: string;
  } | null;
}

export interface AdminSnapshot {
  ok: true;
  mode: "firebase" | "file-persisted";
  services: {
    firebase: boolean;
    gemini: boolean;
    maps: boolean;
  };
  metrics: {
    found: number;
    lost: number;
    matches: number;
    openFound: number;
    needsReview: number;
    pending: number;
    recovered: number;
    fraud: number;
  };
  foundItems: FoundItemSummary[];
  matches: ClientMatch[];
  traces: AgentTrace[];
  notifications: NotificationRecord[];
}

export const ALLOWED_CATEGORIES: readonly Category[] = [
  "id_card",
  "phone",
  "wallet",
  "earbuds",
  "bottle",
  "book",
  "keys",
  "bag",
  "other",
];

export const CAMPUS_BUILDINGS: readonly CampusBuilding[] = [
  { id: "lib", name: "Library", lat: 12.9721, lng: 77.5951 },
  { id: "can", name: "Canteen", lat: 12.9728, lng: 77.5962 },
  { id: "hosA", name: "Hostel A", lat: 12.974, lng: 77.5975 },
  { id: "hosB", name: "Hostel B", lat: 12.9744, lng: 77.5983 },
  { id: "gate", name: "Main Gate", lat: 12.9712, lng: 77.594 },
  { id: "aud", name: "Auditorium", lat: 12.9733, lng: 77.5948 },
  { id: "sports", name: "Sports Complex", lat: 12.975, lng: 77.599 },
  { id: "cs", name: "CS Block", lat: 12.9726, lng: 77.5935 },
];

const buildingByKey = new Map<string, CampusBuilding>();
for (const b of CAMPUS_BUILDINGS) {
  buildingByKey.set(b.id.toLowerCase(), b);
  buildingByKey.set(b.name.toLowerCase(), b);
}

/** Resolve a campus building by ID or display name, defaulting to Library. */
export function getBuilding(idOrName: unknown): CampusBuilding {
  const key = String(idOrName || "lib").trim().toLowerCase();
  return buildingByKey.get(key) ?? CAMPUS_BUILDINGS[0];
}
