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
import { describe, expect, it } from "vite-plus/test";

import { nextLetterCase, offsetAfterEdits, type LetterCaseOptions } from "./letter-case";

/** What each press shows. `[` and `]` mark the selection, and `|` a cursor. */
function presses(marked: string, count: number, options: Partial<LetterCaseOptions> = {}) {
  const from = marked.search(/[[|]/u);
  const to = marked.includes("|") ? from : marked.indexOf("]") - 1;
  let text = marked.replace(/[[\]|]/gu, "");
  let selection = { from, to };
  let run: NonNullable<ReturnType<typeof nextLetterCase>>["run"] | null = null;
  return Array.from({ length: count }, () => {
    const next = nextLetterCase(
      text,
      selection.from,
      selection.to,
      { locale: "en-US", ...options },
      run,
    );
    if (!next) return null;
    const { edits } = next;
    text = edits.reduceRight(
      (result, edit) => result.slice(0, edit.start) + edit.text + result.slice(edit.end),
      text,
    );
    selection = {
      from: offsetAfterEdits(edits, selection.from),
      to: offsetAfterEdits(edits, selection.to),
    };
    run = next.run;
    return text;
  });
}

describe("nextLetterCase", () => {
  it("goes through small letters, a first capital, a capital on each word and all capitals", () => {
    expect(presses("[annuler ma commande]", 4)).toEqual([
      "Annuler ma commande",
      "Annuler Ma Commande",
      "ANNULER MA COMMANDE",
      "annuler ma commande",
    ]);
  });

  it("changes something with every press on one word", () => {
    expect(presses("[annuler]", 3)).toEqual(["Annuler", "ANNULER", "annuler"]);
    expect(presses("[à]", 2)).toEqual(["À", "à"]);
  });

  it("changes only the word at the cursor, also at its end", () => {
    expect(presses("ma com|mande ici", 2)).toEqual(["ma Commande ici", "ma COMMANDE ici"]);
    expect(presses("ma commande|", 1)).toEqual(["ma Commande"]);
    expect(presses("|ma commande", 1)).toEqual(["Ma commande"]);
    expect(presses("dans l'or|dre", 1)).toEqual(["dans L'ordre"]);
  });

  it("does nothing without a letter to change", () => {
    expect(presses("", 1)).toEqual([null]);
    expect(presses("a  |  b", 1)).toEqual([null]);
    expect(presses("[注文をキャンセル]", 1)).toEqual([null]);
    expect(presses("[12,50 €]", 1)).toEqual([null]);
  });

  it("brings back a name with its own capitals", () => {
    expect(presses("mon iPh|one", 4)).toEqual([
      "mon iphone",
      "mon Iphone",
      "mon IPHONE",
      "mon iPhone",
    ]);
  });

  it("goes on from the first text, so capitals lose no letters", () => {
    expect(presses("[straße]", 3, { locale: "de-DE" })).toEqual(["Straße", "STRASSE", "straße"]);
    expect(presses("[καλημέρα]", 3, { locale: "el-GR" }).at(-1)).toBe("καλημέρα");
    expect(presses("[große straße]", 4, { locale: "de-DE" })).toEqual([
      "Große straße",
      "Große Straße",
      "GROSSE STRASSE",
      "große straße",
    ]);
  });

  it("uses the capitals of the language", () => {
    expect(presses("[iptal]", 1, { locale: "tr-TR" })).toEqual(["İptal"]);
    expect(presses("[ijs]", 1, { locale: "nl-NL" })).toEqual(["IJs"]);
    expect(presses("[გამარჯობა]", 1, { locale: "ka-GE" })).toEqual(["ᲒᲐᲛᲐᲠᲯᲝᲑᲐ"]);
    expect(presses("[ıptal]", 1, { locale: "tr_TR" })).toEqual(["Iptal"]);
    expect(presses("[iptal]", 1, { locale: "not a locale" })).toEqual(["Iptal"]);
  });

  it.each([
    ["{name}", "[{name} a payé]", ["{name} A Payé", "{name} A PAYÉ"]],
    ["tags", "[<b>payer</b> ici]", ["<b>Payer</b> ici", "<b>Payer</b> Ici", "<b>PAYER</b> ICI"]],
    ["printf", "[il reste %1$d jours, %s]", ["Il reste %1$d jours, %s"]],
    ["addresses", "[voir https://a.io/x ou a@b.io]", ["Voir https://a.io/x ou a@b.io"]],
    ["entities and line breaks", "[a&nbsp;b\\nc]", ["A&nbsp;b\\nc", "A&nbsp;B\\nC"]],
    ["a letter after a placeholder", "[{count}x jours]", ["{count}x Jours", "{count}X JOURS"]],
  ])("leaves %s alone", (_name, marked, expected) => {
    expect(presses(marked, expected.length)).toEqual(expected);
  });

  it("leaves plural syntax and the file's own placeholders alone", () => {
    const plural = "{count, plural, one {# jour} other {# jours}}";
    expect(presses(`[${plural} restants]`, 2)).toEqual([
      `${plural} Restants`,
      `${plural} RESTANTS`,
    ]);
    expect(presses("[bonjour $user$]", 2, { placeholderPatterns: [String.raw`\$\w+\$`] })).toEqual([
      "Bonjour $user$",
      "BONJOUR $user$",
    ]);
    expect(presses("bonjour {na|me}", 1)).toEqual([null]);
  });

  it("gives no capital after a number", () => {
    expect(presses("[5 articles, 2nd choix]", 3)).toEqual([
      "5 Articles, 2nd Choix",
      "5 ARTICLES, 2ND CHOIX",
      "5 articles, 2nd choix",
    ]);
  });
});
