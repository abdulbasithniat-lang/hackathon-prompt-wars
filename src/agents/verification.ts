import type {
  FoundItem,
  PrivateDetail,
  VerificationQuestion
} from "../types.js";

export interface GradeResult {
  correctCount: number;
  total: number;
  passed: boolean;
  perQuestion: Array<{ questionId: string; correct: boolean }>;
}

/**
 * Normalises an answer for deterministic offline grading. No model call is
 * needed (or wanted) for the pass/fail decision.
 */
export function normalizeAnswer(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\bgray\b/g, "grey")
    .replace(/\s+/g, " ")
    .trim();
}

function wordPhraseIncludes(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  return ` ${haystack} `.includes(` ${needle} `);
}

export function matchesAnswer(answer: string, detail: PrivateDetail): boolean {
  const normalized = normalizeAnswer(answer);
  if (!normalized) return false;

  const candidates = [detail.answer, ...detail.aliases]
    .map(normalizeAnswer)
    .filter(Boolean);

  return candidates.some((candidate) => {
    if (normalized === candidate) return true;
    // Single-letter initials must match exactly.
    if (candidate.length === 1) return false;
    if (wordPhraseIncludes(normalized, candidate)) return true;
    if (wordPhraseIncludes(candidate, normalized) && normalized.length >= 3) {
      return true;
    }
    return false;
  });
}

/**
 * A detail is only eligible if neither its answer nor any of its accepted
 * aliases is already exposed in the public traits. This prevents the quiz from
 * asking a question whose answer is visible (or trivially derivable) on the
 * listing.
 */
export function eligibleDetails(item: FoundItem): PrivateDetail[] {
  const publicText = normalizeAnswer(item.publicTraits.join(" "));
  return item.privateDetails.filter((detail) => {
    const candidates = [detail.answer, ...detail.aliases]
      .map(normalizeAnswer)
      .filter(Boolean);
    if (candidates.length === 0) return false;
    return !candidates.some(
      (candidate) =>
        candidate.length >= 3 && wordPhraseIncludes(publicText, candidate)
    );
  });
}

export function isVerificationReady(item: FoundItem): boolean {
  return eligibleDetails(item).length >= 3;
}

export class VerificationAgent {
  /** Returns prompts and ids only. Answers stay on the server. */
  buildQuestions(item: FoundItem): VerificationQuestion[] {
    return eligibleDetails(item)
      .slice(0, 3)
      .map((detail) => ({ id: detail.id, prompt: detail.prompt }));
  }

  grade(
    item: FoundItem,
    questions: VerificationQuestion[],
    answers: Array<{ questionId: string; answer: string }>
  ): GradeResult {
    const answerMap = new Map(
      answers.map((entry) => [entry.questionId, entry.answer])
    );

    const perQuestion = questions.map((question) => {
      const detail = item.privateDetails.find(
        (candidate) => candidate.id === question.id
      );
      const answer = answerMap.get(question.id) ?? "";
      return {
        questionId: question.id,
        correct: detail ? matchesAnswer(answer, detail) : false
      };
    });

    const correctCount = perQuestion.filter((entry) => entry.correct).length;
    const total = questions.length;
    const needed = Math.ceil((total * 2) / 3);

    return {
      correctCount,
      total,
      passed: total >= 3 && correctCount >= needed,
      perQuestion
    };
  }
}
