import { describe, expect, it } from "vite-plus/test";

import {
  decodeKeyTag,
  encodeKeyTag,
  i18nextKeyTagger,
  stripKeyTags,
  TAG_END,
  TAG_START,
  tagMessages,
} from "./tagging";

describe("key tags", () => {
  it("round-trips keys and file paths, including non-ASCII", () => {
    const tag = encodeKeyTag("checkout.pay", "locales/en.json");
    expect(tag.startsWith(TAG_START) && tag.endsWith(TAG_END)).toBe(true);
    expect(decodeKeyTag(tag.slice(1, -1))).toEqual({
      key: "checkout.pay",
      filePath: "locales/en.json",
    });
    expect(decodeKeyTag(encodeKeyTag("héllo.世界").slice(1, -1))).toEqual({ key: "héllo.世界" });
  });

  it("rejects malformed tags", () => {
    expect(decodeKeyTag("")).toBeUndefined();
    expect(decodeKeyTag("​".repeat(7))).toBeUndefined();
    expect(decodeKeyTag("abcdefgh")).toBeUndefined();
  });

  it("strips tags back to the rendered text", () => {
    expect(stripKeyTags(`Pay${encodeKeyTag("a")} now${encodeKeyTag("b")}`)).toBe("Pay now");
  });
});

describe("tagMessages", () => {
  it("tags flat and nested catalogs after the ICU message", () => {
    const tagged = tagMessages({
      "cart.count": "{count, plural, one {# item} other {# items}}",
      checkout: { pay: "Pay" },
      list: ["a"],
    });
    expect(tagged["cart.count"]).toBe(
      `{count, plural, one {# item} other {# items}}${encodeKeyTag("cart.count")}`,
    );
    expect(tagged.checkout.pay).toBe(`Pay${encodeKeyTag("checkout.pay")}`);
    expect(tagged.list).toEqual(["a"]);
  });
});

describe("i18nextKeyTagger", () => {
  it("tags with the key and drops the namespace by default", () => {
    const tagger = i18nextKeyTagger();
    expect(tagger.process("Pay", ["common:checkout.pay"], {}, undefined)).toBe(
      `Pay${encodeKeyTag("checkout.pay")}`,
    );
    const withNamespace = i18nextKeyTagger({ includeNamespace: true });
    expect(withNamespace.process("Pay", "checkout.pay", { ns: "common" }, undefined)).toBe(
      `Pay${encodeKeyTag("common:checkout.pay")}`,
    );
  });
});
