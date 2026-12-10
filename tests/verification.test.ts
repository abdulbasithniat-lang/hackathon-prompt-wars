import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createQuestions, gradeAnswers } from "../lib/agents/verification";
import type { FoundItem } from "../lib/types";

describe("Verification Agent", () => {
  it("generates 3 ownership questions from private attributes", async () => {
    const item: FoundItem = {
      id: "found_test",
      publicCaption: "black leather wallet",
      publicAttributes: {
        category: "wallet",
        primaryColour: "black",
        material: "leather",
        brandGuess: "unknown",
      },
      privateAttributes: [
        { key: "sticker colour", value: "blue", confidence: 0.95 },
        { key: "id initial", value: "R", confidence: 0.9 },
        { key: "visible damage", value: "torn corner", confidence: 0.88 },
      ],
      buildingId: "lib",
      buildingName: "Library",
      lat: 12.9721,
      lng: 77.5951,
      foundAt: new Date().toISOString(),
      dropOffDesk: "Main Security Desk",
      notes: "hidden",
      embedding: [],
      status: "open",
      createdBy: "seed",
      createdAt: new Date().toISOString(),
    };

    const qs = await createQuestions(item);
    assert.equal(qs.length, 3);
    assert.ok(qs[0].q.toLowerCase().includes("sticker"));
  });

  it("requires 2/3 correct and rejects empty or 1-char false-positive guesses", async () => {
    const questions = [
      { q: "Stitching colour?", expected: "red", acceptable: ["red"] },
      { q: "Contents?", expected: "metro cards", acceptable: ["metro", "cards"] },
      { q: "ID initial?", expected: "R", acceptable: ["r"] },
    ];

    // 1-char "m" must NOT match "metro cards", and empty string must NOT match
    const falseClaim = await gradeAnswers(questions, ["red", "m", ""]);
    assert.equal(falseClaim.correctCount, 1);
    assert.equal(falseClaim.verdict, "fail");

    // Exact 1-char initial "R" MUST match "r", giving 2/3 pass
    const validClaim = await gradeAnswers(questions, ["red", "nothing", "R"]);
    assert.equal(validClaim.correctCount, 2);
    assert.equal(validClaim.verdict, "pass");
  });
});
