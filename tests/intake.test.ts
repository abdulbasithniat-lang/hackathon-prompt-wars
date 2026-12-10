import { describe, expect, it } from "vitest";
import {
  IntakeAgent,
  extractHeuristicDetails,
  sanitisePublicTraits
} from "../src/agents/intake.js";
import { OfflineVisionAnalyzer } from "../src/agents/vision.js";
import { silentLogger } from "../src/lib/logger.js";
import { CAMPUS_LOCATIONS } from "../src/lib/campus.js";
import type { PrivateDetail } from "../src/types.js";

const notes =
  "Black leather bifold wallet found in the Library. Blue sticker inside, college ID, initials R, right corner torn.";

function detail(
  id: string,
  prompt: string,
  answer: string,
  aliases: string[] = []
): PrivateDetail {
  return { id, prompt, answer, aliases, source: "seed" };
}

describe("heuristic detail extraction", () => {
  it("extracts sticker colour, initials, damage and contents", () => {
    const details = extractHeuristicDetails(notes, "Wallet");
    const answers = details.map((entry) => entry.answer.toLowerCase());

    expect(answers).toContain("blue");
    expect(answers).toContain("r");
    expect(answers).toContain("torn");
  });

  it("does not duplicate prompts", () => {
    const details = extractHeuristicDetails(notes, "Wallet");
    const prompts = details.map((entry) => entry.prompt);
    expect(new Set(prompts).size).toBe(prompts.length);
  });
});

describe("public/private split", () => {
  it("removes sensitive traits and exact short secrets", () => {
    const details = [
      detail("d1", "sticker?", "blue", ["navy"]),
      detail("d2", "initial?", "r"),
      detail("d3", "damage?", "torn"),
      detail("d4", "card?", "college ID")
    ];

    const traits = sanitisePublicTraits(
      [
        "wallet",
        "black",
        "blue",
        "navy",
        "sticker blue",
        "torn",
        "college ID card"
      ],
      details
    );

    expect(traits).toContain("wallet");
    expect(traits).toContain("black");
    expect(traits).not.toContain("blue");
    expect(traits).not.toContain("navy");
    expect(traits).not.toContain("sticker blue");
    expect(traits).not.toContain("torn");
    expect(traits).not.toContain("college ID card");
  });

  it("never publishes a private answer through the intake agent", async () => {
    const agent = new IntakeAgent(new OfflineVisionAnalyzer(), silentLogger());
    const result = await agent.analyzeFound({
      location: CAMPUS_LOCATIONS.Library,
      foundAt: new Date().toISOString(),
      dropOffDesk: "Main Security Desk",
      notes,
      hasImage: false
    });

    expect(result.category).toBe("Wallet");
    expect(result.privateDetails.length).toBeGreaterThanOrEqual(3);
    expect(result.publicTraits).not.toContain("blue");
    expect(result.publicTraits.join(" ")).not.toMatch(/sticker|torn|initial/i);
    expect(result.warnings.join(" ")).toMatch(/No photo/i);
  });
});

describe("lost intake", () => {
  it("infers a category and visual attributes from text", async () => {
    const agent = new IntakeAgent(new OfflineVisionAnalyzer(), silentLogger());
    const result = await agent.analyzeLost({
      description:
        "Lost my black leather wallet near the library, it has a blue sticker inside.",
      locationName: "Library",
      hasImage: false
    });

    expect(result.category).toBe("Wallet");
    expect(result.visual.colors).toContain("black");
    expect(result.visual.materials).toContain("leather");
    expect(result.warnings.join(" ")).toMatch(/image weight shifted/i);
  });
});
