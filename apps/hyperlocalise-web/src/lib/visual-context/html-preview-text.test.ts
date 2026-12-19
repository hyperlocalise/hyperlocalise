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
// @vitest-environment happy-dom

import { describe, expect, it } from "vite-plus/test";

import { HTML_PREVIEW_ACTIVE_ATTRIBUTE } from "./html-preview-document";
import { HtmlPreviewTextWriter, resolveHtmlPreviewTexts } from "./html-preview-text";

const nodes = [
  { id: "cta-1", key: "checkout.cta" },
  { id: "hint", key: "checkout.hint", sourcePath: "locales/en.json" },
  { id: "cta-2", key: "checkout.cta" },
  { id: "footer", key: "footer.legal" },
];

describe("resolveHtmlPreviewTexts", () => {
  const lookup = (key: string, sourcePath?: string) =>
    key === "checkout.hint" && sourcePath === "locales/en.json"
      ? { sourceText: "Free returns", targetText: "Retours gratuits" }
      : key === "footer.legal"
        ? { sourceText: "Terms apply", targetText: "" }
        : undefined;

  it("shows the draft in every node of the string and loaded translations elsewhere", () => {
    const texts = resolveHtmlPreviewTexts({
      nodes,
      activeNodeIds: new Set(["cta-1", "cta-2"]),
      active: { sourceText: "Buy now", targetText: "Acheter maintenant" },
      mode: "target",
      lookup,
    });
    expect(Object.fromEntries(texts)).toEqual({
      "cta-1": "Acheter maintenant",
      "cta-2": "Acheter maintenant",
      hint: "Retours gratuits",
      // No translation yet: the source, as the product would show it.
      footer: "Terms apply",
    });
  });

  it("falls back to the source for an empty draft and compares with the source", () => {
    const empty = resolveHtmlPreviewTexts({
      nodes,
      activeNodeIds: new Set(["cta-1"]),
      active: { sourceText: "Buy now", targetText: "  " },
      mode: "target",
    });
    expect(empty.get("cta-1")).toBe("Buy now");
    // A node of a string the editor has not loaded keeps its captured text.
    expect(empty.has("hint")).toBe(false);

    const source = resolveHtmlPreviewTexts({
      nodes,
      activeNodeIds: new Set(["cta-1"]),
      active: { sourceText: "Buy now", targetText: "Acheter" },
      mode: "source",
      lookup,
    });
    expect(source.get("cta-1")).toBe("Buy now");
    expect(source.get("hint")).toBe("Free returns");
  });

  it("keeps the captured text of a string whose translation is not loaded yet", () => {
    const notLoaded = (key: string) =>
      key === "footer.legal" ? { sourceText: "Terms apply", targetText: null } : undefined;
    const target = resolveHtmlPreviewTexts({
      nodes,
      activeNodeIds: new Set(["cta-1"]),
      active: { sourceText: "Buy now", targetText: "Acheter" },
      mode: "target",
      lookup: notLoaded,
    });
    expect(target.has("footer")).toBe(false);

    // The source is known, so the comparison still shows it.
    const source = resolveHtmlPreviewTexts({
      nodes,
      activeNodeIds: new Set(["cta-1"]),
      active: { sourceText: "Buy now", targetText: "Acheter" },
      mode: "source",
      lookup: notLoaded,
    });
    expect(source.get("footer")).toBe("Terms apply");
  });
});

function pageWith(body: string) {
  return new DOMParser().parseFromString(
    `<!DOCTYPE html><html lang="en"><head></head><body>${body}</body></html>`,
    "text/html",
  );
}

describe("HtmlPreviewTextWriter", () => {
  it("writes text into every node, marks the active ones and sets language and direction", () => {
    const doc = pageWith(
      `<button data-hl-node="cta-1">Buy now</button>` +
        `<a data-hl-node="cta-2"><svg data-icon></svg> <span>Buy now</span></a>` +
        `<p data-hl-node="hint">Free returns</p>`,
    );
    const writer = new HtmlPreviewTextWriter(doc);
    const result = writer.apply({
      texts: new Map([
        ["cta-1", "اشتر الآن"],
        ["cta-2", "اشتر الآن"],
      ]),
      activeNodeIds: new Set(["cta-1", "cta-2"]),
      locale: "ar",
    });

    expect(doc.documentElement.getAttribute("lang")).toBe("ar");
    expect(doc.documentElement.getAttribute("dir")).toBe("rtl");
    expect(doc.querySelector('[data-hl-node="cta-1"]')?.textContent).toBe("اشتر الآن");
    // The icon stays; only the text run changes.
    expect(doc.querySelector('[data-hl-node="cta-2"] svg')).not.toBeNull();
    expect(doc.querySelector('[data-hl-node="cta-2"] span')?.textContent).toBe("اشتر الآن");
    expect(
      [...doc.querySelectorAll(`[${HTML_PREVIEW_ACTIVE_ATTRIBUTE}]`)].map((element) =>
        element.getAttribute("data-hl-node"),
      ),
    ).toEqual(["cta-1", "cta-2"]);
    expect(result).toMatchObject({ missingActiveNodeIds: [], unsupportedActiveNodeIds: [] });
    expect(result.firstActiveElement?.getAttribute("data-hl-node")).toBe("cta-1");
  });

  it("writes a draft as text, never markup", () => {
    const doc = pageWith(`<p data-hl-node="n1">Hello</p>`);
    new HtmlPreviewTextWriter(doc).apply({
      texts: new Map([["n1", `<img src=x onerror="alert(1)"><b>bold</b>`]]),
      activeNodeIds: new Set(["n1"]),
      locale: "en",
    });
    const node = doc.querySelector('[data-hl-node="n1"]');
    expect(node?.childElementCount).toBe(0);
    expect(node?.textContent).toBe(`<img src=x onerror="alert(1)"><b>bold</b>`);
  });

  it("restores captured text and moves the highlight when the active string changes", () => {
    const doc = pageWith(`<p data-hl-node="a">One</p><p data-hl-node="b">Two</p>`);
    const writer = new HtmlPreviewTextWriter(doc);
    writer.apply({ texts: new Map([["a", "Un"]]), activeNodeIds: new Set(["a"]), locale: "fr" });
    writer.apply({ texts: new Map([["b", "Deux"]]), activeNodeIds: new Set(["b"]), locale: "fr" });

    expect(doc.querySelector('[data-hl-node="a"]')?.textContent).toBe("One");
    expect(doc.querySelector('[data-hl-node="b"]')?.textContent).toBe("Deux");
    expect(
      doc.querySelector('[data-hl-node="a"]')?.hasAttribute(HTML_PREVIEW_ACTIVE_ATTRIBUTE),
    ).toBe(false);
    expect(doc.documentElement.getAttribute("dir")).toBe("ltr");
  });

  it("reports rich text it cannot rewrite and nodes the page lacks", () => {
    const doc = pageWith(`<p data-hl-node="rich">Save <strong>50%</strong> today</p>`);
    const result = new HtmlPreviewTextWriter(doc).apply({
      texts: new Map([
        ["rich", "Économisez 50 %"],
        ["gone", "Parti"],
      ]),
      activeNodeIds: new Set(["rich", "gone"]),
      locale: "fr",
    });

    expect(result.unsupportedActiveNodeIds).toEqual(["rich"]);
    expect(result.missingActiveNodeIds).toEqual(["gone"]);
    // Rich text is left as captured rather than guessed at.
    expect(doc.querySelector('[data-hl-node="rich"]')?.innerHTML).toBe(
      "Save <strong>50%</strong> today",
    );
  });
});
