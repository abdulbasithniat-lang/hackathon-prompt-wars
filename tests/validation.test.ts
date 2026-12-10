import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parseImageDataUrl,
  validateFoundInput,
  validateHandoverInput,
  validateLostInput,
  validateVerifyInput,
} from "../lib/validation";

describe("Input Validation & Security", () => {
  it("rejects empty found submission and invalid image data URLs", () => {
    const empty = validateFoundInput({});
    assert.equal(empty.ok, false);

    const badImg = parseImageDataUrl("data:image/svg+xml;base64,PHN2Zz4=");
    assert.equal(badImg, null);

    const goodImg = parseImageDataUrl("data:image/png;base64,iVBORw0KGgo=");
    assert.ok(goodImg);
    assert.equal(goodImg.mimeType, "image/png");
  });

  it("validates lost report text and maps not_sure safely", () => {
    const short = validateLostInput({ rawText: "hi" });
    assert.equal(short.ok, false);

    const ok = validateLostInput({
      rawText: "Lost my blue bottle near CS Block",
      category: "not_sure",
      buildingId: "cs",
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.data.category, undefined);
      assert.equal(ok.data.buildingId, "cs");
    }
  });

  it("validates verify answers and pickup codes", () => {
    assert.equal(validateVerifyInput({ matchId: "m1", answers: [] }).ok, false);
    assert.equal(
      validateVerifyInput({ matchId: "m1", answers: ["blue", "R", "torn"] }).ok,
      true
    );

    assert.equal(validateHandoverInput({ pickupCode: "ab" }).ok, false);
    const code = validateHandoverInput({ pickupCode: " lnk-7r2 " });
    assert.equal(code.ok, true);
    if (code.ok) assert.equal(code.data.pickupCode, "LNK7R2");
  });
});
