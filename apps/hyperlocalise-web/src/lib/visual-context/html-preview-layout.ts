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
import type { HtmlPreviewTextWriter } from "@/lib/visual-context/html-preview-text";

/**
 * Checks whether a string still fits where a captured page shows it.
 *
 * Adapted from the localisation audit's layout checks (`audit-playwright-script.ts`), with two
 * differences. The audit asks whether an element clips its own content; here the text's line
 * boxes are followed up through every ancestor, because the box that cuts a label is often
 * not the mapped element. And the same nodes are measured with the source text first, in the
 * same frame, so a layout that already cut the source is not blamed on the translation.
 */

/** Text that ends less than this far outside its box is rounding, not overflow. */
const TOLERANCE_PX = 1;
/**
 * A line box is taller than its glyphs, so tight line heights put its empty edge outside the
 * box. Vertical overflow counts once it reaches this share of a line.
 */
const VERTICAL_TOLERANCE_LINES = 0.15;
const FONT_POLL_MS = 50;
const FONT_TIMEOUT_MS = 5_000;

export type HtmlPreviewUnknownReason =
  /** A font the text uses did not load or is not on this computer. */
  | "fonts"
  /** The text is hidden, rotated, clipped to a shape or missing, so its box says nothing. */
  | "geometry";

export type HtmlPreviewNodeOutcome =
  | { kind: "fits" }
  /** Part of the text is cut off, and the source text's is not. */
  | { kind: "clipped" }
  /** The text ends in an ellipsis, and the source text does not. */
  | { kind: "ellipsis" }
  /** The text runs outside its box or the screen, and the source text does not. */
  | { kind: "overflow" }
  /** The source text does not fit here either. */
  | { kind: "existing" }
  | { kind: "unknown"; reason: HtmlPreviewUnknownReason };

export type HtmlPreviewLayoutReport = ReadonlyMap<string, HtmlPreviewNodeOutcome>;

/** One measurement of one node, with one text. */
export type HtmlPreviewNodeGeometry =
  | { reliable: false }
  | {
      reliable: true;
      /** How an ancestor cuts the text, if one does. */
      cut: "clipped" | "ellipsis" | null;
      /** Text drawn outside its box, or beyond the sides of the screen. */
      spills: boolean;
      /** Nothing of the text is left to see. */
      hidden: boolean;
    };

export function compareHtmlPreviewGeometry(
  source: HtmlPreviewNodeGeometry,
  target: HtmlPreviewNodeGeometry,
): HtmlPreviewNodeOutcome {
  // Text the page hides even in the source, such as a closed panel or a label for screen
  // readers, has no layout to compare with.
  if (!source.reliable || !target.reliable || source.hidden) {
    return { kind: "unknown", reason: "geometry" };
  }
  if (target.cut && !source.cut) return { kind: target.cut };
  if (target.spills && !source.spills) return { kind: "overflow" };
  if (target.cut || target.spills) return { kind: "existing" };
  return { kind: "fits" };
}

type Box = { left: number; top: number; right: number; bottom: number };

/** The box around the element's drawn text, and the height of its tallest line. */
function textBox(element: Element): { box: Box; lineHeight: number } | null {
  const doc = element.ownerDocument;
  const walker = doc.createTreeWalker(element, 0x4 /* NodeFilter.SHOW_TEXT */);
  const range = doc.createRange();
  let box: Box | null = null;
  let lineHeight = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.data.trim()) continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) {
      if (rect.width === 0 || rect.height === 0) continue;
      lineHeight = Math.max(lineHeight, rect.height);
      box = box
        ? {
            left: Math.min(box.left, rect.left),
            top: Math.min(box.top, rect.top),
            right: Math.max(box.right, rect.right),
            bottom: Math.max(box.bottom, rect.bottom),
          }
        : { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    }
  }
  return box ? { box, lineHeight } : null;
}

/** Whether the element turns its content, so bounding boxes no longer follow its edges. */
function isRotated(style: CSSStyleDeclaration) {
  if (style.rotate && style.rotate !== "none") return true;
  if (!style.transform || style.transform === "none") return false;
  const matrix = new DOMMatrixReadOnly(style.transform);
  const epsilon = 1e-4;
  return !matrix.is2D || Math.abs(matrix.b) > epsilon || Math.abs(matrix.c) > epsilon;
}

