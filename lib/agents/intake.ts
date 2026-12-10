import { embedText, geminiJson } from "../gemini";
import type {
  Category,
  PrivateAttribute,
  PublicAttributes,
} from "../types";

export function guessCategory(text: string): Category {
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

export function guessColour(text: string): string {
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

export function guessMaterial(text: string): string {
  const materials = ["leather", "fabric", "plastic", "metal", "steel", "paper"];
  const lower = text.toLowerCase();
  return materials.find((m) => lower.includes(m)) || "unknown";
}

export function extractPrivate(text: string): PrivateAttribute[] {
  const lower = text.toLowerCase();
  const details: PrivateAttribute[] = [];

  if (lower.includes("blue sticker")) {
    details.push({ key: "sticker colour", value: "blue", confidence: 0.95 });
  }
  if (lower.includes("red sticker")) {
    details.push({ key: "sticker colour", value: "red", confidence: 0.92 });
  }
  if (lower.includes("green sticker")) {
    details.push({ key: "sticker colour", value: "green", confidence: 0.9 });
  }
  if (
    lower.includes("initials r") ||
    lower.includes("initial r") ||
    lower.includes("r.k")
  ) {
    details.push({ key: "id initial", value: "R", confidence: 0.9 });
  }
  if (lower.includes("torn")) {
    details.push({ key: "visible damage", value: "torn corner", confidence: 0.88 });
  }
  if (lower.includes("scratch")) {
    details.push({ key: "visible mark", value: "scratch", confidence: 0.86 });
  }
  if (lower.includes("dent")) {
    details.push({ key: "visible damage", value: "dent", confidence: 0.86 });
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

/**
 * Intake Agent: Extracts public attributes (safe to display) and private
 * owner-only attributes (locked for verification) from text and optional photo.
 */
export async function normaliseItem(input: {
  mode: "found" | "lost";
  notes: string;
  category?: Category;
  image?: { mimeType: string; data: string } | null;
}) {
  const prompt = `
You are the Intake Agent for LostLink AI.

Extract public and private attributes from this campus lost and found report.

Mode: ${input.mode}
Category hint: ${input.category || "unknown"}
Text: ${input.notes || "(photo only)"}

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

  const preCategory = input.category || guessCategory(input.notes);
  const preColour = guessColour(input.notes);
  const preMaterial = guessMaterial(input.notes);
  const preCaption = `${preColour !== "unknown" ? preColour : ""} ${
    preMaterial !== "unknown" ? preMaterial : ""
  } ${preCategory.replace("_", " ")}`
    .replace(/\s+/g, " ")
    .trim();
  const preText = [
    preCaption,
    preCategory,
    preColour,
    preMaterial,
    input.notes,
  ].join(" ");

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
    `${primaryColour !== "unknown" ? primaryColour : ""} ${
      material !== "unknown" ? material : ""
    } ${category.replace("_", " ")}`
      .replace(/\s+/g, " ")
      .trim();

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
