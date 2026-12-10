import express, { type Express, type RequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import path from "node:path";
import { existsSync } from "node:fs";
import { loadConfig, type AppConfig } from "./config.js";
import { createLogger, silentLogger, type Logger } from "./lib/logger.js";
import { AppError } from "./lib/errors.js";
import { createMemoryStore } from "./store/memory.js";
import { createFileStore } from "./store/file.js";
import type { Store } from "./store/repository.js";
import { seedDemo } from "./store/seed.js";
import { createVisionAnalyzer } from "./agents/vision.js";
import { IntakeAgent } from "./agents/intake.js";
import { MatchingAgent } from "./agents/matching.js";
import { VerificationAgent } from "./agents/verification.js";
import { NotificationAgent } from "./agents/notification.js";
import { RecoveryAgent } from "./agents/recovery.js";
import { Supervisor } from "./agents/supervisor.js";
import { createApiRouter } from "./http/routes.js";
import {
  errorHandler,
  notFoundHandler,
  requestContext
} from "./http/middleware.js";

/**
 * Vercel's Node builder type-checks serverless entries against the copies of
 * `helmet` and `express-rate-limit` that it ships, whose older CommonJS
 * typings describe the default export as a namespace. Calling those imports
 * directly then fails with TS2349 even though the versions this project
 * installs type-check cleanly. The aliases below give both factories an
 * explicit Express middleware signature, so the same source compiles under
 * either resolver; at runtime the project's own dependency is used.
 */
type MiddlewareFactory = (options?: Record<string, unknown>) => RequestHandler;
const createHelmet = helmet as unknown as MiddlewareFactory;
const createRateLimit = rateLimit as unknown as MiddlewareFactory;

export interface CreateAppOptions {
  env?: NodeJS.ProcessEnv;
  store?: Store;
  logger?: Logger;
}

export interface AppContext {
  app: Express;
  config: AppConfig;
  logger: Logger;
  store: Store;
  supervisor: Supervisor;
}

function buildCors(config: AppConfig) {
  return cors({
    origin(origin, callback) {
      if (
        !origin ||
        config.corsOrigins.includes("*") ||
        config.corsOrigins.includes(origin)
      ) {
        callback(null, true);
        return;
      }
      callback(new AppError(403, "FORBIDDEN", "Origin is not allowed"));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: [
      "content-type",
      "x-admin-key",
      "x-claimant-id",
      "x-request-id"
    ],
    exposedHeaders: ["x-request-id"],
    maxAge: 600
  });
}

function buildHelmet() {
  return createHelmet({
    // Scripts and styles are external files, so no 'unsafe-inline' is needed
    // for either. Inline style attributes are still used by the small demo
    // layout; production can move them to classes and set this to 'none'.
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "https://fonts.googleapis.com"],
        styleSrcAttr: ["'unsafe-inline'"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
        formAction: ["'self'"]
      }
    },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: "no-referrer" }
  });
}

/**
 * Builds the fully wired application. It performs no network I/O unless
 * GEMINI_API_KEY is configured and an intake request carries a photo, which
 * keeps tests and the demo deterministic and offline-safe.
 */
export async function createApp(
  options: CreateAppOptions = {}
): Promise<AppContext> {
  const config = loadConfig(options.env);
  const logger =
    options.logger ??
    (config.logLevel === "silent"
      ? silentLogger()
      : createLogger({ level: config.logLevel }));
  const store =
    options.store ??
    (config.storeBackend === "file"
      ? createFileStore(config.dataFile)
      : createMemoryStore());

  const vision = createVisionAnalyzer(
    config.geminiApiKey,
    config.geminiModel,
    logger
  );
  const intake = new IntakeAgent(vision, logger);
  const matching = new MatchingAgent();
  const verification = new VerificationAgent();
  const notifications = new NotificationAgent(store, logger);
  const recovery = new RecoveryAgent(
    store,
    verification,
    notifications,
    logger,
    {
      pickupCodePepper: config.pickupCodePepper,
      pickupCodeTtlHours: config.pickupCodeTtlHours,
      imageTokenSecret: config.imageTokenSecret,
      imageTokenTtlSeconds: config.imageTokenTtlSeconds
    }
  );
  const supervisor = new Supervisor(
    store,
    config,
    logger,
    intake,
    matching,
    recovery,
    notifications
  );

  if (config.seedDemo && (await store.listFound()).length === 0) {
    await seedDemo(store);
    await supervisor.reindexAllMatches();
    logger.info("Demo dataset seeded");
  }

  const app = express();
  app.disable("x-powered-by");

  // Request ids come first so even parser/CORS failures are traceable.
  app.use(requestContext(logger));
  app.use(buildHelmet());
  app.use(buildCors(config));
  app.use(express.json({ limit: "8mb" }));
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));

  if (config.rateLimitEnabled) {
    app.use(
      "/api",
      createRateLimit({
        windowMs: 60_000,
        limit: 180,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: {
          error: {
            code: "RATE_LIMITED",
            message: "Too many requests. Try again shortly."
          }
        }
      })
    );
  }

  app.use("/api", createApiRouter(supervisor, config));

  app.use(
    express.static(config.publicDir, {
      index: false,
      maxAge: "1h",
      fallthrough: true
    })
  );

  app.get("/", (_req, res, next) => {
    const file = path.join(config.publicDir, "index.html");
    if (!existsSync(file)) {
      next();
      return;
    }
    res.sendFile(file);
  });

  app.use(notFoundHandler());
  app.use(errorHandler(logger));

  return { app, config, logger, store, supervisor };
}
import helmet from "helmet";
import rateLimit from "express-rate-limit";
app.use(helmet());

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
});

app.use(limiter);