/** Whether the element holds absolutely positioned descendants, even fixed ones. */
function containsFixed(style: CSSStyleDeclaration) {
  const set = (value: string | undefined) => Boolean(value && value !== "none");
  return (
    set(style.transform) ||
    set(style.translate) ||
    set(style.scale) ||
    set(style.perspective) ||
    set(style.filter) ||
    set(style.backdropFilter) ||
    /paint|layout|strict|content/.test(style.contain) ||
    /transform|perspective|filter/.test(style.willChange)
  );
}

function paddingBox(element: Element, style: CSSStyleDeclaration): Box {
  const rect = element.getBoundingClientRect();
  const { offsetWidth, offsetHeight } = element as HTMLElement;
  // Rects are after transforms, border widths before.
  const scaleX = offsetWidth ? rect.width / offsetWidth : 1;
  const scaleY = offsetHeight ? rect.height / offsetHeight : 1;
  const border = (width: string) => Number.parseFloat(width) || 0;
  return {
    left: rect.left + border(style.borderLeftWidth) * scaleX,
    top: rect.top + border(style.borderTopWidth) * scaleY,
    right: rect.right - border(style.borderRightWidth) * scaleX,
    bottom: rect.bottom - border(style.borderBottomWidth) * scaleY,
  };
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const isClip = (overflow: string) => overflow === "hidden" || overflow === "clip";
const isScroll = (overflow: string) => overflow === "auto" || overflow === "scroll";

/**
 * The element that holds the mapped element's text run. It can be a wrapper inside the mapped
 * element, with its own font and its own overflow.
 */
function textRunElement(element: Element): Element {
  const walker = element.ownerDocument.createTreeWalker(element, 0x4 /* NodeFilter.SHOW_TEXT */);
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (node.data.trim()) return node.parentElement ?? element;
  }
  return element;
}

/** Measures where the element's text ends up on the page as it is laid out now. */
export function measureHtmlPreviewNode(element: Element): HtmlPreviewNodeGeometry {
  const doc = element.ownerDocument;
  const view = doc.defaultView;
  const text = view ? textBox(element) : null;
  const run = textRunElement(element);
  if (!view || !text || getHidden(view, run)) return { reliable: false };

  const { box } = text;
  const toleranceX = TOLERANCE_PX;
  const toleranceY = Math.max(TOLERANCE_PX, text.lineHeight * VERTICAL_TOLERANCE_LINES);
  const root = doc.documentElement;
  const rootOverflow = view.getComputedStyle(root).overflowX;
  // `overflow` on <body> applies to the screen instead, unless <html> has its own.
  const bodyScrollsPage = rootOverflow === "visible";

  let cut: "clipped" | "ellipsis" | null = null;
  let spills = false;
  let hidden = false;
  /** Set between a positioned element and the ancestor it is placed in; those between do not clip it. */
  let escaping: "absolute" | "fixed" | null = null;
  let isTextContainer = true;

  for (let node: Element | null = run; node && node !== root; node = node.parentElement) {
    const style = view.getComputedStyle(node);
    if (escaping) {
      const contains =
        containsFixed(style) || (escaping === "absolute" && style.position !== "static");
      if (!contains) continue;
      escaping = null;
    }
    if (
      isRotated(style) ||
      (style.clipPath && style.clipPath !== "none") ||
      (style.writingMode && style.writingMode !== "horizontal-tb")
    ) {
      return { reliable: false };
    }
    if (style.position === "absolute" || style.position === "fixed") escaping = style.position;
    // Overflow does not apply to boxes that only wrap lines.
    if (style.display === "inline" || style.display === "contents") continue;

    const ownsText = isTextContainer;
    isTextContainer = false;
    if (node === doc.body && bodyScrollsPage) continue;

    const paintContained =
      /paint|strict|content/.test(style.contain) || style.contentVisibility === "auto";
    const clipsX = isClip(style.overflowX) || (paintContained && !isScroll(style.overflowX));
    const clipsY = isClip(style.overflowY) || (paintContained && !isScroll(style.overflowY));
    const inner = paddingBox(node, style);
    const outX = Math.max(inner.left - box.left, box.right - inner.right) > toleranceX;
    const outY = Math.max(inner.top - box.top, box.bottom - inner.bottom) > toleranceY;

    if (clipsX && outX) {
      cut ??= ownsText && style.textOverflow.includes("ellipsis") ? "ellipsis" : "clipped";
    }
    if (clipsY && outY) {
      const clamped = style.webkitLineClamp && style.webkitLineClamp !== "none";
      cut ??= clamped ? "ellipsis" : "clipped";
    }
    // What a box clips or scrolls takes no room outside it.
    if (clipsX || isScroll(style.overflowX)) {
      box.left = clamp(box.left, inner.left, inner.right);
      box.right = clamp(box.right, inner.left, inner.right);
    } else if (outX && inner.right > inner.left && node !== doc.body) {
      spills ||= isOutside(node, box, "x", toleranceX);
    }
    if (clipsY || isScroll(style.overflowY)) {
      box.top = clamp(box.top, inner.top, inner.bottom);
      box.bottom = clamp(box.bottom, inner.top, inner.bottom);
    } else if (outY && inner.bottom > inner.top && node !== doc.body) {
      spills ||= isOutside(node, box, "y", toleranceY);
    }
    if ((clipsX && box.right - box.left <= 1) || (clipsY && box.bottom - box.top <= 1)) {
      hidden = true;
    }
  }

  // The page scrolls down, so only its sides are an edge. The captured height is arbitrary.
  if (Math.max(-box.left, box.right - root.clientWidth) > toleranceX) {
    const pageOverflow =
      bodyScrollsPage && doc.body ? view.getComputedStyle(doc.body).overflowX : rootOverflow;
    if (isClip(pageOverflow)) {
      cut ??= "clipped";
      if (box.right <= 1 || box.left >= root.clientWidth - 1) hidden = true;
    } else {
      spills = true;
    }
  }
  return { reliable: true, cut: hidden ? (cut ?? "clipped") : cut, spills, hidden };
}

