import { nanoid } from "nanoid";
import QRCode from "qrcode";
import { addDoc } from "../store";
import type { NotificationRecord } from "../types";

/** Generate a single-use 6-character alphanumeric pickup code. */
export function createPickupCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

/** Render a PNG data-URL QR ticket for the pickup code. */
export async function createQr(code: string): Promise<string | null> {
  try {
    return await QRCode.toDataURL(code, {
      margin: 1,
      width: 220,
      color: {
        dark: "#14161c",
        light: "#ffffff",
      },
    });
  } catch {
    return null;
  }
}

/** Notification Agent: Persist an in-app user/desk notification. */
export async function notifyUser(input: {
  toUid: string;
  title: string;
  body: string;
  matchId: string;
}): Promise<NotificationRecord> {
  const notif: NotificationRecord = {
    id: `notif_${nanoid(8)}`,
    toUid: input.toUid,
    title: input.title,
    body: input.body,
    matchId: input.matchId,
    read: false,
    createdAt: new Date().toISOString(),
  };
  await addDoc("notifications", notif.id, notif);
  return notif;
}
