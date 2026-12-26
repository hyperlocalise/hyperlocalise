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
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, type Browser, type Page } from "playwright";
import { build } from "vite-plus";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";

import type * as DocumentModule from "./html-preview-document";
import type { HtmlPreviewNodeOutcome } from "./html-preview-layout";
import type * as LayoutModule from "./html-preview-layout";
import type * as TextModule from "./html-preview-text";

// Real layout only exists in a browser, so these run in Chromium, on the same sandboxed
// frame the Content Editor shows:
//   vp test --config vite.layout.config.ts src/lib/visual-context/html-preview-layout.browser.ts

type PreviewModules = typeof DocumentModule & typeof LayoutModule & typeof TextModule;
declare global {
  interface Window {
    preview: PreviewModules;
  }
}

const dir = path.dirname(fileURLToPath(import.meta.url));
const ENTRY = "\0preview-entry";

let browser: Browser;
let page: Page;

beforeAll(async () => {
  const output = await build({
    configFile: false,
    logLevel: "silent",
    resolve: { alias: { "@": path.resolve(dir, "../..") } },
    plugins: [
      {
        name: "preview-entry",
        resolveId: (id) => (id.endsWith("preview-entry") ? ENTRY : null),
        load: (id) =>
          id === ENTRY
            ? ["document", "layout", "text"]
                .map((name) => `export * from ${JSON.stringify(`${dir}/html-preview-${name}.ts`)};`)
                .join("\n")
            : null,
      },
    ],
    build: {
      write: false,
      minify: false,
      lib: { entry: "preview-entry", formats: ["iife"], name: "preview" },
    },
  });
  const [bundle] = Array.isArray(output) ? output : [output];
  const chunk = bundle && "output" in bundle ? bundle.output[0] : null;
  if (!chunk) throw new Error("The preview modules did not build");
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  page = await browser.newPage();
  await page.setContent("<!DOCTYPE html><body></body>");
  await page.addScriptTag({ content: chunk.code });
}, 60_000);

afterAll(async () => {
  await browser?.close();
});

type Case = {
  body: string;
  css?: string;
  source?: string;
  /** The drafts to check one after another in the same frame. */
  drafts: string[];
  locale?: string;
  width?: number;
  /** How far the panel scales the frame down. */
  scale?: number;
};

async function check(input: Case): Promise<HtmlPreviewNodeOutcome[][]> {
  return page.evaluate(
    async ({ body, css, source, drafts, locale, width, scale }) => {
      const { preview } = window;
      const html = `<!DOCTYPE html><html><head><style>
        body { margin: 0; font: 16px/1.5 sans-serif; } * { box-sizing: border-box; } ${css}
      </style></head><body>${body}</body></html>`;
      const built = preview.buildHtmlPreviewDocument({
        manifest: {
          source: { type: "html", screenId: "case" },
          locale: "en",
          viewport: { width, height: 300 },
          nodes: [],
        },
        files: new Map([
          [
            "index.html",
            {
              path: "index.html",
              kind: "html",
              contentType: "text/html",
              bytes: new TextEncoder().encode(html),
            },
          ],
        ]),
      });
      const frame = document.createElement("iframe");
      frame.setAttribute("sandbox", preview.HTML_PREVIEW_IFRAME_SANDBOX);
      frame.style.cssText = `border:0;width:${width}px;height:300px;transform:scale(${scale});transform-origin:0 0`;
      const loaded = new Promise((resolve) => frame.addEventListener("load", resolve));
      frame.srcdoc = built.html;
      document.body.append(frame);
      await loaded;
      try {
        const doc = frame.contentDocument!;
        const writer = new preview.HtmlPreviewTextWriter(doc);
        const ids = Array.from(doc.querySelectorAll("[data-hl-node]"), (node) =>
          node.getAttribute("data-hl-node")!,
        );
        const all = (text: string) => new Map(ids.map((id) => [id, text]));
        const results = [];
        for (const draft of drafts) {
          const report = await preview.checkHtmlPreviewLayout({
            doc,
            writer,
            viewportWidth: width,
            activeNodeIds: new Set(ids),
            source: { texts: all(source), locale: "en" },
            target: { texts: all(draft), locale },
            signal: new AbortController().signal,
          });
          results.push(ids.map((id) => report!.get(id)!));
          if (writer.element(ids[0]!)?.textContent?.trim() !== draft) {
            throw new Error("The draft was not left on the page");
          }
        }
        return results;
      } finally {
        frame.remove();
        built.dispose();
      }
    },
    { css: "", source: "Buy now", locale: "de", width: 375, scale: 1, ...input },
  );
}

