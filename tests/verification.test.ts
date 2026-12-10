import { describe, expect, it } from "vitest";
import {
  VerificationAgent,
  eligibleDetails,
  isVerificationReady,
  matchesAnswer,
  normalizeAnswer
} from "../src/agents/verification.js";
import { CAMPUS_LOCATIONS } from "../src/lib/campus.js";
import type { FoundItem, PrivateDetail } from "../src/types.js";

function detail(
  id: string,
  prompt: string,
  answer: string,
  aliases: string[] = []
): PrivateDetail {
  return { id, prompt, answer, aliases, source: "seed" };
}

function makeFound(overrides: Partial<FoundItem> = {}): FoundItem {
  return {
    id: "F1",
    caseId: "LL-0001",
    category: "Wallet",
    title: "Black wallet",
    publicTraits: ["black", "wallet"],
    privateDetails: [
      detail("d1", "What colour is the sticker?", "blue", ["navy"]),
      detail("d2", "What is the first initial?", "r"),
      detail("d3", "What damage is visible?", "torn", ["tear", "ripped"])
    ],
    location: CAMPUS_LOCATIONS.Library,
    foundAt: new Date().toISOString(),
    dropOffDesk: "Main Security Desk",
    notes: "private notes",
    hasImage: false,
    visual: { colors: ["black"], materials: [], features: [] },
    status: "open",
    warnings: [],
    createdAt: new Date().toISOString(),
    ...overrides
  };
}

describe("answer normalisation", () => {
  it("lowercases, strips accents and punctuation, and normalises gray", () => {
    expect(normalizeAnswer("  Gray & BLUE! ")).toBe("grey and blue");
  });
});

describe("answer matching", () => {
  const sticker = detail("d1", "sticker?", "blue", ["navy", "dark blue"]);
  const initial = detail("d2", "initial?", "r");

  it("accepts exact answers and aliases", () => {
    expect(matchesAnswer("blue", sticker)).toBe(true);
    expect(matchesAnswer("navy", sticker)).toBe(true);
    expect(matchesAnswer("dark blue", sticker)).toBe(true);
  });

  it("accepts an answer that contains the expected phrase", () => {
    expect(matchesAnswer("it is navy blue", sticker)).toBe(true);
  });

  it("requires single-letter initials to match exactly", () => {
    expect(matchesAnswer("R", initial)).toBe(true);
    expect(matchesAnswer("R.", initial)).toBe(true);
    expect(matchesAnswer("Robert", initial)).toBe(false);
  });

  it("rejects empty and unrelated answers", () => {
    expect(matchesAnswer("", sticker)).toBe(false);
    expect(matchesAnswer("green", sticker)).toBe(false);
  });
});

describe("eligible private details", () => {
  it("excludes details whose answer is already public", () => {
    const item = makeFound({
      publicTraits: ["black", "wallet", "blue"]
    });
    const eligible = eligibleDetails(item);
    expect(eligible.map((entry) => entry.id)).not.toContain("d1");
    expect(isVerificationReady(item)).toBe(false);
  });

  it("is ready when at least three answers stay private", () => {
    const item = makeFound();
    expect(eligibleDetails(item)).toHaveLength(3);
    expect(isVerificationReady(item)).toBe(true);
  });

  it("excludes details whose accepted alias is already public", () => {
    const item = makeFound({
      publicTraits: ["black", "wallet", "navy"]
    });
    const eligible = eligibleDetails(item);
    expect(eligible.map((entry) => entry.id)).not.toContain("d1");
    expect(isVerificationReady(item)).toBe(false);
  });
});

describe("grading", () => {
  const agent = new VerificationAgent();

  it("passes with two of three correct answers", () => {
    const item = makeFound();
    const questions = agent.buildQuestions(item);
    expect(questions).toHaveLength(3);

    const result = agent.grade(item, questions, [
      { questionId: questions[0].id, answer: "blue" },
      { questionId: questions[1].id, answer: "R" },
      { questionId: questions[2].id, answer: "definitely wrong" }
    ]);

    expect(result.correctCount).toBe(2);
    expect(result.total).toBe(3);
    expect(result.passed).toBe(true);
  });

  it("fails with one of three correct answers", () => {
    const item = makeFound();
    const questions = agent.buildQuestions(item);
    const result = agent.grade(item, questions, [
      { questionId: questions[0].id, answer: "blue" },
      { questionId: questions[1].id, answer: "x" },
      { questionId: questions[2].id, answer: "y" }
    ]);

    expect(result.correctCount).toBe(1);
    expect(result.passed).toBe(false);
  });

  it("treats missing answers as incorrect", () => {
    const item = makeFound();
    const questions = agent.buildQuestions(item);
    const result = agent.grade(item, questions, []);
    expect(result.correctCount).toBe(0);
    expect(result.passed).toBe(false);
  });
});
