import { describe, expect, it } from "vite-plus/test";

import {
  formatIcuMessage,
  isValidIcuMessage,
  looksLikeIcuMessage,
  parseSampleValues,
  serializeSampleValues,
} from "./icu-format";

describe("formatIcuMessage", () => {
  it("fills simple arguments and keeps unknown ones", () => {
    expect(formatIcuMessage("Hi {name}, {missing}", "en", { name: "Alex" })).toBe(
      "Hi Alex, {missing}",
    );
  });

  it("picks plural forms by locale rules and renders #", () => {
    const message = "{count, plural, =0 {No items} one {# item} other {# items}}";
    expect(formatIcuMessage(message, "en", { count: "0" })).toBe("No items");
    expect(formatIcuMessage(message, "en", { count: "1" })).toBe("1 item");
    expect(formatIcuMessage(message, "en", { count: "1200" })).toBe("1,200 items");
  });

  it("uses each language's categories", () => {
    const message = "{n, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}";
    expect(formatIcuMessage(message, "pl", { n: "3" })).toBe("3 pliki");
    expect(formatIcuMessage(message, "pl", { n: "5" })).toBe("5 plików");
  });

  it("handles select, nested arguments and quoting", () => {
    const message =
      "{gender, select, female {She has {count, plural, one {# cat} other {# cats}}} other {They're '{'here'}'}}";
    expect(formatIcuMessage(message, "en", { gender: "female", count: "2" })).toBe(
      "She has 2 cats",
    );
    expect(formatIcuMessage(message, "en", {})).toBe("They're {here}");
  });

  it("returns unparseable or plain text unchanged", () => {
    expect(formatIcuMessage("{count, plural, one {x}}", "en", {})).toBe("{count, plural, one {x}}");
    expect(formatIcuMessage("Plain text", "en", {})).toBe("Plain text");
  });

  it("detects and validates messages", () => {
    expect(looksLikeIcuMessage("Hello {name}")).toBe(true);
    expect(looksLikeIcuMessage("Hello {{ name }}")).toBe(false);
    expect(isValidIcuMessage("{a, plural, other {x}}")).toBe(true);
    expect(isValidIcuMessage("{a, plural, one {x}")).toBe(false);
  });
});

describe("sample values", () => {
  it("parses and serializes name=value pairs", () => {
    const values = parseSampleValues("count=3, name = Alex, bad name=1, url=a=b");
    expect(values).toEqual({ count: "3", name: "Alex", url: "a=b" });
    expect(serializeSampleValues(values)).toBe("count=3, name=Alex, url=a=b");
  });
});
