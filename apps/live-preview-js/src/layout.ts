/**
 * Measures whether text fits where the page shows it.
 *
 * The text's line boxes are followed up through every ancestor that contains them, because the
 * box that cuts a label is often not the element that holds it. The page's own text is measured
 * in the same place first, so a layout that already cut it is not blamed on the translation.
 * The rules match the editor's check of saved previews (`html-preview-layout.ts` in
 * `apps/hyperlocalise-web`).
 */

/** Text that ends less than this far outside its box is rounding, not overflow. */
const TOLERANCE_PX = 1;
/** A line box is taller than its glyphs, so vertical overflow counts from this share of a line. */
const VERTICAL_TOLERANCE_LINES = 0.15;

export type LayoutOutcome = "fits" | "clipped" | "ellipsis" | "overflow" | "existing" | "unknown";

export type Geometry =
  | { reliable: false }
  | {
      reliable: true;
      /** How an ancestor cuts the text, if one does. */
      cut: "clipped" | "ellipsis" | null;
      /** Text drawn outside its box, or beyond the sides of the page. */
      spills: boolean;
      /** Nothing of the text is left to see. */
      hidden: boolean;
    };

export function compareGeometry(original: Geometry, draft: Geometry): LayoutOutcome {
  // Text the page hides anyway, such as a closed menu, has no layout to compare with.
  if (!original.reliable || !draft.reliable || original.hidden) return "unknown";
  if (draft.cut && !original.cut) return draft.cut;
  if (draft.spills && !original.spills) return "overflow";
  if (draft.cut || draft.spills) return "existing";
  return "fits";
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const isClip = (overflow: string) => overflow === "hidden" || overflow === "clip";
const isScroll = (overflow: string) => overflow === "auto" || overflow === "scroll";
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const isSet = (value: string | undefined) => Boolean(value && value !== "none");

function textBox(text: Text): { box: Box; lineHeight: number } | null {
  const range = text.ownerDocument.createRange();
  range.selectNodeContents(text);
  const rects = Array.from(range.getClientRects()).filter(
    ({ width, height }) => width > 0 && height > 0,
  );
  if (rects.length === 0) return null;
  const box = {
    left: Math.min(...rects.map((rect) => rect.left)),
    top: Math.min(...rects.map((rect) => rect.top)),
    right: Math.max(...rects.map((rect) => rect.right)),
    bottom: Math.max(...rects.map((rect) => rect.bottom)),
  };
  return { box, lineHeight: Math.max(...rects.map((rect) => rect.height)) };
}

/** Whether the element turns its content, so bounding boxes no longer follow its edges. */
function isRotated(style: CSSStyleDeclaration) {
  if (isSet(style.rotate)) return true;
  if (!isSet(style.transform)) return false;
  const matrix = new DOMMatrixReadOnly(style.transform);
  return !matrix.is2D || Math.abs(matrix.b) > 1e-4 || Math.abs(matrix.c) > 1e-4;
}

/** Whether the element holds positioned descendants, even fixed ones. */
function containsFixed(style: CSSStyleDeclaration) {
  return (
    isSet(style.transform) ||
    isSet(style.translate) ||
    isSet(style.scale) ||
    isSet(style.perspective) ||
    isSet(style.filter) ||
    isSet(style.backdropFilter) ||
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

/** Measures where the text ends up on the page as it is laid out now. */
export function measureText(text: Text): Geometry {
  const doc = text.ownerDocument;
  const view = doc.defaultView;
  const run = text.parentElement;
  if (!view || !run) return { reliable: false };
  const measured = textBox(text);
  if (!measured || view.getComputedStyle(run).visibility !== "visible") return { reliable: false };

  const { box } = measured;
  const toleranceY = Math.max(TOLERANCE_PX, measured.lineHeight * VERTICAL_TOLERANCE_LINES);
  const root = doc.documentElement;
  const rootOverflow = view.getComputedStyle(root).overflowX;
  // `overflow` on <body> applies to the page instead, unless <html> has its own.
  const bodyScrollsPage = rootOverflow === "visible";

  let cut: "clipped" | "ellipsis" | null = null;
  let spills = false;
  let hidden = false;
  /** Set between a positioned element and the ancestor it is placed in; those between do not clip it. */
  let escaping: "absolute" | "fixed" | null = null;
  let ownsText = true;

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
      isSet(style.clipPath) ||
      (style.writingMode && style.writingMode !== "horizontal-tb")
    ) {
      return { reliable: false };
    }
    if (style.position === "absolute" || style.position === "fixed") escaping = style.position;
    // Overflow does not apply to boxes that only wrap lines.
    if (style.display === "inline" || style.display === "contents") continue;

    const isTextContainer = ownsText;
    ownsText = false;
    if (node === doc.body && bodyScrollsPage) continue;

    const paintContained =
      /paint|strict|content/.test(style.contain) || style.contentVisibility === "auto";
    const clipsX = isClip(style.overflowX) || (paintContained && !isScroll(style.overflowX));
    const clipsY = isClip(style.overflowY) || (paintContained && !isScroll(style.overflowY));
    const inner = paddingBox(node, style);
    const outX = Math.max(inner.left - box.left, box.right - inner.right) > TOLERANCE_PX;
    const outY = Math.max(inner.top - box.top, box.bottom - inner.bottom) > toleranceY;

    if (clipsX && outX) {
      cut ??= isTextContainer && style.textOverflow.includes("ellipsis") ? "ellipsis" : "clipped";
    }
    if (clipsY && outY) cut ??= isSet(style.webkitLineClamp) ? "ellipsis" : "clipped";

    // What a box clips or scrolls takes no room outside it.
    if (clipsX || isScroll(style.overflowX)) {
      box.left = clamp(box.left, inner.left, inner.right);
      box.right = clamp(box.right, inner.left, inner.right);
    } else if (outX && inner.right > inner.left && node !== doc.body) {
      const outer = node.getBoundingClientRect();
      spills ||= Math.max(outer.left - box.left, box.right - outer.right) > TOLERANCE_PX;
    }
    if (clipsY || isScroll(style.overflowY)) {
      box.top = clamp(box.top, inner.top, inner.bottom);
      box.bottom = clamp(box.bottom, inner.top, inner.bottom);
    } else if (outY && inner.bottom > inner.top && node !== doc.body) {
      const outer = node.getBoundingClientRect();
      spills ||= Math.max(outer.top - box.top, box.bottom - outer.bottom) > toleranceY;
    }
    if ((clipsX && box.right - box.left <= 1) || (clipsY && box.bottom - box.top <= 1)) {
      hidden = true;
    }
  }
  const fixedToScreen = escaping === "fixed";

  // The page scrolls, so its sides are where it starts and ends, not where it is scrolled to.
  const scrollX = fixedToScreen ? 0 : view.scrollX;
  if (Math.max(-(box.left + scrollX), box.right + scrollX - root.clientWidth) > TOLERANCE_PX) {
    const pageOverflow =
      bodyScrollsPage && doc.body ? view.getComputedStyle(doc.body).overflowX : rootOverflow;
    if (isClip(pageOverflow)) {
      cut ??= "clipped";
      if (box.right + scrollX <= 1 || box.left + scrollX >= root.clientWidth - 1) hidden = true;
    } else {
      spills = true;
    }
  }
  return { reliable: true, cut: hidden ? (cut ?? "clipped") : cut, spills, hidden };
}
