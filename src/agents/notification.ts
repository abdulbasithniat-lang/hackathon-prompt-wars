import type { NotificationRecord } from "../types.js";
import type { Store } from "../store/repository.js";
import type { Logger } from "../lib/logger.js";

export interface MatchNotice {
  caseId: string;
  recipient: string;
  itemTitle: string;
  percent: number;
  band: "auto" | "review";
}

/**
 * Owns every outbound message the demo emits. Notifications are written to
 * the in-app inbox only; no contact details are logged. A production adapter
 * can fan the same records out to email/push without changing callers.
 */
export class NotificationAgent {
  constructor(
    private readonly store: Store,
    private readonly logger: Logger
  ) {}

  private async send(input: {
    caseId: string;
    recipient: string;
    title: string;
    body: string;
  }): Promise<NotificationRecord> {
    const record: NotificationRecord = {
      id: this.store.nextId("N"),
      caseId: input.caseId,
      recipient: input.recipient,
      channel: "in_app",
      title: input.title,
      body: input.body,
      createdAt: new Date().toISOString(),
      read: false
    };
    const saved = await this.store.createNotification(record);
    this.logger.info("Notification queued", {
      notificationId: saved.id,
      caseId: saved.caseId
    });
    return saved;
  }

  async matchFound(notice: MatchNotice): Promise<NotificationRecord> {
    const body =
      notice.band === "auto"
        ? `A ${notice.percent}% match was found for "${notice.itemTitle}". Open LostLink to prove ownership.`
        : `A possible ${notice.percent}% match for "${notice.itemTitle}" is waiting at the security desk for review.`;
    return this.send({
      caseId: notice.caseId,
      recipient: notice.recipient,
      title:
        notice.band === "auto"
          ? "Possible match — verify ownership"
          : "Possible match under review",
      body
    });
  }

  async matchDecision(
    caseId: string,
    recipient: string,
    itemTitle: string,
    decision: "approved" | "rejected"
  ): Promise<NotificationRecord> {
    return this.send({
      caseId,
      recipient,
      title:
        decision === "approved"
          ? "Match approved — verify ownership"
          : "Match not approved",
      body:
        decision === "approved"
          ? `The security desk approved the match for "${itemTitle}". Answer the private-detail questions to continue.`
          : `The security desk could not approve the match for "${itemTitle}". Contact the desk if you believe this is an error.`
    });
  }

  async ownershipVerified(
    caseId: string,
    recipient: string,
    itemTitle: string
  ): Promise<NotificationRecord> {
    return this.send({
      caseId,
      recipient,
      title: "Ownership verified",
      body: `You answered the private-detail questions for "${itemTitle}". Show the single-use pickup code at the desk to collect it.`
    });
  }

  async handoverComplete(
    caseId: string,
    recipient: string,
    itemTitle: string,
    desk: string
  ): Promise<NotificationRecord> {
    return this.send({
      caseId,
      recipient,
      title: "Item recovered",
      body: `"${itemTitle}" was handed over at ${desk}. The case is now closed.`
    });
  }
}
