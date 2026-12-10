import {
  Router,
  type NextFunction,
  type Request,
  type Response
} from "express";
import multer from "multer";
import type { AppConfig } from "../config.js";
import type { Supervisor } from "../agents/supervisor.js";
import { sessionState } from "../agents/recovery.js";
import {
  AppError,
  badRequest,
  forbidden,
  unauthorized
} from "../lib/errors.js";
import {
  DROP_OFF_DESKS,
  LOCATION_NAMES,
  resolveLocation
} from "../lib/campus.js";
import {
  MAX_IMAGE_BYTES,
  SUPPORTED_IMAGE_MIMES,
  detectImageMime
} from "../lib/security.js";
import {
  adminReviewSchema,
  foundSubmitSchema,
  handoverSchema,
  lostSubmitSchema,
  matchesQuerySchema,
  notificationsQuerySchema,
  parseWith,
  verifyAnswersSchema,
  verifyStartSchema
} from "./schemas.js";
import { adminAuth } from "./middleware.js";

type AsyncHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<unknown> | unknown;

function asyncHandler(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

interface ExtractedImage {
  base64: string;
  mime: string;
}

function decodeBase64(input: string): Buffer {
  const cleaned = input.replace(/^data:[^;]+;base64,/i, "").trim();
  if (!cleaned) throw badRequest("photoBase64 is empty");
  const buffer = Buffer.from(cleaned, "base64");
  if (buffer.length === 0) throw badRequest("photoBase64 is not valid base64");
  return buffer;
}

/**
 * Accepts either a multipart `photo` field or a JSON `photoBase64` string.
 * The MIME type always comes from magic bytes, never from the client.
 */
function extractImage(req: Request): ExtractedImage | undefined {
  if (req.file) {
    if (req.file.size > MAX_IMAGE_BYTES) {
      throw new AppError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Photo exceeds the 5 MB limit"
      );
    }
    const mime = detectImageMime(req.file.buffer);
    if (!mime) {
      throw new AppError(
        415,
        "UNSUPPORTED_MEDIA_TYPE",
        `Photo must be one of: ${SUPPORTED_IMAGE_MIMES.join(", ")}`
      );
    }
    return { base64: req.file.buffer.toString("base64"), mime };
  }

  const raw =
    typeof req.body?.photoBase64 === "string" ? req.body.photoBase64 : "";
  if (!raw) return undefined;

  const buffer = decodeBase64(raw);
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new AppError(
      413,
      "PAYLOAD_TOO_LARGE",
      "Photo exceeds the 5 MB limit"
    );
  }
  const mime = detectImageMime(buffer);
  if (!mime) {
    throw new AppError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      `Photo must be one of: ${SUPPORTED_IMAGE_MIMES.join(", ")}`
    );
  }
  return { base64: buffer.toString("base64"), mime };
}

/**
 * Claimant identity is demo-friendly but production-safe: the header wins,
 * then the validated body/query value. Production refuses anonymous claims.
 */
function resolveClaimant(
  config: AppConfig,
  req: Request,
  explicit?: string
): string {
  const header = req.header("x-claimant-id")?.trim();
  const value = header || explicit?.trim();
  if (value) return value;
  if (config.nodeEnv === "production") {
    throw unauthorized("A claimant identity is required");
  }
  return "demo-claimant";
}

function locationOrThrow(name: string) {
  const location = resolveLocation(name);
  if (!location) {
    throw badRequest(
      `Unknown location "${name}". Choose one of: ${LOCATION_NAMES.join(", ")}`
    );
  }
  return location;
}

function bodyClaimant(req: Request): string | undefined {
  const value = req.body?.claimantId;
  return typeof value === "string" ? value : undefined;
}