function isOutside(element: Element, box: Box, axis: "x" | "y", tolerance: number) {
  const outer = element.getBoundingClientRect();
  return axis === "x"
    ? Math.max(outer.left - box.left, box.right - outer.right) > tolerance
    : Math.max(outer.top - box.top, box.bottom - outer.bottom) > tolerance;
}

function getHidden(view: Window, element: Element) {
  if (view.getComputedStyle(element).visibility !== "visible") return true;
  return typeof element.checkVisibility === "function" && !element.checkVisibility();
}

const GENERIC_FONTS = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "math",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
]);
/** Fonts a page names for the systems that have them, expecting others to skip them. */
const PLATFORM_FONTS = new Set([
  "-apple-system",
  "blinkmacsystemfont",
  "sf pro text",
  "sf pro display",
  "sf mono",
  "sfmono-regular",
  "segoe ui",
  "helvetica neue",
  "helvetica",
  "arial",
  "menlo",
  "monaco",
  "consolas",
  "liberation mono",
  "courier new",
]);
/** Also skipped, but only after one of the above: alone, these are fonts a page brings. */
const SYSTEM_STACK_FONTS = new Set([
  "roboto",
  "oxygen",
  "oxygen-sans",
  "ubuntu",
  "cantarell",
  "fira sans",
  "droid sans",
  "noto sans",
  "open sans",
]);

