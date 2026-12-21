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
  mergePluralSuggestion,
  parsePluralMessage,
  pluralSuggestionCoverage,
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
    expect(pluralFormValues(message, parsed, forms)).toEqual(values);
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
  const forms = (locale = "pl-PL") => pluralFormsFor(source(), locale);

  it("is null for a target the fields can't show", () => {
    expect(pluralFormValues("{other, plural, other {#}}", source(), forms())).toBeNull();
    expect(pluralFormValues("Some text", source(), forms())).toBeNull();
  });

  it("is empty for an untranslated string", () => {
    expect(pluralFormValues("", source(), forms())).toEqual({});
  });

  // HL-1437: saving the fields writes back only the forms they show, so a target with
  // any other form opens raw rather than losing it on the first edit.
  it("is null when the target has an exact match the source doesn't", () => {
    const parsed = parsePluralMessage("{count, plural, one {# file} other {# files}}", "icu")!;
    const target = "{count, plural, =0 {Aucun fichier} one {# fichier} other {# fichiers}}";
    expect(pluralFormValues(target, parsed, pluralFormsFor(parsed, "fr-FR"))).toBeNull();
  });

  it("is null when the target has a category the locale doesn't use", () => {
    const target = "{count, plural, one {# fichier} few {# fichiers} other {# fichiers}}";
    expect(pluralFormValues(target, source(), forms("fr-FR"))).toBeNull();
  });

  it("reads a target whose forms are all shown", () => {
    const target = "{count, plural, =0 {Aucun} one {# fichier} other {# fichiers}}";
    expect(pluralFormValues(target, source(), forms("fr-FR"))).toEqual({
      "=0": "Aucun",
      one: "# fichier",
      other: "# fichiers",
    });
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

describe("plural suggestions", () => {
  const ITEMS = "{count, plural, one {# item} other {# items}}";
  const ENGLISH_SHAPED = "{count, plural, one {# element} other {# elementu}}";

  it("says which Polish forms an English-shaped match fills", () => {
    expect(pluralSuggestionCoverage(ITEMS, "icu", ENGLISH_SHAPED, "pl-PL")).toEqual({
      filled: ["one", "other"],
      missing: ["few", "many"],
    });
  });

  it("has nothing to say about text that is not one plural", () => {
    expect(pluralSuggestionCoverage(ITEMS, "icu", "# elementów", "pl-PL")).toBeNull();
    expect(pluralSuggestionCoverage("Hello", "icu", ENGLISH_SHAPED, "pl-PL")).toBeNull();
    expect(
      pluralSuggestionCoverage(ITEMS, "icu", "{n, plural, one {#} other {#}}", "pl-PL"),
    ).toBeNull();
  });

  it("keeps forms the translator wrote that the suggestion lacks", () => {
    const current = "{count, plural, few {# elementy} many {# elementów} other {old}}";
    expect(mergePluralSuggestion(ITEMS, "icu", current, ENGLISH_SHAPED, "pl-PL")).toBe(
      "{count, plural, one {# element} few {# elementy} many {# elementów} other {# elementu}}",
    );
  });

  it("keeps an exact case only the suggestion has", () => {
    const exactOne = "{count, plural, =1 {One item} other {# items}}";
    expect(mergePluralSuggestion(ITEMS, "icu", "", exactOne, "en-GB")).toBe(exactOne);
    expect(
      mergePluralSuggestion(
        ITEMS,
        "icu",
        "{count, plural, one {old} other {old}}",
        exactOne,
        "en-GB",
      ),
    ).toBe("{count, plural, =1 {One item} one {old} other {# items}}");
    // `=1` covers English `one`, so nothing is missing.
    expect(pluralSuggestionCoverage(ITEMS, "icu", exactOne, "en-GB")).toEqual({
      filled: ["=1", "other"],
      missing: [],
    });
  });

  it("leaves the missing forms empty on an untranslated string, for QA to flag", () => {
    expect(mergePluralSuggestion(ITEMS, "icu", "", ENGLISH_SHAPED, "pl-PL")).toBe(
      "{count, plural, one {# element} other {# elementu}}",
    );
  });

  it("drops forms the language never selects, and uses any other text as it is", () => {
    expect(
      mergePluralSuggestion(
        ITEMS,
        "icu",
        "",
        "{count, plural, one {# Element} few {x} other {# Elemente}}",
        "de-DE",
      ),
    ).toBe("{count, plural, one {# Element} other {# Elemente}}");
    expect(mergePluralSuggestion(ITEMS, "icu", "", "plain", "pl-PL")).toBe("plain");
  });
});
