import { describe, expect, it, vi, afterEach } from "vitest";
import {
  GeminiVisionAnalyzer,
  OfflineVisionAnalyzer,
  createVisionAnalyzer
} from "../src/agents/vision.js";
import { silentLogger } from "../src/lib/logger.js";

const analysis = {
  title: "Black leather wallet",
  category: "Wallet",
  publicTraits: ["wallet", "black", "leather"],
  visual: { colors: ["Black"], materials: ["leather"], features: ["bifold"] },
  privateDetails: [
    {
      prompt: "What colour is the sticker inside?",
      answer: "blue",
      aliases: ["navy"]
    },
    { prompt: "What damage is visible?", answer: "torn", aliases: [] },
    { prompt: "What is the first initial?", answer: "R", aliases: [] }
  ]
};

function geminiResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }]
    })
  } as unknown as Response;
}

const input = {
  base64: "aGVsbG8=",
  mime: "image/png",
  notes: "Black leather wallet, blue sticker inside, torn corner, initial R.",
  locationName: "Library"
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Gemini vision adapter", () => {
  it("parses and normalises a valid model response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(geminiResponse(analysis));
    vi.stubGlobal("fetch", fetchMock);

    const analyzer = new GeminiVisionAnalyzer(
      "test-key",
      "gemini-test",
      silentLogger()
    );
    const result = await analyzer.analyze(input);

    expect(result.title).toBe("Black leather wallet");
    expect(result.category).toBe("Wallet");
    expect(result.visual.colors).toEqual(["black"]);
    expect(result.privateDetails).toHaveLength(3);
    expect(result.privateDetails[0].aliases).toContain("navy");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const request = fetchMock.mock.calls[0][1] as RequestInit;
    expect(
      String(request.headers && JSON.stringify(request.headers))
    ).not.toContain("Bearer");
    expect(request.method).toBe("POST");
  });

  it("retries once and recovers from a transient failure", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 } as Response)
      .mockResolvedValueOnce(geminiResponse(analysis));
    vi.stubGlobal("fetch", fetchMock);

    const analyzer = new GeminiVisionAnalyzer(
      "test-key",
      "gemini-test",
      silentLogger()
    );
    const result = await analyzer.analyze(input);

    expect(result.title).toBe("Black leather wallet");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws after two failures so the intake agent can fall back", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: false, status: 500 } as Response);
    vi.stubGlobal("fetch", fetchMock);

    const analyzer = new GeminiVisionAnalyzer(
      "test-key",
      "gemini-test",
      silentLogger()
    );
    await expect(analyzer.analyze(input)).rejects.toThrow(/Gemini HTTP 500/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("selects the offline analyzer when no key is configured", () => {
    expect(
      createVisionAnalyzer(null, "gemini-test", silentLogger())
    ).toBeInstanceOf(OfflineVisionAnalyzer);
    expect(
      createVisionAnalyzer("key", "gemini-test", silentLogger())
    ).toBeInstanceOf(GeminiVisionAnalyzer);
  });
});
