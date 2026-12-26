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

import { dictationPhrases, fitSpokenText } from "./spoken-text";

const fit = (spoken: string, rest: Partial<Parameters<typeof fitSpokenText>[0]> = {}) =>
  fitSpokenText({
    spoken,
    before: "",
    after: "",
    sourceText: "Add to cart",
    locale: "fr",
    ...rest,
  });

describe("fitSpokenText", () => {
  it("drops the full stop the source doesn't have", () => {
    expect(fit("Ajouter au panier.")).toBe("Ajouter au panier");
    expect(fit("カートに追加。", { locale: "ja" })).toBe("カートに追加");
    expect(fit("कार्ट में जोड़ें।", { locale: "hi" })).toBe("कार्ट में जोड़ें");
  });

  it("keeps the punctuation the source has, and what the translator meant", () => {
    expect(fit("Votre panier est vide.", { sourceText: "Your cart is empty." })).toBe(
      "Votre panier est vide.",
    );
    expect(fit("Continuer ?")).toBe("Continuer ?");
    expect(fit("Chargement...")).toBe("Chargement...");
    expect(fit("Un. Deux.")).toBe("Un. Deux.");
  });

  it("drops it in the middle of a sentence", () => {
    expect(fit("vraiment.", { before: "C'est", after: " vide.", sourceText: "It is empty." })).toBe(
      " vraiment",
    );
  });

  it("puts a space only where words would touch", () => {
    expect(fit("panier", { before: "Ajouter au", after: "maintenant" })).toBe(" panier ");
    expect(fit("panier", { before: "Ajouter au ", after: ", merci" })).toBe("panier");
    expect(fit("panier", { before: "(" })).toBe("panier");
    expect(fit("aide", { before: "l'" })).toBe("aide");
    expect(fit("panier", { before: "<b>", after: "</b>" })).toBe("panier");
    expect(fit("articles", { before: "{count}" })).toBe(" articles");
    expect(fit("追加", { before: "カートに", after: "する", locale: "ja-JP" })).toBe("追加");
  });

  it("keeps it on one line", () => {
    expect(fit(" Ajouter\nau  panier ")).toBe("Ajouter au panier");
  });

  it("is empty when nothing was said", () => {
    expect(fit(" ", { before: "a", after: "b" })).toBe("");
    expect(fit(".", { before: "a", after: "b" })).toBe("");
  });
});

describe("dictationPhrases", () => {
  const term = (target: string, forbidden = false) => ({
    id: target,
    source: "cart",
    target,
    approved: true,
    forbidden,
  });

  it("gives each allowed term once", () => {
    expect(
      dictationPhrases([term("panier"), term(" panier "), term("chariot", true), term("")]),
    ).toEqual(["panier"]);
    expect(dictationPhrases(Array.from({ length: 150 }, (_, i) => term(`t${i}`)))).toHaveLength(
      100,
    );
  });
});