/** Express 5 types route params as `string | string[]`; normalise once. */
function param(req: Request, name: string): string {
  const value = req.params[name];
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export function createApiRouter(
  supervisor: Supervisor,
  config: AppConfig
): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1 }
  });

  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "lostlink-ai",
      version: config.version,
      environment: config.nodeEnv,
      uptimeSeconds: Math.round(process.uptime()),
      time: new Date().toISOString(),
      vision: {
        provider: "gemini",
        configured: Boolean(config.geminiApiKey),
        fallback: "offline-heuristics"
      }
    });
  });

  router.get("/meta", (_req, res) => {
    res.json(supervisor.meta());
  });

  router.get(
    "/stats",
    asyncHandler(async (_req, res) => {
      res.json(await supervisor.stats());
    })
  );

  router.post(
    "/found",
    upload.single("photo"),
    asyncHandler(async (req, res) => {
      const body = parseWith(foundSubmitSchema, req.body, "body");
      const location = locationOrThrow(body.location);
      const image = extractImage(req);
      const result = await supervisor.submitFound({
        category: body.category,
        title: body.title,
        location,
        foundAt: body.foundAt,
        dropOffDesk: body.dropOffDesk ?? DROP_OFF_DESKS[0],
        notes: body.notes,
        image
      });
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.post(
    "/lost",
    upload.single("photo"),
    asyncHandler(async (req, res) => {
      const body = parseWith(lostSubmitSchema, req.body, "body");
      const location = locationOrThrow(body.location);
      const image = extractImage(req);
      const claimantId = resolveClaimant(config, req, body.claimantId);
      const category = body.category === "Not sure" ? undefined : body.category;
      const result = await supervisor.submitLost({
        category,
        description: body.description,
        location,
        lostAt: body.lostAt,
        contact: body.contact,
        claimantId,
        image
      });
      res.status(201).json({ ok: true, ...result });
    })
  );

  router.get(
    "/matches",
    asyncHandler(async (req, res) => {
      const query = parseWith(matchesQuerySchema, req.query, "query");
      if (query.lostReportId) {
        const matches = await supervisor.matchesForLost(query.lostReportId);
        res.json({ matches });
        return;
      }
      const claimantId = resolveClaimant(config, req, query.claimantId);
      const matches = await supervisor.matchesForClaimant(claimantId);
      res.json({ matches });
    })
  );

  // Order matters: the image route must precede the generic /found/:id route.
  router.get(
    "/found/:id/image",
    asyncHandler(async (req, res) => {
      const token = typeof req.query.token === "string" ? req.query.token : "";
      if (!token) throw unauthorized("A signed image token is required");
      const image = await supervisor.protectedImage(param(req, "id"), token);
      res.setHeader("content-type", image.mime);
      res.setHeader("cache-control", "private, no-store");
      res.setHeader("x-content-type-options", "nosniff");
      res.send(image.buffer);
    })
  );

  router.get(
    "/found/:id",
    asyncHandler(async (req, res) => {
      res.json({ item: await supervisor.publicFound(param(req, "id")) });
    })
  );

  router.post(
    "/verify/start",
    asyncHandler(async (req, res) => {
      const body = parseWith(verifyStartSchema, req.body, "body");
      const claimantId = resolveClaimant(config, req, body.claimantId);
      const result = await supervisor.startVerification(
        body.matchId,
        claimantId
      );
      res.status(result.reused ? 200 : 201).json({
        ok: true,
        session: sessionState(result.session),
        questions: result.questions,
        reused: result.reused
      });
    })
  );

  router.get(
    "/verify/:sessionId",
    asyncHandler(async (req, res) => {
      const explicit =
        typeof req.query.claimantId === "string"
          ? req.query.claimantId
          : undefined;
      const claimantId = resolveClaimant(config, req, explicit);
      const result = await supervisor.verificationSession(
        param(req, "sessionId"),
        claimantId
      );
      res.json({
        session: sessionState(result.session),
        questions: result.questions
      });
    })
  );

  router.post(
    "/verify/:sessionId/answers",
    asyncHandler(async (req, res) => {
      const body = parseWith(verifyAnswersSchema, req.body, "body");
      const claimantId = resolveClaimant(config, req, body.claimantId);
      const result = await supervisor.submitVerification(
        param(req, "sessionId"),
        claimantId,
        body.answers
      );
      res.json({ ok: true, ...result });
    })
  );

  router.post(
    "/verify/:sessionId/image-token",
    asyncHandler(async (req, res) => {
      const claimantId = resolveClaimant(config, req, bodyClaimant(req));
      const access = await supervisor.issueImageToken(
        param(req, "sessionId"),
        claimantId
      );
      res.json(access);
    })
  );

  router.post(
    "/handover",
    asyncHandler(async (req, res) => {
      const body = parseWith(handoverSchema, req.body, "body");
      const handover = await supervisor.handover(body.code, body.desk);
      res.json({ ok: true, handover });
    })
  );

  router.get(
    "/notifications",
    asyncHandler(async (req, res) => {
      const query = parseWith(notificationsQuerySchema, req.query, "query");
      const recipient =
        query.recipient ?? resolveClaimant(config, req, undefined);
      const notifications = await supervisor.notificationsFor(recipient);
      res.json({ notifications });
    })
  );

  router.get(
    "/cases/:caseId/trace",
    asyncHandler(async (req, res) => {
      const traces = await supervisor.tracesFor(param(req, "caseId"));
      res.json({ caseId: param(req, "caseId"), traces });
    })
  );

  router.get(
    "/admin/dashboard",
    adminAuth(config),
    asyncHandler(async (_req, res) => {
      res.json(await supervisor.dashboard());
    })
  );

  router.post(
    "/admin/matches/:id/review",
    adminAuth(config),
    asyncHandler(async (req, res) => {
      const body = parseWith(adminReviewSchema, req.body, "body");
      const match = await supervisor.reviewMatch(
        param(req, "id"),
        body.decision,
        "admin"
      );
      res.json({ ok: true, match });
    })
  );

  router.post(
    "/admin/reset",
    adminAuth(config),
    asyncHandler(async (_req, res) => {
      if (!config.allowReset) {
        throw forbidden("Reset is disabled in this environment");
      }
      const dashboard = await supervisor.reset();
      res.json({ ok: true, dashboard });
    })
  );

  return router;
}
