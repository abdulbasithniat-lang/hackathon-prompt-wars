import type { Category, VisualAttributes } from "../types.js";

export const COLOR_WORDS = [
  "black",
  "white",
  "blue",
  "navy",
  "red",
  "green",
  "grey",
  "gray",
  "brown",
  "silver",
  "gold",
  "pink",
  "purple",
  "orange",
  "yellow",
  "beige",
  "clear",
  "transparent"
] as const;

export const MATERIAL_WORDS = [
  "leather",
  "fabric",
  "metal",
  "plastic",
  "steel",
  "denim",
  "canvas",
  "glass",
  "silicone",
  "wood",
  "rubber",
  "aluminium",
  "aluminum"
] as const;

const PUBLIC_FEATURE_PATTERNS: Array<[string, RegExp]> = [
  ["bifold", /\bbifold\b/],
  ["trifold", /\btrifold\b/],
  ["zip", /\bzip(?:per|pered)?\b/],
  ["strap", /\bstraps?\b/],
  ["logo", /\blogo\b/],
  ["keychain", /\bkey\s?chain\b/],
  ["lanyard", /\blanyard\b/],
  ["hard case", /\bhard\s+case\b/],
  ["soft case", /\bsoft\s+case\b/],
  ["wireless", /\bwireless\b/],
  ["wired", /\bwired\b/],
  ["card slot", /\bcard\s+slots?\b/],
  ["handle", /\bhandles?\b/],
  ["lid", /\blid\b/],
  ["pocket", /\bpockets?\b/]
];

export function uniqueStrings(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

export function normalizeColor(value: string): string {
  const lower = value.toLowerCase();
  return lower === "gray" ? "grey" : lower;
}

/** Removes control characters / angle brackets from model output, then caps length. */
export function cleanText(value: string, maxLength = 200): string {
  return (
    value
      // eslint-disable-next-line no-control-regex -- intentionally strips control characters
      .replace(/[\u0000-\u001f\u007f\u200b-\u200d\ufeff]/g, " ")
      .replace(/[<>]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxLength)
  );
}

export function inferVisual(text: string): VisualAttributes {
  const lower = text.toLowerCase();

  const colors = uniqueStrings(
    COLOR_WORDS.filter((color) =>
      new RegExp(`\\b${color}\\b`, "i").test(lower)
    ).map(normalizeColor)
  );

  const materials = uniqueStrings(
    MATERIAL_WORDS.filter((material) =>
      new RegExp(`\\b${material}\\b`, "i").test(lower)
    ).map((material) => (material === "aluminum" ? "aluminium" : material))
  );

  const features = PUBLIC_FEATURE_PATTERNS.filter(([, pattern]) =>
    pattern.test(lower)
  ).map(([feature]) => feature);

  return {
    colors,
    materials,
    features
  };
}

const CATEGORY_PATTERNS: Array<[Category, RegExp]> = [
  ["Wallet", /\bwallet\b|\bpurse\b|\bbifold\b/],
  ["Phone", /\bphone\b|\biphone\b|\bandroid\b|\bmobile\b/],
  [
    "ID card",
    /\bid\s*card\b|\bidentity\s*card\b|\bstudent\s*card\b|\bcollege\s*id\b/
  ],
  ["Earbuds", /\bearbuds?\b|\bairpods?\b|\bbuds\b|\bearphones?\b/],
  ["Keys", /\bkeys?\b|\bkeyring\b|\bkey\s?chain\b/],
  ["Bag", /\bbag\b|\bbackpack\b|\brucksack\b|\bhandbag\b|\bsatchel\b/]
];

export function detectCategory(text: string): Category {
  const lower = text.toLowerCase();
  for (const [category, pattern] of CATEGORY_PATTERNS) {
    if (pattern.test(lower)) return category;
  }
  return "Other";
}

export function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function buildTitle(
  category: Category,
  visual: VisualAttributes
): string {
  const color = visual.colors[0] ? capitalize(visual.colors[0]) : "";
  const material = visual.materials[0] ?? "";
  const categoryLabel =
    category === "ID card" ? "ID card" : category.toLowerCase();
  return cleanText(
    [color, material, categoryLabel].filter(Boolean).join(" "),
    80
  );
}
