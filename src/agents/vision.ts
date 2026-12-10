import { z } from "zod";
import type { Category, VisualAttributes } from "../types.js";
import {
  cleanText,
  detectCategory,
  normalizeColor,
  uniqueStrings
} from "../lib/visual.js";
import type { Logger } from "../lib/logger.js";

export interface VisionPrivateDetailCandidate {
  prompt: string;
  answer: string;
  aliases: string[];
}

export interface VisionAnalysis {
  title?: string;
  category?: Category;
  publicTraits: string[];
  visual: VisualAttributes;
  privateDetails: VisionPrivateDetailCandidate[];
}

export interface VisionInput {
  base64: string;
  mime: string;
  notes: string;
  categoryHint?: Category;
  locationName: string;
}

export interface VisionAnalyzer {
  readonly available: boolean;
  readonly model: string;
  analyze(input: VisionInput): Promise<VisionAnalysis>;
}

const VisualSchema = z
  .object({
    colors: z.array(z.string().max(40)).max(10).optional(),
    materials: z.array(z.string().max(40)).max(10).optional(),
    shape: z.string().max(60).optional(),
    features: z.array(z.string().max(60)).max(15).optional()
  })
  .optional();

const PrivateDetailSchema = z.object({
  prompt: z.string().max(200).optional(),
  answer: z.string().max(120).optional(),
  aliases: z.array(z.string().max(120)).max(10).optional()
});

const VisionAnalysisSchema = z.object({
  title: z.string().max(140).optional(),
  category: z.string().max(40).optional(),
  publicTraits: z.array(z.string().max(80)).max(15).optional(),
  visual: VisualSchema,
  privateDetails: z.array(PrivateDetailSchema).max(6).optional()
});

const GEMINI_PROMPT = `You are the Intake Agent for a campus lost-and-found service.

Analyse the item photo together with the finder's notes. Return ONLY a JSON object:
{
  "title": "short item title",
  "category": "Wallet | Phone | ID card | Earbuds | Keys | Bag | Other",
  "publicTraits": ["safe public traits"],
  "visual": { "colors": [], "materials": [], "shape": "", "features": [] },
  "privateDetails": [
    { "prompt": "owner-only question", "answer": "short answer", "aliases": [] }
  ]
}

Rules:
- publicTraits must be safe to display publicly. Never include sticker colour, initials, engraving, damage, contents or anything only the owner would know.
- privateDetails must contain 3 to 5 questions whose answers are visible in the photo or notes but must stay hidden. Good examples: sticker colour, first initial, damage, contents, engraving.
- Do not invent details that are not visible or stated.
- Keep every string under 80 characters.
- Answers must be short (one to three words).`;

function stripCodeFence(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return fenced?.[1] ?? text;
}

function extractJson(text: string): unknown {
  const cleaned = stripCodeFence(text).trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Gemini response did not contain JSON");
  }
}

function normaliseVisual(
  visual: z.infer<typeof VisualSchema>
): VisualAttributes {
  const colors = uniqueStrings(
    (visual?.colors ?? [])
      .map((color) => cleanText(color, 30))
      .filter(Boolean)
      .map(normalizeColor)
  ).slice(0, 6);
  const materials = uniqueStrings(
    (visual?.materials ?? [])
      .map((material) => cleanText(material, 30).toLowerCase())
      .filter(Boolean)
  ).slice(0, 6);
  const features = uniqueStrings(
    (visual?.features ?? [])
      .map((feature) => cleanText(feature, 40).toLowerCase())
      .filter(Boolean)
  ).slice(0, 10);
  const shape = visual?.shape ? cleanText(visual.shape, 40) : undefined;
  return {
    colors,
    materials,
    ...(shape ? { shape } : {}),
    features
  };
}

function normaliseAnalysis(
  raw: z.infer<typeof VisionAnalysisSchema>
): VisionAnalysis {
  const publicTraits = uniqueStrings(
    (raw.publicTraits ?? [])
      .map((trait) => cleanText(trait, 40))
      .filter((trait) => trait.length > 0)
  ).slice(0, 10);

  const privateDetails = (raw.privateDetails ?? [])
    .map((detail) => ({
      prompt: cleanText(detail.prompt ?? "", 160),
      answer: cleanText(detail.answer ?? "", 100),
      aliases: uniqueStrings(
        (detail.aliases ?? []).map((alias) => cleanText(alias, 100))
      ).slice(0, 8)
    }))
    .filter((detail) => detail.prompt.length >= 5 && detail.answer.length >= 1)
    .slice(0, 5);

  const category = raw.category ? detectCategory(raw.category) : undefined;

  return {
    ...(raw.title ? { title: cleanText(raw.title, 80) } : {}),
    ...(category ? { category } : {}),
    publicTraits,
    visual: normaliseVisual(raw.visual),
    privateDetails
  };
}

export class OfflineVisionAnalyzer implements VisionAnalyzer {
  readonly available = false;
  readonly model = "offline-heuristics";

  async analyze(): Promise<VisionAnalysis> {
    throw new Error("Vision model is not configured");
  }
}

export class GeminiVisionAnalyzer implements VisionAnalyzer {
  readonly available = true;
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model: string,
    private readonly logger: Logger
  ) {
    this.model = model;
  }

  async analyze(input: VisionInput): Promise<VisionAnalysis> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const text = await this.request(input);
        const raw = VisionAnalysisSchema.parse(extractJson(text));
        return normaliseAnalysis(raw);
      } catch (error) {
        lastError = error;
        this.logger.warn("Gemini vision attempt failed", {
          attempt,
          reason: error instanceof Error ? error.message : "unknown"
        });
        if (attempt === 1) {
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("Gemini vision failed");
  }

  private async request(input: VisionInput): Promise<string> {
    const context = [
      `Finder notes: ${input.notes}`,
      input.categoryHint ? `Category hint: ${input.categoryHint}` : "",
      `Location: ${input.locationName}`
    ]
      .filter(Boolean)
      .join("\n");

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": this.apiKey
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: `${GEMINI_PROMPT}\n\n${context}` },
                {
                  inlineData: {
                    mimeType: input.mime,
                    data: input.base64
                  }
                }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 1200,
            responseMimeType: "application/json"
          }
        }),
        signal: AbortSignal.timeout(9_000)
      }
    );

    if (!response.ok) {
      // Do not include the response body: it can echo request context.
      throw new Error(`Gemini HTTP ${response.status}`);
    }

    const body = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const text = (body.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("")
      .trim();

    if (!text) throw new Error("Gemini returned an empty response");
    return text;
  }
}

export function createVisionAnalyzer(
  apiKey: string | null,
  model: string,
  logger: Logger
): VisionAnalyzer {
  if (!apiKey) return new OfflineVisionAnalyzer();
  return new GeminiVisionAnalyzer(apiKey, model, logger);
}
