const globalForGemini = globalThis as typeof globalThis & {
  __lostlinkGenAI?: any;
};

/** Check whether a Gemini API key is configured server-side. */
export function geminiReady(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

async function getGeminiClient(): Promise<any | null> {
  if (!geminiReady()) return null;
  if (globalForGemini.__lostlinkGenAI) return globalForGemini.__lostlinkGenAI;

  const { GoogleGenAI } = await import("@google/genai");
  globalForGemini.__lostlinkGenAI = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY!,
  });
  return globalForGemini.__lostlinkGenAI;
}

function withTimeout<T>(promise: Promise<T>, ms = 3500): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("Gemini request timed out")), ms)
    ),
  ]);
}

/** Deterministic 64-dim hashed bag-of-tokens embedding for offline/fallback mode. */
export function textToVector(text: string, dim = 64): number[] {
  const v = Array<number>(dim).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  for (const token of tokens) {
    let h = 0;
    for (let i = 0; i < token.length; i++) {
      h = (h * 31 + token.charCodeAt(i)) >>> 0;
    }
    v[h % dim] += 1;
  }

  const mag = Math.sqrt(v.reduce((sum, n) => sum + n * n, 0)) || 1;
  return v.map((n) => n / mag);
}

/** Invoke Gemini 2.0 Flash (with optional multimodal image) and parse JSON response. */
export async function geminiJson<T>(
  prompt: string,
  image?: { mimeType: string; data: string } | null
): Promise<T | null> {
  const ai = await getGeminiClient();
  if (!ai) return null;

  try {
    const parts: any[] = [{ text: prompt }];
    if (image?.data && image?.mimeType) {
      parts.push({
        inlineData: {
          mimeType: image.mimeType,
          data: image.data,
        },
      });
    }

    const result: any = await withTimeout(
      ai.models.generateContent({
        model: "gemini-2.0-flash",
        contents: [{ role: "user", parts }],
        config: {
          temperature: 0.1,
          responseMimeType: "application/json",
          maxOutputTokens: 800,
        },
      })
    );

    const raw = (result.text || "{}")
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, "")
      .trim();

    return JSON.parse(raw || "{}") as T;
  } catch {
    return null;
  }
}

/** Embed text using Gemini text-embedding-004, falling back to local token vectors. */
export async function embedText(text: string): Promise<number[]> {
  const ai = await getGeminiClient();
  if (!ai) return textToVector(text);

  try {
    const result: any = await withTimeout(
      ai.models.embedContent({
        model: "text-embedding-004",
        contents: text,
      })
    );

    const values = result.embeddings?.[0]?.values;
    return Array.isArray(values) && values.length ? values : textToVector(text);
  } catch {
    return textToVector(text);
  }
}
