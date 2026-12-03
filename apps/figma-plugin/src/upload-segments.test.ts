import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_UPLOAD_OPTIONS, type UploadOptions } from "./upload-options";
import {
  buildUploadSegments,
  isUntranslatable,
  layerContext,
  maxLengthFor,
  type UploadCandidate,
} from "./upload-segments";

function candidate(overrides: Partial<UploadCandidate>): UploadCandidate {
  return {
    nodeId: "1:1",
    text: "Pay now",
    existingKey: null,
    hidden: false,
    locked: false,
    layerName: "CTA",
    frameName: "Payment",
    pageName: "Checkout",
    ...overrides,
  };
}

function run(candidates: UploadCandidate[], options: Partial<UploadOptions> = {}) {
  let counter = 0;
  return buildUploadSegments(
    candidates,
    { ...DEFAULT_UPLOAD_OPTIONS, ...options },
    {
      usedKeys: new Set(candidates.map((entry) => entry.existingKey).filter(Boolean) as string[]),
      mintRandomKey: () => `figma.k.R${(counter += 1)}`,
    },
  );
}

describe("buildUploadSegments", () => {
  it("skips hidden, locked and untranslatable layers when asked", () => {
    const result = run(
      [
        candidate({ nodeId: "a", hidden: true }),
        candidate({ nodeId: "b", locked: true }),
        candidate({ nodeId: "c", text: "$19.99" }),
        candidate({ nodeId: "d", layerName: "#brand", text: "Acme" }),
        candidate({ nodeId: "e", text: "Continue" }),
      ],
      { skipHidden: true, skipLocked: true, skipUntranslatable: true },
    );
    expect(result.segments.map((segment) => segment.nodeId)).toEqual(["e"]);
    expect(result.stats).toMatchObject({
      skippedHidden: 1,
      skippedLocked: 1,
      skippedUntranslatable: 2,
    });
  });

  it("keeps hidden layers when the option is off", () => {
    const result = run([candidate({ hidden: true })], { skipHidden: false });
    expect(result.segments).toHaveLength(1);
  });

  it("gives a copied key with different text a key of its own", () => {
    const result = run([
      candidate({ nodeId: "a", existingKey: "figma.k.SAME", text: "Save" }),
      candidate({ nodeId: "b", existingKey: "figma.k.SAME", text: "Cancel" }),
    ]);
    expect(result.stats.rekeyed).toBe(1);
    expect(result.stamps).toEqual([{ nodeId: "b", key: "figma.k.R1" }]);
    expect(result.segments.map((segment) => segment.key)).toEqual(["figma.k.SAME", "figma.k.R1"]);
  });

  it("uploads one segment for a key shared by identical copies", () => {
    const result = run([
      candidate({ nodeId: "a", existingKey: "figma.k.SAME" }),
      candidate({ nodeId: "b", existingKey: "figma.k.SAME" }),
    ]);
    expect(result.segments).toHaveLength(1);
    expect(result.stats.rekeyed).toBe(0);
  });

  it("merges identical texts under the first key in sort order", () => {
    const result = run(
      [
        candidate({ nodeId: "a", existingKey: "figma.k.B", text: "Submit" }),
        candidate({ nodeId: "b", existingKey: "figma.k.A", text: "Submit " }),
      ],
      { mergeDuplicates: true },
    );
    expect(result.segments).toEqual([
      expect.objectContaining({ key: "figma.k.A", nodeId: "b", text: "Submit" }),
    ]);
    expect(result.stats.merged).toBe(1);
    expect(result.stamps).toEqual([]);
  });

  it("names new layers from the pattern and keeps names unique", () => {
    const result = run(
      [
        candidate({ nodeId: "a", layerName: "Pay Button" }),
        candidate({ nodeId: "b", layerName: "Pay Button", text: "Pay later" }),
      ],
      { keyNaming: "pattern", keyCase: "snake" },
    );
    expect(result.segments.map((segment) => segment.key)).toEqual([
      "figma.k.checkout.payment.pay_button",
      "figma.k.checkout.payment.pay_button_2",
    ]);
  });

  it("adds context and a character limit", () => {
    const result = run([candidate({ text: "Pay now" })], { maxLengthPercent: 150 });
    expect(result.segments[0]).toMatchObject({
      context: "Checkout › Payment › CTA",
      maxLength: 11,
    });
  });

  it("measures plural limits on the other form", () => {
    const result = run(
      [
        candidate({
          text: "{count, plural, one {# item} other {# items}}",
          limitText: "# items",
        }),
      ],
      { maxLengthPercent: 200 },
    );
    expect(result.segments[0]?.maxLength).toBe(14);
  });
});

describe("helpers", () => {
  it("leaves the layer name out of the context when it repeats the text", () => {
    expect(layerContext(candidate({ layerName: "Pay now" }))).toBe("Checkout › Payment");
  });

  it("detects text with nothing to translate", () => {
    expect(isUntranslatable({ text: "12 / 24", layerName: "x" })).toBe(true);
    expect(isUntranslatable({ text: "Résumé", layerName: "x" })).toBe(false);
  });

  it("returns no limit without a percentage", () => {
    expect(maxLengthFor("Hello", null)).toBeUndefined();
    expect(maxLengthFor("Hello", 130)).toBe(7);
  });
});
