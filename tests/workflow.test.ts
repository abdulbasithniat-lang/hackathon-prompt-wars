import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { dispatchAction } from "../lib/agents/supervisor";

describe("End-to-End Multi-Agent Recovery Workflow", () => {
  beforeEach(async () => {
    process.env.LOSTLINK_NO_DISK = "1";
    await dispatchAction({ action: "reset" });
  });

  it("runs bootstrap -> found (private stripped) -> lost -> verify -> single-use handover", async () => {
    const boot = await dispatchAction({ action: "bootstrap" });
    assert.equal(boot.ok, true);
    assert.equal(boot.metrics.found, 5);

    const foundRes = await dispatchAction({
      action: "found",
      category: "earbuds",
      buildingId: "aud",
      notes: "Black earbuds with red sticker inside case",
    });
    assert.equal(foundRes.ok, true);
    assert.equal((foundRes.foundItem as any).privateAttributes, undefined);
    assert.equal((foundRes.foundItem as any).embedding, undefined);

    const lostAt = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    const lostRes = await dispatchAction({
      action: "lost",
      rawText:
        "Lost my black leather wallet near the library around 2 PM. It has my college ID and a blue sticker inside.",
      category: "wallet",
      buildingId: "lib",
      lostAt,
    });
    assert.equal(lostRes.ok, true);
    assert.ok(lostRes.matches.length >= 2);
    assert.equal(lostRes.matches[0].foundItemId, "found_wallet_black_leather");
    assert.equal(lostRes.matches[0].band, "auto");
    assert.equal(lostRes.matches[1].foundItemId, "found_wallet_black_fabric");
    assert.equal(lostRes.matches[1].band, "review");

    const topMatchId = lostRes.matches[0].id;
    const qsRes = await dispatchAction({ action: "questions", matchId: topMatchId });
    assert.equal(qsRes.ok, true);
    assert.equal(qsRes.questions.length, 3);
    assert.equal((qsRes.questions[0] as any).expected, undefined);

    const passRes = await dispatchAction({
      action: "verify",
      matchId: topMatchId,
      answers: ["blue", "R", "torn"],
      includeAdmin: true,
    });
    assert.equal(passRes.ok, true);
    assert.equal(passRes.verdict, "pass");
    assert.ok(passRes.pickupCode);
    assert.ok(passRes.qrDataUrl);
    assert.equal(passRes.admin.metrics.pending, 1);

    const handover1 = await dispatchAction({
      action: "handover",
      pickupCode: passRes.pickupCode,
      includeAdmin: true,
    });
    assert.equal(handover1.ok, true);
    assert.equal(handover1.status, "recovered");
    assert.equal(handover1.admin.metrics.recovered, 1);

    // Pickup code must be single-use
    const handoverReuse = await dispatchAction({
      action: "handover",
      pickupCode: passRes.pickupCode,
    });
    assert.equal(handoverReuse.ok, false);
  });

  it("flags and locks claims after two failed verification attempts", async () => {
    await dispatchAction({ action: "seed" });
    const lostAt = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    const lostRes = await dispatchAction({
      action: "lost",
      rawText: "Lost black leather wallet near library with college ID",
      category: "wallet",
      buildingId: "lib",
      lostAt,
    });

    const matchId = lostRes.matches[0].id;
    const fail1 = await dispatchAction({
      action: "verify",
      matchId,
      answers: ["red", "Z", "broken"],
    });
    assert.equal(fail1.verdict, "fail");
    assert.equal(fail1.fraudFlag, false);

    const fail2 = await dispatchAction({
      action: "verify",
      matchId,
      answers: ["green", "X", "none"],
    });
    assert.equal(fail2.verdict, "fail");
    assert.equal(fail2.fraudFlag, true);

    const locked = await dispatchAction({
      action: "verify",
      matchId,
      answers: ["blue", "R", "torn"],
    });
    assert.equal(locked.ok, false);
    assert.equal(locked.locked, true);
  });
});