export function parseHtmlPreviewFontFamilies(value: string): string[] {
  return (value.match(/"[^"]*"|'[^']*'|[^,]+/g) ?? [])
    .map((name) =>
      name
        .trim()
        .replace(/^["']|["']$/g, "")
        .toLowerCase(),
    )
    .filter(Boolean);
}

/**
 * Whether the text is drawn in a fallback because the font the page asks for is missing.
 * `declared` is the state of the page's own `@font-face` rules by family; `installed` tells
 * whether this computer has a font.
 */
export function isHtmlPreviewFontMissing(
  fontFamily: string,
  declared: ReadonlyMap<string, "ok" | "error">,
  installed: (family: string) => boolean,
): boolean {
  let systemStack = false;
  for (const family of parseHtmlPreviewFontFamilies(fontFamily)) {
    if (GENERIC_FONTS.has(family)) return false;
    const face = declared.get(family);
    if (face) return face === "error";
    if (installed(family)) return false;
    if (PLATFORM_FONTS.has(family)) systemStack = true;
    else if (!systemStack || !SYSTEM_STACK_FONTS.has(family)) return true;
  }
  return false;
}

function declaredFonts(doc: Document) {
  const declared = new Map<string, "ok" | "error">();
  doc.fonts?.forEach((face) => {
    const family = parseHtmlPreviewFontFamilies(face.family)[0];
    if (!family) return;
    if (face.status === "error") declared.set(family, "error");
    else if (!declared.has(family)) declared.set(family, "ok");
  });
  return declared;
}

/** Tells an installed font from a fallback by its widths. Uses the page's own fonts, not the editor's. */
function installedFontProbe(doc: Document) {
  const context = doc.createElement("canvas").getContext?.("2d") ?? null;
  const known = new Map<string, boolean>();
  const width = (font: string) => {
    if (!context) return 0;
    context.font = `72px ${font}`;
    return context.measureText("mmMwWLliI0O&1").width;
  };
  return (family: string) => {
    let result = known.get(family);
    if (result === undefined) {
      const name = `"${family.replaceAll('"', "")}"`;
      result = ["monospace", "serif", "sans-serif"].some(
        (fallback) => width(`${name}, ${fallback}`) !== width(fallback),
      );
      known.set(family, result);
    }
    return result;
  };
}

function areFontsLoading(doc: Document) {
  let loading = doc.fonts?.status === "loading";
  doc.fonts?.forEach((face) => {
    loading ||= face.status === "loading";
  });
  return loading;
}

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/**
 * Lays the page out with the source text, then with the translation, and compares where the
 * string's nodes end up. Each comparison runs without yielding, so the source never shows.
 * Text can ask for a font the page has not needed before, so a comparison only counts when
 * no font was loading around it. Resolves to `null` once aborted.
 */
export async function checkHtmlPreviewLayout(input: {
  doc: Document;
  writer: HtmlPreviewTextWriter;
  /** The captured width. A frame of any other width would answer for another layout. */
  viewportWidth: number;
  activeNodeIds: ReadonlySet<string>;
  source: { texts: ReadonlyMap<string, string>; locale: string };
  target: { texts: ReadonlyMap<string, string>; locale: string };
  signal: AbortSignal;
}): Promise<HtmlPreviewLayoutReport | null> {
  const { doc, writer, activeNodeIds, signal } = input;
  const measure = (text: { texts: ReadonlyMap<string, string>; locale: string }) => {
    writer.apply({ ...text, activeNodeIds });
    const measured = new Map<string, { geometry: HtmlPreviewNodeGeometry; fontFamily: string }>();
    for (const id of activeNodeIds) {
      const element = writer.element(id);
      if (!element) continue;
      measured.set(id, {
        geometry: measureHtmlPreviewNode(element),
        // Read under each text: a page can pick its font by language or direction.
        fontFamily: doc.defaultView?.getComputedStyle(textRunElement(element)).fontFamily ?? "",
      });
    }
    return measured;
  };
  const compare = () => {
    const scroller = doc.scrollingElement;
    const scrollTop = scroller?.scrollTop ?? 0;
    const source = measure(input.source);
    const target = measure(input.target);
    if (scroller && scroller.scrollTop !== scrollTop) scroller.scrollTop = scrollTop;
    return { source, target };
  };
  const allUnknown = (reason: HtmlPreviewUnknownReason): HtmlPreviewLayoutReport =>
    new Map([...activeNodeIds].map((id) => [id, { kind: "unknown", reason }]));

  if (signal.aborted) return null;
  // The first pass makes the page ask for every font either text needs.
  compare();
  const deadline = Date.now() + FONT_TIMEOUT_MS;
  let measured: ReturnType<typeof compare>;
  do {
    await delay(FONT_POLL_MS);
    if (signal.aborted) return null;
    if (Date.now() > deadline) return allUnknown("fonts");
    measured = compare();
  } while (areFontsLoading(doc));

  // A frame in a collapsed panel has no size.
  if (doc.defaultView?.innerWidth !== input.viewportWidth) return allUnknown("geometry");

  const declared = declaredFonts(doc);
  const installed = installedFontProbe(doc);
  const report = new Map<string, HtmlPreviewNodeOutcome>();
  for (const id of activeNodeIds) {
    const source = measured.source.get(id);
    const target = measured.target.get(id);
    if (!source || !target) {
      report.set(id, { kind: "unknown", reason: "geometry" });
      continue;
    }
    const missingFont = [source, target].some(({ fontFamily }) =>
      isHtmlPreviewFontMissing(fontFamily, declared, installed),
    );
    report.set(
      id,
      missingFont
        ? { kind: "unknown", reason: "fonts" }
        : compareHtmlPreviewGeometry(source.geometry, target.geometry),
    );
  }
  return report;
}

/** The nodes to mark on the page: those the translation, not the page, made too small. */
export function htmlPreviewWarningNodeIds(report: HtmlPreviewLayoutReport): Set<string> {
  const ids = new Set<string>();
  for (const [id, { kind }] of report) {
    if (kind === "clipped" || kind === "ellipsis" || kind === "overflow") ids.add(id);
  }
  return ids;
}
