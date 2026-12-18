/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { parse } from "@formatjs/icu-messageformat-parser";
import { describe, expect, it } from "vite-plus/test";

import {
  parsePluralMessage,
  pluralFormFindings,
  pluralFormValues,
  pluralFormsFor,
  serializePluralForms,
} from "./content-editor-plural-forms";

const SOURCE =
  "{count, plural, =0 {No files waiting} one {# file waiting for {reviewer}} other {# files waiting for {reviewer}}}";

function source() {
  const parsed = parsePluralMessage(SOURCE, "icu");
  if (!parsed) {
    throw new Error("expected a plural");
  }
  return parsed;
}

describe("parsePluralMessage", () => {
  it("reads each form's text", () => {
    const parsed = source();
    expect(parsed.arg).toBe("count");
    expect(parsed.pluralType).toBe("plural");
    expect(parsed.forms.get("one")).toBe("# file waiting for {reviewer}");
    expect(parsed.forms.get("=0")).toBe("No files waiting");
  });

  it("reads selectordinal", () => {
    expect(
      parsePluralMessage("{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}")
        ?.pluralType,
    ).toBe("selectordinal");
  });

  it.each([
    [
      "text around the plural",
      "You have {count, plural, one {# item} other {# items}} in your cart",
    ],
    ["two plurals", "{a, plural, other {#}} {b, plural, other {#}}"],
    ["a select", "{gender, select, male {He} other {They}}"],
    ["plain text", "Hello"],
    ["broken braces", "{count, plural, one {# item} other {# items}"],
    ["an offset", "{count, plural, offset:1 one {#} other {#}}"],
  ])("leaves %s to the raw editor", (_, message) => {
    expect(parsePluralMessage(message)).toBeNull();
  });

  it("leaves i18next strings alone", () => {
    expect(parsePluralMessage(SOURCE, "i18next")).toBeNull();
  });
});

describe("pluralFormsFor", () => {
  it("gives Polish one, few, many and other after the exact match", () => {
    const forms = pluralFormsFor(source(), "pl-PL");
    expect(forms.map((form) => form.key)).toEqual(["=0", "one", "few", "many", "other"]);
    expect(forms.find((form) => form.key === "few")).toMatchObject({
      example: "2, 3, 4",
      sourceText: "# files waiting for {reviewer}",
      sourceFromOther: true,
    });
  });

  it("gives Arabic all six categories", () => {
    expect(
      pluralFormsFor(source(), "ar")
        .filter((form) => !form.isExact)
        .map((form) => form.key),
    ).toEqual(["zero", "one", "two", "few", "many", "other"]);
  });
});

describe("serializePluralForms", () => {
  it("round-trips valid ICU in CLDR order", () => {
    const parsed = source();
    const forms = pluralFormsFor(parsed, "pl-PL");
    const values = {
      other: "# pliku",
      many: "# plików",
      "=0": "Brak",
      few: "# pliki",
      one: "# plik",
    };
    const message = serializePluralForms(parsed, forms, values);
    expect(message).toBe(
      "{count, plural, =0 {Brak} one {# plik} few {# pliki} many {# plików} other {# pliku}}",
    );
    expect(() => parse(message)).not.toThrow();
    expect(pluralFormValues(message, parsed)).toEqual(values);
  });

  it("leaves empty forms out but keeps other", () => {
    const parsed = source();
    const forms = pluralFormsFor(parsed, "pl-PL");
    const message = serializePluralForms(parsed, forms, { one: "# plik" });
    expect(message).toBe("{count, plural, one {# plik} other {}}");
    expect(() => parse(message)).not.toThrow();
  });

  it("returns an empty string when every form is empty", () => {
    const parsed = source();
    expect(serializePluralForms(parsed, pluralFormsFor(parsed, "pl-PL"), { few: "  " })).toBe("");
  });
});

describe("pluralFormValues", () => {
  it("is null for a target the fields can't show", () => {
    expect(pluralFormValues("{other, plural, other {#}}", source())).toBeNull();
    expect(pluralFormValues("Some text", source())).toBeNull();
  });

  it("is empty for an untranslated string", () => {
    expect(pluralFormValues("", source())).toEqual({});
  });
});

describe("pluralFormFindings", () => {
  const forms = () => pluralFormsFor(source(), "pl-PL");
  const form = (key: string) => forms().find((entry) => entry.key === key)!;

  it("flags an empty form", () => {
    expect(pluralFormFindings(form("few"), " ")).toEqual([{ kind: "empty", severity: "error" }]);
  });

  it("points a lost placeholder at its form", () => {
    expect(pluralFormFindings(form("few"), "# pliki czekają")).toContainEqual({
      kind: "missing-token",
      severity: "error",
      token: "{reviewer}",
    });
  });

  it("flags broken braces", () => {
    expect(pluralFormFindings(form("few"), "# pliki {reviewer")).toContainEqual({
      kind: "syntax",
      severity: "error",
    });
  });

  it("warns about a lost # only when the form covers several numbers", () => {
    expect(pluralFormFindings(form("few"), "pliki {reviewer}")).toContainEqual({
      kind: "missing-pound",
      severity: "warning",
    });
    expect(pluralFormFindings(form("one"), "jeden plik {reviewer}")).toEqual([]);
  });
});
