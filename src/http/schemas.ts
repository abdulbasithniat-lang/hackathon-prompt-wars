import { z } from "zod";
import {
  CATEGORIES,
  LOST_CATEGORY_INPUTS
} from "../types.js";
import { DROP_OFF_DESKS } from "../lib/campus.js";
import { badRequest } from "../lib/errors.js";

/** Accepts any string that JavaScript can parse as a date. */
const isoDate = z
  .string()
  .trim()
  .min(10)
  .max(40)
  .refine((value) => Number.isFinite(Date.parse(value)), {
    message: "Expected an ISO-8601 date"
  });

const claimantId = z.string().trim().min(1).max(120);
const photoBase64 = z.string().max(8_000_000);

export const foundSubmitSchema = z.object({
  category: z.enum(CATEGORIES).optional(),
  title: z.string().trim().min(2).max(120).optional(),
  location: z.string().trim().min(2).max(80),
  foundAt: isoDate.optional(),
  dropOffDesk: z.enum(DROP_OFF_DESKS).optional(),
  notes: z.string().trim().min(5).max(1_000),
  photoBase64: photoBase64.optional()
});

export const lostSubmitSchema = z.object({
  category: z.enum(LOST_CATEGORY_INPUTS).optional(),
  description: z.string().trim().min(10).max(1_000),
  location: z.string().trim().min(2).max(80),
  lostAt: isoDate.optional(),
  contact: z.string().trim().min(3).max(200),
  claimantId: claimantId.optional(),
  photoBase64: photoBase64.optional()
});

export const matchesQuerySchema = z.object({
  lostReportId: z.string().trim().min(1).max(120).optional(),
  claimantId: claimantId.optional()
});

export const verifyStartSchema = z.object({
  matchId: z.string().trim().min(1).max(120),
  claimantId: claimantId.optional()
});

export const verifyAnswersSchema = z.object({
  claimantId: claimantId.optional(),
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1).max(120),
        answer: z.string().max(200)
      })
    )
    .min(1)
    .max(10)
});

export const handoverSchema = z.object({
  code: z.string().trim().min(4).max(32),
  desk: z.enum(DROP_OFF_DESKS).optional()
});

export const adminReviewSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().max(280).optional()
});

export const notificationsQuerySchema = z.object({
  recipient: z.string().trim().min(1).max(200).optional()
});

/**
 * Validates a value and throws a 400 AppError with field-level details.
 * The route layer uses this so controllers stay free of schema plumbing.
 */
export function parseWith<T>(
  schema: z.ZodType<T>,
  value: unknown,
  label: string
): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  throw badRequest(
    `Invalid ${label}`,
    result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message
    }))
  );
}
