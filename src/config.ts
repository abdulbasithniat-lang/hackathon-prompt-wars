import { randomBytes } from "node:crypto";
import path from "node:path";
import type { LogLevel } from "./lib/logger.js";

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  version: string;
  port: number;
  publicDir: string;
  storeBackend: "memory" | "file";
  dataFile: string;
  adminKey: string;
  pickupCodePepper: string;
  imageTokenSecret: string;
  geminiApiKey: string | null;
  geminiModel: string;
  corsOrigins: string[];
  rateLimitEnabled: boolean;
  allowReset: boolean;
  seedDemo: boolean;
  trustUpstreamAuth: boolean;
  pickupCodeTtlHours: number;
  imageTokenTtlSeconds: number;
  logLevel: LogLevel;
  warnings: string[];
}

const LOG_LEVELS: readonly LogLevel[] = [
  "debug",
  "info",
  "warn",
  "error",
  "silent"
];

/** Values copied from .env.example must never be accepted in production. */
const PLACEHOLDER_SECRETS = new Set([
  "dev-admin-key-change-me",
  "dev-pepper-change-me-32-bytes-min",
  "dev-image-token-secret-change-me"
]);

function envString(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: string
): string {
  const value = env[key]?.trim();
  return value ? value : fallback;
}

function envBool(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: boolean
): boolean {
  const value = env[key]?.trim().toLowerCase();
  if (value === undefined || value === "") return fallback;
  if (["1", "true", "yes", "on"].includes(value)) return true;
  if (["0", "false", "no", "off"].includes(value)) return false;
  return fallback;
}

function envInt(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  min: number,
  max: number
): number {
  const raw = env[key]?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function parseNodeEnv(value: string | undefined): AppConfig["nodeEnv"] {
  if (value === "production" || value === "test") return value;
  return "development";
}

/**
 * Loads configuration from the environment.
 *
 * Production refuses to boot with placeholder or short secrets. Development
 * generates ephemeral secrets so a fresh clone still runs safely.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = parseNodeEnv(env.NODE_ENV);
  const isProduction = nodeEnv === "production";
  const warnings: string[] = [];

  const port = envInt(env, "PORT", 8787, 1, 65535);

  const adminKey = env.ADMIN_KEY?.trim();
  const pickupCodePepper = env.PICKUP_CODE_PEPPER?.trim();
  const imageTokenSecret = env.IMAGE_TOKEN_SECRET?.trim();

  if (isProduction) {
    const missing: string[] = [];
    if (!adminKey) missing.push("ADMIN_KEY");
    if (!pickupCodePepper) missing.push("PICKUP_CODE_PEPPER");
    if (!imageTokenSecret) missing.push("IMAGE_TOKEN_SECRET");
    if (missing.length > 0) {
      throw new Error(
        `Refusing to start in production without: ${missing.join(", ")}`
      );
    }
    for (const [name, value] of [
      ["ADMIN_KEY", adminKey],
      ["PICKUP_CODE_PEPPER", pickupCodePepper],
      ["IMAGE_TOKEN_SECRET", imageTokenSecret]
    ] as const) {
      if ((value ?? "").length < 16) {
        throw new Error(`${name} must be at least 16 characters in production`);
      }
      if (
        PLACEHOLDER_SECRETS.has(value ?? "") ||
        /change[-_ ]?me|example|placeholder/i.test(value ?? "")
      ) {
        throw new Error(`${name} still uses a placeholder value`);
      }
    }
  } else {
    if (!adminKey) {
      warnings.push(
        "ADMIN_KEY is not set; using the development admin key. Do not deploy this value."
      );
    }
    if (!pickupCodePepper) {
      warnings.push(
        "PICKUP_CODE_PEPPER is not set; using an ephemeral development secret."
      );
    }
    if (!imageTokenSecret) {
      warnings.push(
        "IMAGE_TOKEN_SECRET is not set; using an ephemeral development secret."
      );
    }
  }

  const logLevelRaw = env.LOG_LEVEL?.trim().toLowerCase();
  const logLevel: LogLevel = LOG_LEVELS.includes(logLevelRaw as LogLevel)
    ? (logLevelRaw as LogLevel)
    : "info";

  const corsOrigins = envString(
    env,
    "CORS_ORIGINS",
    `http://localhost:${port},http://127.0.0.1:${port}`
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const geminiApiKey = env.GEMINI_API_KEY?.trim() || null;
  if (!geminiApiKey) {
    warnings.push(
      "GEMINI_API_KEY is not set; vision analysis will use the deterministic offline extractor."
    );
  }

  return {
    nodeEnv,
    version: env.npm_package_version?.trim() || "1.0.0",
    port,
    publicDir: env.PUBLIC_DIR?.trim() || path.resolve(process.cwd(), "public"),
    storeBackend:
      env.STORE_BACKEND?.trim().toLowerCase() === "memory" || nodeEnv === "test"
        ? "memory"
        : "file",
    dataFile:
      env.DATA_FILE?.trim() ||
      path.resolve(process.cwd(), "data", "lostlink.json"),
    adminKey: adminKey || "dev-admin-key-change-me",
    pickupCodePepper: pickupCodePepper || randomBytes(32).toString("hex"),
    imageTokenSecret: imageTokenSecret || randomBytes(32).toString("hex"),
    geminiApiKey,
    geminiModel: envString(env, "GEMINI_MODEL", "gemini-2.0-flash"),
    corsOrigins,
    rateLimitEnabled: envBool(env, "RATE_LIMIT_ENABLED", true),
    allowReset: envBool(env, "ALLOW_RESET", !isProduction),
    seedDemo: envBool(env, "SEED_DEMO", !isProduction),
    trustUpstreamAuth: envBool(env, "TRUST_UPSTREAM_AUTH", false),
    pickupCodeTtlHours: envInt(env, "PICKUP_CODE_TTL_HOURS", 24, 1, 168),
    imageTokenTtlSeconds: envInt(env, "IMAGE_TOKEN_TTL_SECONDS", 600, 30, 3600),
    logLevel,
    warnings
  };
}