/** The outcome of one node with one draft. */
async function outcome(input: Omit<Case, "drafts"> & { draft: string }) {
  const { draft, ...rest } = input;
  const [[result] = []] = await check({ ...rest, drafts: [draft] });
  return result?.kind;
}

const GERMAN = "Zahlungspflichtig bestellen";

describe("clipped and shortened text", () => {
  it("warns about a long German label and clears once it is shortened", async () => {
    const results = await check({
      css: "button{width:120px;height:32px;overflow:hidden;white-space:nowrap}",
      body: `<button data-hl-node="n1">Buy now</button>`,
      drafts: [GERMAN, "Kaufen"],
    });
    expect(results).toEqual([[{ kind: "clipped" }], [{ kind: "fits" }]]);
  });

  it("tells an ellipsis from a hard cut", async () => {
    const css =
      ".e{width:120px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis} .wrap{width:120px;overflow:hidden;white-space:nowrap}";
    const [results] = await check({
      css,
      body: `<div class="e" data-hl-node="n1">x</div>
        <div class="e"><span data-hl-node="n2">x</span></div>
        <div class="wrap"><div data-hl-node="n3">x</div></div>`,
      drafts: [GERMAN],
    });
    expect(results).toEqual([{ kind: "ellipsis" }, { kind: "ellipsis" }, { kind: "clipped" }]);
  });

  it("finds a cut by an ancestor's height once the text wraps", async () => {
    const input = {
      css: ".card{width:110px;height:30px;overflow:hidden} p{margin:0}",
      body: `<div class="card"><section><p data-hl-node="n1">Buy now</p></section></div>`,
    };
    expect(await outcome({ ...input, draft: GERMAN })).toBe("clipped");
    expect(await outcome({ ...input, draft: "Kaufen" })).toBe("fits");
  });

  it("finds a cut by a wrapper inside the mapped element", async () => {
    const [results] = await check({
      css: `button{width:300px} span{display:inline-block;width:100px;overflow:hidden;white-space:nowrap}
        .e{text-overflow:ellipsis}`,
      body: `<button data-hl-node="n1"><span>x</span></button>
        <button data-hl-node="n2"><i></i><span class="e">x</span></button>`,
      drafts: [GERMAN],
    });
    expect(results).toEqual([{ kind: "clipped" }, { kind: "ellipsis" }]);
  });

  it("follows line clamps", async () => {
    const input = {
      css: "p{margin:0;width:140px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}",
      body: `<p data-hl-node="n1">x</p>`,
    };
    expect(await outcome({ ...input, draft: "Jetzt zahlungspflichtig" })).toBe("fits");
    expect(await outcome({ ...input, draft: `${GERMAN} und kostenlos liefern lassen` })).toBe(
      "ellipsis",
    );
  });

  it("does not blame the translation for a layout that already cut the source", async () => {
    const css = "div{width:40px;overflow:hidden;white-space:nowrap}";
    const body = `<div data-hl-node="n1">x</div>`;
    expect(await outcome({ css, body, draft: GERMAN })).toBe("existing");
    expect(await outcome({ css, body, draft: "OK" })).toBe("fits");
  });
});

