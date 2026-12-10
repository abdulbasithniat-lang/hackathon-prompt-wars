import { randomUUID } from "node:crypto";
import type {
  CampusLocation,
  Category,
  PrivateDetail,
  VisualAttributes
} from "../types.js";
import {
  COLOR_WORDS,
  buildTitle,
  cleanText,
  detectCategory,
  inferVisual,
  normalizeColor,
  uniqueStrings
} from "../lib/visual.js";
import type { Logger } from "../lib/logger.js";
import { normalizeAnswer } from "./verification.js";
import type {
  VisionAnalysis,
  VisionAnalyzer,
  VisionPrivateDetailCandidate
} from "./vision.js";

export interface FoundIntakeInput {
  category?: Category;
  location: CampusLocation;
  foundAt: string;
  dropOffDesk: string;
  notes: string;
  hasImage: boolean;
  image?: { base64: string; mime: string };
  title?: string;
}

export interface FoundIntakeResult {
  category: Category;
  title: string;
  publicTraits: string[];
  privateDetails: PrivateDetail[];
  visual: VisualAttributes;
  warnings: string[];
  model: "gemini" | "heuristic";
}

export interface LostIntakeInput {
  description: string;
  category?: Category;
  hasImage: boolean;
  image?: { base64: string; mime: string };
  locationName: string;
}

export interface LostIntakeResult {
  category: Category;
  visual: VisualAttributes;
  warnings: string[];
  model: "gemini" | "heuristic";
}

type DetailCandidate = VisionPrivateDetailCandidate & {
  source: PrivateDetail["source"];
};

const COLOR_ALTERNATION = COLOR_WORDS.join("|");
const STICKER_BEFORE = new RegExp(
  `\\b(${COLOR_ALTERNATION})\\b\\s+sticker\\b`,
  "i"
);
const STICKER_AFTER = new RegExp(
  `\\bsticker\\b[^.]{0,25}?\\b(${COLOR_ALTERNATION})\\b`,
  "i"
);

const COLOR_ALIASES: Record<string, string[]> = {
  blue: ["navy", "dark blue"],
  navy: ["blue", "dark blue"],
  grey: ["gray"],
  red: ["maroon"],
  white: ["cream"],
  black: ["dark"],
  brown: ["tan"]
};

const DAMAGE_ALIASES: Record<string, string[]> = {
  torn: ["tear", "ripped", "corner torn"],
  tear: ["torn", "ripped"],
  ripped: ["torn", "tear"],
  cracked: ["crack"],
  crack: ["cracked"],
  scratched: ["scratch"],
  scratch: ["scratched"],
  dented: ["dent"],
  dent: ["dented"],
  stained: ["stain"],
  stain: ["stained"],
  broken: ["break"]
};

const SENSITIVE_TRAIT =
  /\b(sticker|initial|initials|engrav\w*|torn|tear|ripped|scratch\w*|dent\w*|stain\w*|crack\w*|damage|inside|content\w*)\b/i;

function colourAliases(color: string): string[] {
  return COLOR_ALIASES[normalizeColor(color)] ?? [];
}

function damageAliases(damage: string): string[] {
  return DAMAGE_ALIASES[damage.toLowerCase()] ?? [];
}

/**
 * Extracts owner-only details from free text. This is deliberately
 * conservative: a detail is only useful if it is concrete and short.
 */
