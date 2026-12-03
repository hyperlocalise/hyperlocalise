import { describe, expect, it } from "vite-plus/test";

import { buildPluralMessage, parsePluralForms, serializePluralForms } from "./plural-forms";
import { formatIcuMessage } from "./icu-format";
import {
  DEFAULT_UPLOAD_OPTIONS,
  mergeUploadOptions,
  normalizeMaxLengthPercent,
  parseLabels,
} from "./upload-options";

describe("upload options", () => {
  it("defaults missing or invalid values", () => {
    expect(mergeUploadOptions(null)).toEqual(DEFAULT_UPLOAD_OPTIONS);
    expect(
      mergeUploadOptions({ skipLocked: true, keyNaming: "weird", maxLengthPercent: 10 }),
    ).toMatchObject({ skipLocked: true, keyNaming: "id", maxLengthPercent: null });
  });

  it("cleans labels", () => {
    expect(parseLabels("checkout, Release 12, checkout, a/b, ")).toEqual([
      "checkout",
      "Release-12",
      "ab",
    ]);
  });

  it("bounds the character limit percent", () => {
    expect(normalizeMaxLengthPercent("130")).toBe(130);
    expect(normalizeMaxLengthPercent("20")).toBeNull();
    expect(normalizeMaxLengthPercent(5_000)).toBe(1_000);
    expect(normalizeMaxLengthPercent("")).toBeNull();
  });
});

describe("plural forms", () => {
  it("builds an ICU plural with quoted syntax", () => {
    const forms = { variable: "count", zero: "No {items}", one: "# item", other: "# items" };
    const message = buildPluralMessage(forms);
    expect(message).toBe("{count, plural, =0 {No '{'items'}'} one {# item} other {# items}}");
    expect(formatIcuMessage(message, "en", { count: "0" })).toBe("No {items}");
    expect(formatIcuMessage(message, "en", { count: "4" })).toBe("4 items");
  });

  it("round-trips and rejects bad data", () => {
    const forms = { variable: "n", one: "# file", other: "# files" };
    expect(parsePluralForms(serializePluralForms(forms))).toEqual(forms);
    expect(parsePluralForms(JSON.stringify({ variable: "1x", one: "a", other: "b" }))).toBeNull();
    expect(parsePluralForms("not json")).toBeNull();
  });
});
