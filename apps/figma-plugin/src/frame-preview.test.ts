import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

import {
  frameFidelity,
  localeDirection,
  PREVIEW_NODE_ATTRIBUTE,
  renderFramePreview,
  truncateUtf8,
  type FrameSnapshot,
  type PreviewNode,
} from "./frame-preview";
import { picture } from "./frame-preview-sandbox";
import { buildPreviewBundle, previewBundleFiles } from "./frame-preview-bundle";
import {
  FIXTURE_FILE_KEY,
  fixturePng,
  previewNode,
  productCardSnapshot,
  textStyle,
} from "./frame-preview.fixture";
import { readStoredZip } from "./zip-archive";

const GO_FIXTURE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../internal/previewbundle/testdata/fixtures/valid/figma-product-card",
);

function render(snapshot: FrameSnapshot = productCardSnapshot(), locale = "en-US") {
  return renderFramePreview({
    snapshot,
    fileKey: FIXTURE_FILE_KEY,
    locale,
    screenshotPath: "reference.png",
  });
}

function parse(html: string) {
  return new DOMParser().parseFromString(html, "text/html");
}

function layers(doc: Document, name: string) {
  return [...doc.querySelectorAll<HTMLElement>("[data-figma-layer]")].filter(
    (element) => element.dataset.figmaLayer === name,
  );
}

function pixels(value: string) {
  return Number.parseFloat(value);
}

/**
 * Walks the design and the page together and checks each element against the layer it
 * draws: absolute layers sit at the design's offset from their parent, and fixed sizes
 * match the design. Auto-layout children are placed by the browser from the layout.
 */
function compareToFrame(node: PreviewNode, element: HTMLElement, parent: PreviewNode | null) {
  expect(element.dataset.figmaLayer).toBe(node.name);
  const style = element.style;
  if (parent && (!parent.layout || node.absolute)) {
    expect(style.position).toBe("absolute");
    expect(pixels(style.left)).toBeCloseTo(node.box.x - parent.box.x, 2);
    expect(pixels(style.top)).toBeCloseTo(node.box.y - parent.box.y, 2);
  } else {
    expect(style.position).toBe("relative");
  }
  if (node.sizing.horizontal === "FIXED" && node.text?.autoResize !== "WIDTH_AND_HEIGHT") {
    expect(pixels(style.width)).toBeCloseTo(node.box.width, 2);
  }
  if (node.sizing.vertical === "FIXED" && node.text?.autoResize === "NONE") {
    expect(pixels(style.height)).toBeCloseTo(node.box.height, 2);
  }
  if (node.layout) {
    expect(style.display).toBe("flex");
    expect(style.flexDirection).toBe(node.layout.direction);
  }
  const children = [...element.children].filter(
    (child): child is HTMLElement => child instanceof HTMLElement && "figmaLayer" in child.dataset,
  );
  expect(children).toHaveLength(node.children.length);
  node.children.forEach((child, index) => compareToFrame(child, children[index]!, node));
}

