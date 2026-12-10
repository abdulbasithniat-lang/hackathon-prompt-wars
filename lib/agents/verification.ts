import { geminiJson } from "../gemini";
import type { FoundItem, VerificationQuestion } from "../types";

export interface GradingResult {
  correctCount: number;
  verdict: "pass" | "fail";
  results: Array<{ index: number; correct: boolean; why: string }>;
}

/** Generate 3 ownership quiz questions from locked private attributes only. */
export async function createQuestions(
  found: FoundItem
): Promise<VerificationQuestion[]> {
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

  const fallback: VerificationQuestion[] = privateAttrs.map((p) => ({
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

export function normaliseAnswer(s: string): string {
  return String(s || "")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, "");
}

/** Grade claimant answers against expected private details; >= 2 of 3 passes. */
export async function gradeAnswers(
  questions: VerificationQuestion[],
  answers: string[]
): Promise<GradingResult> {
  const ai = await geminiJson<GradingResult>(`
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
