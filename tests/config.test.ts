import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

const productionSecrets: Record<string, string> = {
  ADMIN_KEY: "k7Qm2vXp9Lr4Ts8Wn3Yb6Hc1",
  PICKUP_CODE_PEPPER: "p9Vr2Kd7Xm4Qz8Ls3Tb6Nw1H",
  IMAGE_TOKEN_SECRET: "s4Hx8Jm2Qp7Vn3Kr9Wb5Td1L"
};

function productionEnv(
  overrides: Record<string, string> = {}
): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "production",
    GEMINI_API_KEY: "gm-test-key",
    ...productionSecrets,
    ...overrides
  };
}

describe("configuration", () => {
  it("boots in production with strong secrets", () => {
    const config = loadConfig(productionEnv());

    expect(config.nodeEnv).toBe("production");
    expect(config.adminKey).toBe(productionSecrets.ADMIN_KEY);
    expect(config.seedDemo).toBe(false);
    expect(config.allowReset).toBe(false);
    expect(config.rateLimitEnabled).toBe(true);
    expect(config.warnings).toEqual([]);
  });

  it("refuses to boot in production without any secret", () => {
    for (const key of [
      "ADMIN_KEY",
      "PICKUP_CODE_PEPPER",
      "IMAGE_TOKEN_SECRET"
    ]) {
      const env = productionEnv({ [key]: "" });
      expect(() => loadConfig(env)).toThrow(/Refusing to start/);
    }
  });

  it("rejects short and placeholder secrets in production", () => {
    expect(() => loadConfig(productionEnv({ ADMIN_KEY: "short" }))).toThrow(
      /at least 16 characters/
    );

    expect(() =>
      loadConfig(productionEnv({ ADMIN_KEY: "dev-admin-key-change-me" }))
    ).toThrow(/placeholder/);

    expect(() =>
      loadConfig(productionEnv({ IMAGE_TOKEN_SECRET: "changeme-changeme" }))
    ).toThrow(/placeholder/);
  });

  it("generates ephemeral development secrets and warns", () => {
    const config = loadConfig({ NODE_ENV: "development" });

    expect(config.adminKey).toBe("dev-admin-key-change-me");
    expect(config.pickupCodePepper.length).toBeGreaterThanOrEqual(32);
    expect(config.imageTokenSecret.length).toBeGreaterThanOrEqual(32);
    expect(config.seedDemo).toBe(true);
    expect(config.allowReset).toBe(true);
    expect(config.warnings.join(" ")).toMatch(/ADMIN_KEY/);
    expect(config.warnings.join(" ")).toMatch(/GEMINI_API_KEY/);
  });

  it("clamps numeric settings to safe bounds", () => {
    const config = loadConfig({
      NODE_ENV: "development",
      PORT: "99999",
      PICKUP_CODE_TTL_HOURS: "999",
      IMAGE_TOKEN_TTL_SECONDS: "1"
    });

    expect(config.port).toBe(8787);
    expect(config.pickupCodeTtlHours).toBe(24);
    expect(config.imageTokenTtlSeconds).toBe(600);
  });

  it("uses a durable store outside tests and memory in tests", () => {
    expect(loadConfig(productionEnv()).storeBackend).toBe("file");
    expect(loadConfig({ NODE_ENV: "development" }).storeBackend).toBe("file");
    expect(loadConfig({ NODE_ENV: "test" }).storeBackend).toBe("memory");
    expect(
      loadConfig({ NODE_ENV: "development", STORE_BACKEND: "memory" })
        .storeBackend
    ).toBe("memory");
    expect(
      loadConfig({ NODE_ENV: "development", DATA_FILE: "custom/data.json" })
        .dataFile
    ).toBe("custom/data.json");
  });
});