describe("renderFramePreview", () => {
  it("draws the fixture frame where the original frame has each layer", () => {
    const snapshot = productCardSnapshot();
    const preview = render(snapshot);
    const doc = parse(preview.html);
    const root = doc.body.firstElementChild as HTMLElement;

    compareToFrame({ ...snapshot.root, box: { x: 0, y: 0, width: 360, height: 540 } }, root, null);
    expect(root.style.width).toBe("360px");
    expect(root.style.height).toBe("540px");
    expect(preview.fidelity).toBe("high");
    expect(
      doc.querySelector(`meta[name="hyperlocalise:design-fidelity"]`)?.getAttribute("content"),
    ).toBe("high");

    const [card] = layers(doc, "Card");
    expect(card!.style.padding).toBe("16px 16px 24px");
    expect(card!.style.rowGap).toBe("12px");
    expect(card!.style.overflow).toBe("hidden");
    expect(card!.style.boxShadow).toContain("0px 0px 0px 1px inset");

    const [title] = layers(doc, "Title");
    expect(title!.style.fontFamily).toContain("Inter");
    expect(title!.style.fontSize).toBe("24px");
    expect(title!.style.fontWeight).toBe("700");
    expect(title!.style.alignSelf).toBe("stretch");
    const [firstButton] = layers(doc, "Button");
    expect(firstButton!.style.flex).toBe("1 1 0px");
    expect(title!.textContent).toBe("Trail running shoes");

    const [photo] = layers(doc, "Photo");
    expect(photo!.tagName).toBe("IMG");
    expect(photo!.getAttribute("src")).toBe("images/layer-1.png");
  });

  it("maps every linked layer, keeping repeated strings as separate nodes", () => {
    const preview = render();
    const doc = parse(preview.html);
    expect(preview.manifest.nodes).toEqual([
      { id: "n1", key: "product.title", sourcePath: "locales/en.json" },
      { id: "n2", key: "product.price", sourcePath: "locales/en.json" },
      { id: "n3", key: "cart.add", sourcePath: "locales/en.json" },
      { id: "n4", key: "cart.add", sourcePath: "locales/en.json" },
    ]);
    for (const node of preview.manifest.nodes) {
      const elements = doc.querySelectorAll(`[${PREVIEW_NODE_ATTRIBUTE}="${node.id}"]`);
      expect(elements).toHaveLength(1);
      // The editor replaces one run of text in a mapped element.
      expect(elements[0]!.childElementCount).toBe(0);
    }
    const labels = layers(doc, "Label");
    expect(labels.map((label) => label.textContent)).toEqual(["Add to cart", "Add to cart"]);
    expect(labels[0]!.style.whiteSpace).toBe("pre");
  });

  it("describes the capture in the manifest with the reference image", () => {
    const { manifest } = render();
    expect(manifest).toMatchObject({
      format: "hlpreview",
      version: 1,
      source: {
        type: "figma",
        screenId: "figma:AbCdEf123456:1:1",
        title: "Product card",
        variant: "default",
      },
      locale: "en-US",
      direction: "ltr",
      viewport: { width: 360, height: 540 },
      screenshot: "reference.png",
    });
  });

  it("keeps unlinked mixed-style text as styled runs", () => {
    const doc = parse(render().html);
    const [badge] = layers(doc, "Badge");
    expect(badge!.hasAttribute(PREVIEW_NODE_ATTRIBUTE)).toBe(false);
    expect(badge!.style.position).toBe("absolute");
    expect(badge!.style.justifyContent).toBe("center");
    const spans = badge!.querySelectorAll("span span");
    expect([...spans].map((span) => span.textContent)).toEqual(["New ", "in"]);
    expect((spans[0] as HTMLElement).style.fontWeight).toBe("700");
  });

  it("labels approximate fidelity for missing fonts and unsupported effects", () => {
    const snapshot = productCardSnapshot();
    snapshot.issues = [
      { code: "missing_font", nodeId: "1:1", layerName: "Brand Sans Bold", geometry: false },
      { code: "unsupported_effect", nodeId: "1:2", layerName: "Card", geometry: false },
    ];
    const preview = render(snapshot);
    expect(preview.fidelity).toBe("approximate");
    expect(preview.html).toContain('content="approximate"');
    // Approximate pages still draw the design, not the reference image.
    expect(preview.html).not.toContain('src="reference.png"');
    expect(preview.manifest.nodes).toHaveLength(4);
  });

  it("uses the reference image when linked text is rotated", () => {
    const snapshot = productCardSnapshot();
    snapshot.issues = [
      { code: "transformed_text", nodeId: "1:4", layerName: "Title", geometry: true },
    ];
    const preview = render(snapshot);
    expect(preview.fidelity).toBe("reference");
    const doc = parse(preview.html);
    const root = doc.body.firstElementChild as HTMLElement;
    expect(root.querySelector("img")?.getAttribute("src")).toBe("reference.png");

    // Each linked layer is drawn over the image at its place in the frame, on the card.
    const [title] = layers(doc, "Title");
    expect(title!.getAttribute(PREVIEW_NODE_ATTRIBUTE)).toBe("n1");
    expect(title!.style.left).toBe("40px");
    expect(title!.style.top).toBe("332px");
    expect(title!.style.width).toBe("280px");
    expect(title!.style.height).toBe("32px");
    expect(title!.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(preview.manifest.nodes.map((node) => node.key)).toEqual([
      "product.title",
      "product.price",
      "cart.add",
      "cart.add",
    ]);
    expect(layers(doc, "Photo")).toHaveLength(0);
  });

  it("escapes text, layer names and font families", () => {
    const snapshot = productCardSnapshot();
    snapshot.root.children = [
      previewNode({
        id: "2:1",
        name: '"><script>alert(1)</script>',
        kind: "text",
        box: { x: 0, y: 0, width: 100, height: 20 },
        text: {
          characters: "<img src=x onerror=alert(1)>",
          segments: [
            {
              characters: "<img src=x onerror=alert(1)>",
              style: textStyle({ fontFamily: 'Evil"; background: url(https://x)' }),
            },
          ],
          align: "LEFT",
          verticalAlign: "TOP",
          autoResize: "NONE",
          maxLines: null,
          link: { key: "evil", sourcePath: null },
        },
      }),
    ];
    const preview = render(snapshot);
    const doc = parse(preview.html);
    expect(doc.querySelector("script")).toBeNull();
    expect(doc.querySelector("img")).toBeNull();
    const element = doc.querySelector(`[${PREVIEW_NODE_ATTRIBUTE}="n1"]`) as HTMLElement;
    expect(element.textContent).toBe("<img src=x onerror=alert(1)>");
    expect(element.style.background).toBe("");
    expect(preview.manifest.nodes).toEqual([{ id: "n1", key: "evil" }]);
  });

  it("keeps Figma's layer order on a right-to-left page", () => {
    const preview = render(productCardSnapshot(), "ar");
    expect(preview.manifest.direction).toBe("rtl");
    const doc = parse(preview.html);
    expect(doc.documentElement.getAttribute("dir")).toBe("rtl");
    // The frame lays out left to right as in Figma; each text run takes its own direction.
    expect((doc.body.firstElementChild as HTMLElement).style.direction).toBe("ltr");
    const [title] = layers(doc, "Title");
    expect(title!.getAttribute("style")).toContain("unicode-bidi: plaintext");

    const snapshot = productCardSnapshot();
    snapshot.issues = [
      { code: "transformed_text", nodeId: "1:4", layerName: "Title", geometry: true },
    ];
    const reference = parse(render(snapshot, "he").html);
    expect((reference.body.firstElementChild as HTMLElement).style.direction).toBe("ltr");
  });

  it("keeps minimum and maximum sizes, so long text wraps at the design's limit", () => {
    const snapshot = productCardSnapshot();
    const [card] = snapshot.root.children;
    const actions = card!.children.find((child) => child.name === "Actions")!;
    const button = actions.children[0]!;
    button.sizing = { horizontal: "HUG", vertical: "HUG" };
    button.limits = { minWidth: 96, maxWidth: 160, minHeight: null, maxHeight: 64 };
    const label = button.children[0]!;
    label.limits = { minWidth: null, maxWidth: 128, minHeight: null, maxHeight: null };
    const doc = parse(render(snapshot).html);
    const [first] = layers(doc, "Button");
    expect(first!.style.minWidth).toBe("96px");
    expect(first!.style.maxWidth).toBe("160px");
    expect(first!.style.maxHeight).toBe("64px");
    const [firstLabel, secondLabel] = layers(doc, "Label");
    expect(firstLabel!.style.maxWidth).toBe("128px");
    expect(firstLabel!.style.whiteSpace).toBe("pre-wrap");
    expect(secondLabel!.style.whiteSpace).toBe("pre");
  });

  it("lets a limit override the zero minimum of a filling item", () => {
    const snapshot = productCardSnapshot();
    const actions = snapshot.root.children[0]!.children.find((child) => child.name === "Actions")!;
    actions.children[0]!.limits = {
      minWidth: 120,
      maxWidth: null,
      minHeight: null,
      maxHeight: null,
    };
    const [first] = layers(parse(render(snapshot).html), "Button");
    expect(first!.style.flex).toBe("1 1 0px");
    expect(first!.style.minWidth).toBe("120px");
  });

  it("shortens the title to the server's byte limit without splitting characters", () => {
    const snapshot = productCardSnapshot();
    snapshot.name = "商品卡片".repeat(60);
    const { manifest } = render(snapshot);
    const bytes = new TextEncoder().encode(manifest.source.title).length;
    expect(bytes).toBeLessThanOrEqual(512);
    expect(bytes).toBeGreaterThan(509);
    expect(manifest.source.title).toBe("商品卡片".repeat(60).slice(0, 170));
    expect(truncateUtf8("ab😀", 5)).toBe("ab");
    expect(truncateUtf8("short", 512)).toBe("short");
  });

  it("refuses frames larger than a capture viewport", () => {
    const snapshot = productCardSnapshot();
    snapshot.height = 12_000;
    expect(() => render(snapshot)).toThrow(/larger than 10000 px/);
  });
});

describe("localeDirection", () => {
  it.each([
    ["en-US", "ltr"],
    ["ar", "rtl"],
    ["he-IL", "rtl"],
    ["fa_IR", "rtl"],
    ["ku-Latn", "ltr"],
    ["pa-Arab", "rtl"],
  ])("%s is %s", (locale, direction) => {
    expect(localeDirection(locale)).toBe(direction);
  });
});

describe("picture", () => {
  it("drops the layer's opacity, which the exported picture already has", () => {
    const layer = previewNode({
      id: "3:1",
      name: "Icon",
      box: { x: 0, y: 0, width: 8, height: 8 },
      opacity: 0.5,
    });
    expect(picture(layer, "images/layer-1.png")).toMatchObject({
      kind: "image",
      image: "images/layer-1.png",
      opacity: 1,
    });
  });
});

describe("frameFidelity", () => {
  it("is high without issues", () => {
    expect(frameFidelity([])).toBe("high");
  });
});

describe("previewBundleFiles", () => {
  const input = () => ({
    snapshot: productCardSnapshot(),
    screenshot: { path: "reference.png", bytes: fixturePng() },
    images: [{ path: "images/layer-1.png", bytes: fixturePng() }],
    fileKey: FIXTURE_FILE_KEY,
    locale: "en-US",
  });

  it("zips the manifest, page, reference image and pictures", () => {
    const bundle = buildPreviewBundle(input());
    expect(bundle.fileName).toBe("Product-card.hlpreview.zip");
    const entries = readStoredZip(bundle.bytes);
    expect(entries.map((entry) => entry.path)).toEqual([
      "manifest.json",
      "index.html",
      "reference.png",
      "images/layer-1.png",
    ]);
    const manifest = JSON.parse(new TextDecoder().decode(entries[0]!.bytes)) as {
      nodes: unknown[];
    };
    expect(manifest.nodes).toHaveLength(4);
  });

  it("refuses a frame that needs more files than an upload accepts", () => {
    const images = Array.from({ length: 1998 }, (_, index) => ({
      path: `images/layer-${index + 1}.png`,
      bytes: fixturePng(),
    }));
    expect(() => buildPreviewBundle({ ...input(), images })).toThrow(
      /2001 files, more than the 2000/,
    );
  });

  it("refuses a frame with more linked layers than an upload maps", () => {
    const snapshot = productCardSnapshot();
    snapshot.root.children = Array.from({ length: 5001 }, (_, index) =>
      previewNode({
        id: `9:${index}`,
        name: "Label",
        kind: "text",
        box: { x: 0, y: 0, width: 10, height: 10 },
        text: {
          characters: "x",
          segments: [{ characters: "x", style: textStyle() }],
          align: "LEFT",
          verticalAlign: "TOP",
          autoResize: "NONE",
          maxLines: null,
          link: { key: "repeated", sourcePath: null },
        },
      }),
    );
    expect(() => buildPreviewBundle({ ...input(), snapshot })).toThrow(/5001 linked layers/);
  });

  it("matches the bundle go-svc validates in its fixtures", () => {
    // UPDATE_FIGMA_PREVIEW_FIXTURE=1 rewrites the Go fixture after an intended change.
    const { files } = previewBundleFiles(input());
    if (process.env.UPDATE_FIGMA_PREVIEW_FIXTURE === "1") {
      for (const file of files) {
        const target = path.join(GO_FIXTURE_DIR, file.path);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, file.bytes);
      }
    }
    expect(existsSync(GO_FIXTURE_DIR)).toBe(true);
    const committed = readdirSync(GO_FIXTURE_DIR, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path
          .relative(GO_FIXTURE_DIR, path.join(entry.parentPath, entry.name))
          .split(path.sep)
          .join("/"),
      )
      .sort();
    expect(committed).toEqual(files.map((file) => file.path).sort());
    for (const file of files) {
      const bytes = readFileSync(path.join(GO_FIXTURE_DIR, file.path));
      expect([...bytes], file.path).toEqual([...file.bytes]);
    }
  });
});