describe("visible overflow", () => {
  it("warns when text sticks out of its button or the screen", async () => {
    const [results] = await check({
      css: ".fixed{width:120px;white-space:nowrap} .wide{white-space:nowrap;margin-left:200px}",
      body: `<button class="fixed" data-hl-node="n1">x</button><p class="wide" data-hl-node="n2">x</p>`,
      drafts: [`${GERMAN} und bezahlen`],
    });
    expect(results).toEqual([{ kind: "overflow" }, { kind: "overflow" }]);
  });

  it("checks flex items that shrink, and those that refuse to", async () => {
    const [results] = await check({
      css: `.row{display:flex;width:200px;gap:8px} .row>*{white-space:nowrap}
        .shrink{min-width:0;overflow:hidden;text-overflow:ellipsis} .rigid{flex-shrink:0}
        .wrap{white-space:normal}`,
      body: `<div class="row"><span class="shrink" data-hl-node="n1">x</span><b>Icon</b></div>
        <div class="row"><span class="rigid" data-hl-node="n2">x</span><b>Icon</b></div>
        <div class="row"><span class="wrap" data-hl-node="n3">x</span><b>Icon</b></div>`,
      drafts: [`${GERMAN} heute`],
    });
    expect(results).toEqual([{ kind: "ellipsis" }, { kind: "overflow" }, { kind: "fits" }]);
  });
});

describe("text that is allowed to grow", () => {
  it("accepts wrapping, growing and scrolling", async () => {
    const [results] = await check({
      css: `.wrap{width:120px} .grow{display:inline-block;white-space:nowrap}
        .scroll{width:120px;overflow-x:auto;white-space:nowrap}
        .outer{width:130px;overflow:hidden}`,
      body: `<p class="wrap" data-hl-node="n1">x</p><button class="grow" data-hl-node="n2">x</button>
        <div class="outer"><div class="scroll" data-hl-node="n3">x</div></div>`,
      drafts: [GERMAN],
    });
    expect(results).toEqual([{ kind: "fits" }, { kind: "fits" }, { kind: "fits" }]);
  });

  it("ignores clipping by ancestors a positioned element escapes", async () => {
    const [results] = await check({
      css: `.clip{width:60px;height:24px;overflow:hidden} .tip{position:absolute;white-space:nowrap}
        .rel{position:relative}`,
      body: `<div class="clip"><span class="tip" data-hl-node="n1">x</span></div>
        <div class="clip rel" style="width:80px"><span class="tip" data-hl-node="n2">x</span></div>`,
      drafts: [GERMAN],
    });
    expect(results).toEqual([{ kind: "fits" }, { kind: "clipped" }]);
  });

  it("ignores subpixel rounding and tight line heights", async () => {
    // The box is narrower than the text by a fraction of a pixel, at several fractions.
    for (const missing of [0.1, 0.4, 0.6, 0.9]) {
      const width = await page.evaluate((text) => {
        const span = document.createElement("span");
        span.style.cssText = "font:16px/1.5 sans-serif;white-space:nowrap";
        span.textContent = text;
        document.body.append(span);
        const measured = span.getBoundingClientRect().width;
        span.remove();
        return measured;
      }, GERMAN);
      expect(
        await outcome({
          css: `div{width:${width - missing}px;overflow:hidden;white-space:nowrap}`,
          body: `<div data-hl-node="n1">x</div>`,
          draft: GERMAN,
        }),
      ).toBe("fits");
    }
    expect(
      await outcome({
        css: "div{line-height:1;overflow:hidden;font-family:serif}",
        body: `<div data-hl-node="n1">x</div>`,
        draft: "Übergröße",
      }),
    ).toBe("fits");
  });
});

describe("scripts", () => {
  it("measures Arabic right to left", async () => {
    const input = {
      css: ".b{width:110px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}",
      body: `<div class="b" data-hl-node="n1">x</div>`,
      locale: "ar",
    };
    expect(await outcome({ ...input, draft: "اشترِ الآن" })).toBe("fits");
    expect(await outcome({ ...input, draft: "أكمل عملية الشراء والدفع الآن بأمان" })).toBe(
      "ellipsis",
    );
    expect(
      await outcome({
        ...input,
        css: ".b{width:110px;overflow:hidden;white-space:nowrap}",
        draft: "أكمل عملية الشراء والدفع الآن بأمان",
      }),
    ).toBe("clipped");
  });

  it("lets CJK wrap between characters, and warns when it cannot", async () => {
    const draft = "今すぐ購入手続きに進んでください";
    const body = `<div class="b" data-hl-node="n1">x</div>`;
    expect(await outcome({ css: ".b{width:120px}", body, locale: "ja", draft })).toBe("fits");
    expect(
      await outcome({
        css: ".b{width:120px;height:30px;overflow:hidden}",
        body,
        locale: "ja",
        draft,
      }),
    ).toBe("clipped");
  });
});

