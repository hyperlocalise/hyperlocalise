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

import {
  buildZendeskSourceFile,
  buildZendeskSourcePath,
  composeZendeskTranslation,
  existingZendeskEntries,
  zendeskSourceEntries,
} from "./item-document";

const article = {
  title: "Refunds & returns",
  body: '<p>Send it <a href="https://acme.test/back">back</a>.</p><ul><li>Free</li></ul>',
};

describe("articles", () => {
  const sourceContent = buildZendeskSourceFile("article", article);
  const entries = zendeskSourceEntries("article", sourceContent);

  it("keeps the title and body when nothing is translated", () => {
    expect(composeZendeskTranslation({ kind: "article", sourceContent, translations: {} })).toEqual(
      article,
    );
  });

  it("puts translations into the article's own HTML", () => {
    const french: Record<string, string> = {
      // Strings of an HTML file are written as in the file.
      "Refunds &amp; returns": "Remboursements &lt; 30 jours",
      Free: "Gratuit",
    };
    const translations = Object.fromEntries(
      Object.entries(entries).map(([key, text]) => [key, french[text] ?? text]),
    );
    expect(composeZendeskTranslation({ kind: "article", sourceContent, translations })).toEqual({
      title: "Remboursements < 30 jours",
      body: article.body.replace("Free", "Gratuit"),
    });
  });

  it("takes over a translation with the same paragraphs only", () => {
    const translated = { title: "Retours", body: article.body.replace("Free", "Gratuit") };
    const taken = existingZendeskEntries({
      kind: "article",
      sourceContent,
      translation: translated,
    });
    // Text that is the same in both languages was never translated.
    expect(Object.values(taken!).toSorted()).toEqual(["Gratuit", "Retours"]);
    expect(
      existingZendeskEntries({
        kind: "article",
        sourceContent,
        translation: { title: "Retours", body: "<p>Autre</p><p>texte</p><p>ici</p>" },
      }),
    ).toBeNull();
  });
});

describe("sections and categories", () => {
  it("has a name, and a description where there is one", () => {
    expect(JSON.parse(buildZendeskSourceFile("section", { title: "Orders", body: " " }))).toEqual({
      name: "Orders",
    });
    const sourceContent = buildZendeskSourceFile("category", { title: "Shop", body: "Buying" });
    expect(zendeskSourceEntries("category", sourceContent)).toEqual({
      name: "Shop",
      description: "Buying",
    });
    expect(
      composeZendeskTranslation({
        kind: "category",
        sourceContent,
        translations: { name: "Boutique", description: "Acheter" },
      }),
    ).toEqual({ title: "Boutique", body: "Acheter" });
  });

  it("takes over a name whose description is not translated yet", () => {
    const sourceContent = buildZendeskSourceFile("section", { title: "Orders", body: "All" });
    expect(
      existingZendeskEntries({
        kind: "section",
        sourceContent,
        translation: { title: "Commandes", body: "" },
      }),
    ).toEqual({ name: "Commandes" });
  });
});

describe("buildZendeskSourcePath", () => {
  const path = (title: string, kind: "article" | "section" = "article") =>
    buildZendeskSourcePath({ helpCenterSubdomain: "acme", kind, itemId: "12", title });

  it("names files by id and title", () => {
    expect(path("Réset your password?")).toBe("zendesk/acme/articles/12-re-set-your-password.html");
    expect(path("Orders", "section")).toBe("zendesk/acme/sections/12-orders.json");
    expect(path("日本語")).toBe("zendesk/acme/articles/12.html");
  });

  it("never ends a long name with a dash", () => {
    expect(path(`${"a".repeat(79)} b`)).toBe(`zendesk/acme/articles/12-${"a".repeat(79)}.html`);
  });
});
