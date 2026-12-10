import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import multer from "multer";
import type { AppConfig } from "../config.js";
import type { Logger } from "../lib/logger.js";
import { AppError, unauthorized } from "../lib/errors.js";
import { safeSecretEqual } from "../lib/security.js";

export function requestContext(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const requestId =
      req.header("x-request-id")?.slice(0, 100).trim() || randomUUID();
    res.locals.requestId = requestId;
    res.setHeader("x-request-id", requestId);
    const startedAt = Date.now();

    res.on("finish", () => {
      logger.info("http_request", {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.max(0, Date.now() - startedAt)
      });
    });

    next();
  };
}

/**
 * Admin endpoints require `x-admin-key`. The comparison hashes both inputs
 * first, so it is length-independent and timing-safe.
 */
export function adminAuth(config: AppConfig) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const provided = req.header("x-admin-key")?.trim() ?? "";
    if (!provided || !safeSecretEqual(provided, config.adminKey)) {
      next(unauthorized("A valid x-admin-key header is required"));
      return;
    }
    next();
  };
}

function requestIdOf(res: Response): string {
  const value = res.locals.requestId;
  return typeof value === "string" ? value : "";
}

export function errorHandler(logger: Logger) {
  return (
    error: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction
  ): void => {
    const requestId = requestIdOf(res);

    if (error instanceof AppError) {
      res.status(error.status).json({
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
          requestId
        }
      });
      return;
    }

    if (error instanceof ZodError) {
      res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid request",
          details: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message
          })),
          requestId
        }
      });
      return;
    }

    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === "LIMIT_FILE_SIZE";
      res.status(tooLarge ? 413 : 400).json({
        error: {
          code: tooLarge ? "PAYLOAD_TOO_LARGE" : "VALIDATION_ERROR",
          message: tooLarge
            ? "Photo exceeds the 5 MB limit"
            : "Photo upload could not be processed",
          requestId
        }
      });
      return;
    }

    logger.error("Unhandled request error", {
      requestId,
      error: error instanceof Error ? error.message : "unknown"
    });

    res.status(500).json({
      error: {
        code: "INTERNAL",
        message: "Unexpected server error",
        requestId
      }
    });
  };
}

export function notFoundHandler() {
  return (req: Request, res: Response): void => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: `Route ${req.method} ${req.path} not found`,
        requestId: requestIdOf(res)
      }
    });
  };
}
