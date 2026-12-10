import { createApp, type AppContext } from "../src/app.js";
import { silentLogger } from "../src/lib/logger.js";

export const ADMIN_KEY = "test-admin-key-0123456789";
export const CLAIMANT = "demo-claimant";

export function testEnv(
  overrides: Record<string, string> = {}
): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    SEED_DEMO: "true",
    RATE_LIMIT_ENABLED: "false",
    ALLOW_RESET: "true",
    LOG_LEVEL: "silent",
    ADMIN_KEY,
    PICKUP_CODE_PEPPER: "test-pepper-0123456789",
    IMAGE_TOKEN_SECRET: "test-image-secret-0123456789",
    ...overrides
  };
}

export async function makeApp(
  overrides: Record<string, string> = {}
): Promise<AppContext> {
  return createApp({ env: testEnv(overrides), logger: silentLogger() });
}

export function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

/**
 * The demo's seeded private answers are deterministic. Mapping by prompt
 * keeps the test readable while still exercising the real question builder.
 */
export function answerForPrompt(prompt: string): string {
  const lower = prompt.toLowerCase();
  if (lower.includes("sticker")) return "blue";
  if (lower.includes("first letter") || lower.includes("surname")) return "R";
  if (lower.includes("damage")) return "torn";
  if (lower.includes("card")) return "college ID";
  if (lower.includes("zip")) return "yes";
  return "unknown";
}

export function answersFor(
  questions: Array<{ id: string; prompt: string }>,
  override?: (question: { id: string; prompt: string }) => string | undefined
): Array<{ questionId: string; answer: string }> {
  return questions.map((question) => ({
    questionId: question.id,
    answer: override?.(question) ?? answerForPrompt(question.prompt)
  }));
}
