import type { Box, MeasuredPicture, MeasuredText, PageMeasure } from "./types";

/** Elements whose text people never see. */
const TEXTLESS_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "HEAD", "TITLE"]);
const OPAQUE_TAGS = new Set(["IFRAME", "FRAME", "OBJECT", "EMBED", "CANVAS", "VIDEO"]);
/** Inputs whose value is a label the page wrote, not something a person typed. */
const LABEL_INPUT_TYPES = new Set(["button", "submit", "reset", "image", "hidden"]);
const CHOICE_INPUT_TYPES = new Set(["checkbox", "radio"]);

/** Gives each element of the live page a number without writing to the page. */
export class ElementIds {
  private readonly ids = new WeakMap<Element, number>();
  private next = 1;

  idOf(element: Element): number {
    let id = this.ids.get(element);
    if (id === undefined) {
      id = this.next;
      this.next += 1;
      this.ids.set(element, id);
    }
    return id;
  }
}

/** The element's shadow root, closed ones too where Chrome lets an extension see them. */
function shadowRootOf(element: Element): ShadowRoot | null {
  const { dom } = (globalThis as { chrome?: { dom?: typeof chrome.dom } }).chrome ?? {};
  return dom && element instanceof HTMLElement
    ? dom.openOrClosedShadowRoot(element)
    : element.shadowRoot;
}

function* elementsUnder(root: ParentNode): Generator<Element> {
  for (const element of root.children) {
    if (TEXTLESS_TAGS.has(element.tagName.toUpperCase())) continue;
    yield element;
    const shadow = shadowRootOf(element);
    if (shadow) yield* elementsUnder(shadow);
    yield* elementsUnder(element);
  }
}

function isShown(element: Element): boolean {
  return typeof element.checkVisibility !== "function"
    ? true
    : element.checkVisibility({ visibilityProperty: true });
}

function ownTextNodes(element: Element): Text[] {
  return [...element.childNodes].filter(
    (node): node is Text =>
      node.nodeType === Node.TEXT_NODE && (node.nodeValue ?? "").trim() !== "",
  );
}

export function holdsValue(element: Element): boolean {
  if (element instanceof HTMLInputElement) {
    if (LABEL_INPUT_TYPES.has(element.type)) return false;
    return CHOICE_INPUT_TYPES.has(element.type) ? element.checked : element.value !== "";
  }
  if (element instanceof HTMLTextAreaElement) return element.value !== "";
  if (element instanceof HTMLSelectElement) return element.selectedIndex >= 0;
  const editable = element.getAttribute("contenteditable");
  return editable !== null && editable !== "false" && (element.textContent ?? "").trim() !== "";
}

/** Distance between the points where a box is tested for something in front of it. */
const PROBE_STEP = 8;

function isSolid(element: Element, view: Window): boolean {
  const { backgroundColor } = view.getComputedStyle(element);
  // Browsers write a color without transparency as rgb().
  if (!backgroundColor.startsWith("rgb(")) return false;
  for (let part: Element | null = element; part; part = part.parentElement) {
    const style = view.getComputedStyle(part);
    if (style.opacity !== "1" || style.filter !== "none" || style.mixBlendMode !== "normal")
      return false;
  }
  return true;
}

/**
 * True when solid parts of the page, such as an open dialog, hide all of the box. Any doubt
 * counts as visible, because what is visible gets covered in the screenshot.
 */
function isBehind(element: Element, rect: DOMRect, doc: Document): boolean {
  const view = doc.defaultView ?? window;
  if (typeof doc.elementsFromPoint !== "function") return false;
  const columns = Math.ceil(rect.width / PROBE_STEP);
  const rows = Math.ceil(rect.height / PROBE_STEP);
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const x = Math.min(rect.right - 1, rect.left + column * PROBE_STEP + 1);
      const y = Math.min(rect.bottom - 1, rect.top + row * PROBE_STEP + 1);
      const stack = doc.elementsFromPoint(x, y);
      const own = stack.indexOf(element);
      if (own < 0) return false;
      const inFront = stack.slice(0, own).filter((other) => !element.contains(other));
      if (!inFront.some((other) => isSolid(other, view))) return false;
    }
  }
  return true;
}

/**
 * Finds where text, form values and pictures sit. Reads the page and changes nothing. Parts
 * nobody sees because something is in front of them get no box: they are not in a picture of
 * the window as it is now.
 */
export function measurePage(doc: Document, ids: ElementIds): PageMeasure {
  const view = doc.defaultView ?? window;
  const scroll = { x: view.scrollX, y: view.scrollY };
  const toBox = (rect: DOMRect): Box => ({
    x: rect.x + scroll.x,
    y: rect.y + scroll.y,
    width: rect.width,
    height: rect.height,
  });
  const hasArea = (box: Box) => box.width > 0 && box.height > 0;

  const texts: MeasuredText[] = [];
  const values: Box[] = [];
  const pictures: MeasuredPicture[] = [];
  const opaque: Box[] = [];

  for (const element of elementsUnder(doc)) {
    if (!isShown(element)) continue;
    const rect = element.getBoundingClientRect();
    const box = toBox(rect);
    const shows = (part: DOMRect) => !isBehind(element, part, doc);
    if (holdsValue(element) && hasArea(box) && shows(rect)) values.push(box);
    if (OPAQUE_TAGS.has(element.tagName.toUpperCase()) && hasArea(box) && shows(rect))
      opaque.push(box);
    if (hasArea(box) && isPicture(element, view) && shows(rect))
      pictures.push({ id: ids.idOf(element), box });

    const own = ownTextNodes(element);
    if (own.length === 0) continue;
    const boxes: Box[] = [];
    let drawn = false;
    for (const node of own) {
      const range = doc.createRange();
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) {
        const textBox = toBox(rect);
        if (!hasArea(textBox)) continue;
        drawn = true;
        if (shows(rect)) boxes.push(textBox);
      }
    }
    if (drawn) texts.push({ id: ids.idOf(element), text: singleRun(element, own), boxes });
  }

  const root = doc.documentElement;
  return {
    texts,
    values,
    pictures,
    opaque,
    scroll,
    viewport: { width: view.innerWidth, height: view.innerHeight },
    pageSize: {
      width: Math.max(root.scrollWidth, view.innerWidth),
      height: Math.max(root.scrollHeight, view.innerHeight),
    },
  };
}

/** Each visible element whose text is one run, which is what a translation can take the place of. */
export function* textRuns(doc: Document): Generator<{ element: Element; node: Text }> {
  for (const element of elementsUnder(doc)) {
    const own = ownTextNodes(element);
    if (singleRun(element, own) === null || !isShown(element) || holdsValue(element)) continue;
    yield { element, node: own[0]! };
  }
}

/** The element's text, when no element inside it holds more text. */
function singleRun(element: Element, own: Text[]): string | null {
  const [only] = own;
  if (!only || own.length > 1) return null;
  return (element.textContent ?? "").trim() === only.data.trim() ? only.data : null;
}

function isPicture(element: Element, view: Window): boolean {
  const tag = element.tagName.toUpperCase();
  if (tag === "IMG" || tag === "IMAGE" || tag === "VIDEO") return true;
  return view.getComputedStyle(element).backgroundImage.includes("url(");
}