describe("text that cannot be measured", () => {
  it("answers unknown for hidden ancestors, screen reader text and rotation", async () => {
    const [results] = await check({
      css: `.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
        .closed{height:0;overflow:hidden} .turn{transform:rotate(12deg)}`,
      body: `<div style="display:none"><p data-hl-node="n1">x</p></div>
        <div style="visibility:hidden"><p data-hl-node="n2">x</p></div>
        <div class="closed"><p data-hl-node="n3">x</p></div>
        <span class="sr" data-hl-node="n4">x</span>
        <div class="turn"><p data-hl-node="n5">x</p></div>
        <details><summary>More</summary><p data-hl-node="n6">x</p></details>`,
      drafts: [GERMAN],
    });
    expect(results).toEqual(Array(6).fill({ kind: "unknown", reason: "geometry" }));
  });

  it("answers unknown when the page's font is missing, not when a system stack skips one", async () => {
    const [results] = await check({
      css: `@font-face{font-family:Broken;src:url("blob:null/missing")}
        .broken{font-family:Broken,sans-serif} .absent{font-family:"Acme Brand Sans",sans-serif}
        .system{font-family:-apple-system,"Segoe UI",Roboto,sans-serif}`,
      body: `<p class="broken" data-hl-node="n1">x</p><p class="absent" data-hl-node="n2">x</p>
        <p class="system" data-hl-node="n3">x</p>`,
      drafts: ["Kaufen"],
    });
    expect(results).toEqual([
      { kind: "unknown", reason: "fonts" },
      { kind: "unknown", reason: "fonts" },
      { kind: "fits" },
    ]);
  });
});

describe("fonts of the text itself", () => {
  it("answers unknown when only a wrapper inside the mapped element misses its font", async () => {
    expect(
      await outcome({
        body: `<button data-hl-node="n1"><span style="font-family:MissingBrand,sans-serif">x</span></button>`,
        draft: "Kaufen",
      }),
    ).toBe("unknown");
  });

  it("answers unknown when only the source or only the translation misses its font", async () => {
    for (const lang of ["en", "de"]) {
      const [[result] = []] = await check({
        css: `p:lang(${lang}){font-family:MissingBrand,sans-serif}`,
        body: `<p data-hl-node="n1">x</p>`,
        drafts: ["Kaufen"],
      });
      expect(result).toEqual({ kind: "unknown", reason: "fonts" });
    }
  });
});

describe("captured viewports", () => {
  const story = {
    css: `.cta{width:240px;overflow:hidden;white-space:nowrap}
      @media (max-width:600px){.cta{width:120px}}`,
    body: `<button class="cta" data-hl-node="n1">Buy now</button>`,
    draft: GERMAN,
  };

  it.each([1, 0.5, 0.23])("measures at the captured width when scaled by %s", async (scale) => {
    expect(await outcome({ ...story, width: 375, scale })).toBe("clipped");
    expect(await outcome({ ...story, width: 1280, scale })).toBe("fits");
  });

  it("keeps the captured width on a page taller than the frame", async () => {
    // A classic scrollbar would take room from the 375px the button fills.
    expect(
      await outcome({
        css: ".fill{width:375px} .tall{height:2000px}",
        body: `<p class="fill" data-hl-node="n1">x</p><div class="tall"></div>`,
        draft: GERMAN,
      }),
    ).toBe("fits");
  });

  it("is not misled by transitions that start when the page turns right to left", async () => {
    expect(
      await outcome({
        css: `.b{width:300px;overflow:hidden;white-space:nowrap;transition:all 5s}
          [dir=rtl] .b{width:60px}`,
        body: `<div class="b" data-hl-node="n1">x</div>`,
        locale: "ar",
        draft: "أكمل عملية الشراء",
      }),
    ).toBe("clipped");
  });
});
