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
import { describe, expect, it, vi } from "vite-plus/test";

import type { ContentEditorFilteredExportRow } from "./content-editor-filtered-export";
import { wholeTranslationText } from "./whole-translation-text";

/** A placeholder as the Go parsers write it. The hashes below come from those parsers. */
const mark = (name: string) => `\u001e${name}\u001f`;

function row(key: string, sourceText: string, targetText: string): ContentEditorFilteredExportRow {
  return { key, sourceText, targetText, sourceLocale: "en", targetLocale: "fr" };
}

describe("wholeTranslationText", () => {
  it("puts each translation on its own line, in the order of the file", async () => {
    const whole = await wholeTranslationText([
      row("title", "Your basket", "Votre panier"),
      row("lines", "One\nTwo", "Un\nDeux"),
      row("pay", "Pay now", "Payer"),
    ]);

    expect(whole).toEqual({
      text: "Votre panier\nUn\nDeux\nPayer",
      copied: 3,
      untranslated: 0,
      incomplete: 0,
    });
  });

  it("leaves out and counts strings without a translation", async () => {
    const whole = await wholeTranslationText([
      row("title", "Your basket", ""),
      row("pay", "Pay now", "Payer"),
      row("help", "Need a hand?", "  "),
    ]);

    expect(whole).toMatchObject({ text: "Payer", copied: 1, untranslated: 2 });
  });

  it("gives an empty text when nothing is translated", async () => {
    expect(await wholeTranslationText([row("title", "Your basket", "")])).toMatchObject({
      text: "",
      copied: 0,
      untranslated: 1,
    });
  });

  it("keeps the sentences of one paragraph together", async () => {
    const whole = await wholeTranslationText([
      row("intro#srx.0", "Hello.", "Bonjour."),
      row("intro#srx.1", " How are you?", "Comment ça va ?"),
      row("intro#srx.2", "\n", ""),
      row("next#srx.0", "Bye.", "Au revoir."),
      row("next#srx.1", " See you.", " À bientôt."),
    ]);

    expect(whole).toMatchObject({
      text: "Bonjour. Comment ça va ?\nAu revoir. À bientôt.",
      copied: 4,
      untranslated: 0,
    });
  });

  it("starts a new line where joined paragraphs meet", async () => {
    const whole = await wholeTranslationText([row("joined", "A B", `Un${mark("HLJNPH_0_1")}Deux`)]);
    expect(whole.text).toBe("Un\nDeux");
  });

  it("drops formatting tags, and turns a line break tag into a line break", async () => {
    const source = "First<br>second <b>bold</b><br />x";
    const target = `Premier${mark("HLHTPH_E0661A34CC11_0")}deuxième ${mark("HLHTPH_8E07BFEB98FA_1")}gras${mark("HLHTPH_9F8FE97F2115_2")}${mark("HLHTPH_8057BDC579FD_3")}x`;
    const loadSourceFile = vi.fn(async () => source);

    const whole = await wholeTranslationText([row("p", source, target)], loadSourceFile);

    expect(whole).toMatchObject({ text: "Premier\ndeuxième gras\nx", incomplete: 0 });
    expect(loadSourceFile).not.toHaveBeenCalled();
  });

  describe("links, code and variables", () => {
    const markdown =
      "# Set up\n\nSee the [guide](https://example.com/en) and run `npm install` first.\n\n```sh\nnpm run `x`\n```\n\nThen ![logo](a.png) open <https://a.example> now.\n";
    const guide = `Voir le ${mark("HLMDPH_8E6DFE8F53EA_0")}guide${mark("HLMDPH_7FD6DB3C4108_1")} et lancer ${mark("HLMDPH_70BCED5AF5A4_2")} d'abord.`;
    const logo = `Puis ${mark("HLMDPH_AC9E75BD99A2_0")}logo${mark("HLMDPH_708615AE65EF_1")} ouvrir ${mark("HLMDPH_FC956CAAB59F_2")} maintenant.`;

    it("reads them from a Markdown file", async () => {
      const whole = await wholeTranslationText(
        [row("p0", "See the guide", guide), row("p1", "Then the logo", logo)],
        async () => markdown,
      );

      expect(whole).toMatchObject({
        text: "Voir le [guide](https://example.com/en) et lancer `npm install` d'abord.\nPuis ![logo](a.png) ouvrir <https://a.example> maintenant.",
        incomplete: 0,
      });
    });

    it("reads a variable from a Liquid file, and drops the tags around it", async () => {
      const whole = await wholeTranslationText(
        [
          row(
            "p",
            "Hi",
            `Bonjour ${mark("HLLQPH_2701088B57BF_0")}, ${mark("HLHTPH_0420179F52CD_0")}merci${mark("HLHTPH_8D478171BE62_1")}`,
          ),
        ],
        async () => "<p>Hi {{ customer.name }}, <b>thanks</b></p>",
      );

      expect(whole).toMatchObject({ text: "Bonjour {{ customer.name }}, merci", incomplete: 0 });
    });

    it.each([
      ["cannot be read", () => Promise.reject(new Error("gone"))],
      ["has changed", () => Promise.resolve("Other text")],
    ])("still gives the text, and counts it, when the source file %s", async (_, load) => {
      const whole = await wholeTranslationText(
        [row("p0", "See the guide", guide), row("title", "Set up", "Installer")],
        load,
      );

      expect(whole).toMatchObject({ copied: 2, incomplete: 1 });
      expect(whole.text).toContain("guide");
      expect(whole.text).not.toContain("HLMDPH");
    });
  });
});