export function extractHeuristicDetails(
  notes: string,
  category: Category
): DetailCandidate[] {
  const details: DetailCandidate[] = [];
  const add = (
    prompt: string,
    answer: string,
    aliases: string[] = []
  ): void => {
    details.push({
      prompt,
      answer,
      aliases,
      source: "heuristic"
    });
  };

  const stickerColor =
    notes.match(STICKER_BEFORE)?.[1] ?? notes.match(STICKER_AFTER)?.[1];
  if (stickerColor) {
    const color = normalizeColor(stickerColor);
    add(
      "What colour is the sticker inside the item?",
      color,
      colourAliases(color)
    );
  }

  const initial =
    notes.match(
      /\binitials?\s*(?:are|is|:)?\s*(?!on\b|is\b|are\b|an?\b)([A-Za-z])\b/i
    )?.[1] ??
    notes.match(
      /\b(?:name|surname)\s+(?:begins|starts)\s+with\s+([A-Za-z])\b/i
    )?.[1];
  if (initial) {
    add(
      "What is the first letter of the name written on the item?",
      initial.toUpperCase()
    );
  }

  const damage = notes.match(
    /\b(torn|tear|ripped|cracked|crack|scratched|scratch|dented|dent|stained|stain|broken)\b/i
  )?.[1];
  if (damage) {
    add(
      "What damage is visible on the item?",
      damage.toLowerCase(),
      damageAliases(damage)
    );
  }

  if (category === "Wallet" || category === "Bag") {
    const card = notes.match(
      /\b(college|student|library)\s+(?:id|card)\b/i
    )?.[0];
    if (card) {
      add("Which card is inside the item?", cleanText(card, 60));
    }
  }

  const contents = notes.match(
    /\b(?:contains?|inside\s+(?:is|are)|with)\s+(?:a|an|my|the)?\s*([a-z0-9][a-z0-9\s]{2,40}?)(?=[.,;]|$)/i
  )?.[1];
  if (contents && !/\b(sticker|initial|torn|tear|damage)\b/i.test(contents)) {
    add("What is inside the item?", cleanText(contents, 80));
  }

  const engraving = notes.match(
    /\bengrav(?:ed|ing)\s+(?:with\s+)?["']?([A-Za-z0-9 ]{2,24})/i
  )?.[1];
  if (engraving) {
    add("What is engraved on the item?", cleanText(engraving, 60));
  }

  if (/\bzip(?:per)?\s+pocket\b/i.test(notes)) {
    add("Does the item have a zip pocket?", "yes", ["y"]);
  }

  const seenPrompts = new Set<string>();
  const seenAnswers = new Set<string>();
  const unique: DetailCandidate[] = [];
  for (const detail of details) {
    const prompt = cleanText(detail.prompt, 160);
    const answer = cleanText(detail.answer, 100);
    if (prompt.length < 5 || answer.length < 1) continue;
    const promptKey = normalizeAnswer(prompt);
    const answerKey = normalizeAnswer(answer);
    if (seenPrompts.has(promptKey)) continue;
    if (answerKey.length >= 3 && seenAnswers.has(answerKey)) continue;
    seenPrompts.add(promptKey);
    seenAnswers.add(answerKey);
    unique.push({
      ...detail,
      prompt,
      answer,
      aliases: uniqueStrings(
        detail.aliases.map((alias) => cleanText(alias, 100))
      )
    });
  }

  return unique.slice(0, 5);
}

function mergeVisual(
  primary?: VisualAttributes,
  secondary?: VisualAttributes
): VisualAttributes {
  const shape = primary?.shape ?? secondary?.shape;
  return {
    colors: uniqueStrings(
      [...(primary?.colors ?? []), ...(secondary?.colors ?? [])].map(
        normalizeColor
      )
    ).slice(0, 8),
    materials: uniqueStrings(
      [...(primary?.materials ?? []), ...(secondary?.materials ?? [])].map(
        (material) => material.toLowerCase()
      )
    ).slice(0, 8),
    ...(shape ? { shape } : {}),
    features: uniqueStrings(
      [...(primary?.features ?? []), ...(secondary?.features ?? [])].map(
        (feature) => feature.toLowerCase()
      )
    ).slice(0, 12)
  };
}

function toPrivateDetails(candidates: DetailCandidate[]): PrivateDetail[] {
  const seenPrompts = new Set<string>();
  const seenAnswers = new Set<string>();
  const details: PrivateDetail[] = [];

  for (const candidate of candidates) {
    const prompt = cleanText(candidate.prompt, 160);
    const answer = cleanText(candidate.answer, 100);
    if (prompt.length < 5 || answer.length < 1) continue;

    const promptKey = normalizeAnswer(prompt);
    const answerKey = normalizeAnswer(answer);
    if (seenPrompts.has(promptKey)) continue;
    if (answerKey.length >= 3 && seenAnswers.has(answerKey)) continue;

    seenPrompts.add(promptKey);
    seenAnswers.add(answerKey);
    details.push({
      id: `pd-${randomUUID()}`,
      prompt,
      answer,
      aliases: uniqueStrings(
        candidate.aliases.map((alias) => cleanText(alias, 100))
      ).slice(0, 8),
      source: candidate.source
    });
  }

  return details.slice(0, 5);
}

function publicTraitsFor(
  category: Category,
  visual: VisualAttributes
): string[] {
  const categoryTrait =
    category === "Other"
      ? []
      : [category === "ID card" ? "ID card" : category.toLowerCase()];
  return uniqueStrings(
    [
      ...categoryTrait,
      ...visual.colors,
      ...visual.materials,
      ...visual.features
    ]
      .map((trait) => cleanText(trait, 40))
      .filter(Boolean)
  );
}

/**
 * Removes sensitive traits and any trait that repeats a private answer.
 * This is the public/private split the product promise depends on.
 */
export function sanitisePublicTraits(
  traits: string[],
  details: PrivateDetail[]
): string[] {
  const secrets = details
    .flatMap((detail) => [detail.answer, ...detail.aliases])
    .map(normalizeAnswer)
    .filter((secret) => secret.length >= 2);

  return uniqueStrings(
    traits
      .map((trait) => cleanText(trait, 40))
      .filter((trait) => {
        if (!trait) return false;
        if (SENSITIVE_TRAIT.test(trait)) return false;
        const normalised = normalizeAnswer(trait);
        // Remove exact matches for short secrets (e.g. the colour "blue")
        // and substring matches for longer secrets (e.g. "college id card").
        if (secrets.some((secret) => normalised === secret)) return false;
        return !secrets.some(
          (secret) => secret.length >= 5 && normalised.includes(secret)
        );
      })
  ).slice(0, 8);
}

export class IntakeAgent {
  constructor(
    private readonly vision: VisionAnalyzer,
    private readonly logger: Logger
  ) {}

  async analyzeFound(input: FoundIntakeInput): Promise<FoundIntakeResult> {
    let analysis: VisionAnalysis | null = null;
    let geminiFailed = false;

    if (input.image && this.vision.available) {
      try {
        analysis = await this.vision.analyze({
          base64: input.image.base64,
          mime: input.image.mime,
          notes: input.notes,
          categoryHint: input.category,
          locationName: input.location.name
        });
      } catch (error) {
        geminiFailed = true;
        this.logger.warn("Vision analysis failed; using heuristics", {
          reason: error instanceof Error ? error.message : "unknown"
        });
      }
    }

    const heuristicVisual = inferVisual(input.notes);
    const heuristicCategory = detectCategory(input.notes);
    const heuristicDetails = extractHeuristicDetails(
      input.notes,
      input.category ?? heuristicCategory
    );

    const category = input.category ?? analysis?.category ?? heuristicCategory;
    const visual = mergeVisual(analysis?.visual, heuristicVisual);
    const privateDetails = toPrivateDetails([
      ...(analysis?.privateDetails ?? []).map((detail) => ({
        ...detail,
        source: "gemini" as const
      })),
      ...heuristicDetails
    ]);

    const publicTraits = sanitisePublicTraits(
      [...(analysis?.publicTraits ?? []), ...publicTraitsFor(category, visual)],
      privateDetails
    );

    const title =
      cleanText(input.title ?? analysis?.title ?? "", 80) ||
      buildTitle(category, visual) ||
      `${category} found at ${input.location.name}`;

    const warnings = uniqueStrings([
      ...(geminiFailed
        ? ["Photo analysis fell back to the offline extractor."]
        : []),
      ...(!input.hasImage
        ? ["No photo supplied; matching relies on text, location and time."]
        : []),
      ...(input.category === undefined && category === "Other"
        ? ["Category could not be determined; manual check required."]
        : []),
      ...(privateDetails.length < 3
        ? ["Fewer than three private details; manual verification required."]
        : [])
    ]);

    return {
      category,
      title,
      publicTraits,
      privateDetails,
      visual,
      warnings,
      model: analysis ? "gemini" : "heuristic"
    };
  }

  async analyzeLost(input: LostIntakeInput): Promise<LostIntakeResult> {
    const heuristicVisual = inferVisual(input.description);
    let category = input.category ?? detectCategory(input.description);
    let visual = heuristicVisual;
    let analysis: VisionAnalysis | null = null;
    let geminiFailed = false;

    if (input.image && this.vision.available) {
      try {
        analysis = await this.vision.analyze({
          base64: input.image.base64,
          mime: input.image.mime,
          notes: input.description,
          categoryHint: input.category,
          locationName: input.locationName
        });
      } catch (error) {
        geminiFailed = true;
        this.logger.warn("Vision analysis failed for lost report", {
          reason: error instanceof Error ? error.message : "unknown"
        });
      }
    }

    if (analysis) {
      category = input.category ?? analysis.category ?? category;
      visual = mergeVisual(analysis.visual, heuristicVisual);
    }

    const warnings = uniqueStrings([
      ...(geminiFailed
        ? ["Photo analysis fell back to the offline extractor."]
        : []),
      ...(!input.hasImage
        ? [
            "No photo supplied; image weight shifted to text, location and time."
          ]
        : [])
    ]);

    return {
      category,
      visual,
      warnings,
      model: analysis ? "gemini" : "heuristic"
    };
  }
}
