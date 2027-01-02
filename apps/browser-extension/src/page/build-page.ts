import type { Box, Capture } from "../capture/types";

import { cleanAttributes, styleReferences } from "./clean-attributes";
import type { Edits } from "./edits";
import { maskText } from "./mask";
import type { Binding } from "./match-strings";

export const ID_ATTRIBUTE = "data-hl-capture-id";
export const NODE_ATTRIBUTE = "data-hl-node";
const TOKEN_PATTERN = /hl-asset-\d+/g;
/** Stands in for a hidden or missing picture. */
const PLACEHOLDER_COLOR = "#d4d4d8";

export type ManifestNode = { id: string; key: string; sourcePath?: string };

export type BuiltPage = {
  /** The page and stylesheets with everything hidden already gone. */
  files: Record<string, string>;
  nodes: ManifestNode[];
  /** Elements of the page that a node names. Strings elsewhere are in the screenshot alone. */
  bound: ReadonlySet<number>;
  /** Resources the page still uses. */
  tokens: string[];
  /** What to cover in the screenshot. */
  covers: Box[];
};

/** Every element of the page, those in shadow roots written as templates too. */
export function* allElements(root: ParentNode): Generator<Element> {
  for (const element of root.querySelectorAll("*")) {
    yield element;
    if (element instanceof HTMLTemplateElement) yield* allElements(element.content);
  }
}

function captureIdOf(element: Element): number | null {
  const id = element.getAttribute(ID_ATTRIBUTE);
  return id === null ? null : Number(id);
}

/** The capture ID of each element the page itself gives a key. */
export function pageKeysOf(capture: Capture): Map<number, { key: string; sourcePath?: string }> {
  const keys = new Map<number, { key: string; sourcePath?: string }>();
  const { snapshot } = capture;
  if (!snapshot) return keys;
  const nodes = new Map(snapshot.nodes.map((node) => [node.id, node]));
  const doc = new DOMParser().parseFromString(snapshot.files["index.html"] ?? "", "text/html");
  for (const element of allElements(doc)) {
    const node = nodes.get(element.getAttribute(NODE_ATTRIBUTE) ?? "");
    const id = captureIdOf(element);
    if (node && id !== null) keys.set(id, node);
  }
  return keys;
}

/** The IDs of these elements and of everything inside them. */
function idsWithin(doc: Document, chosen: readonly number[]): Set<number> {
  const ids = new Set<number>(chosen);
  if (chosen.length === 0) return ids;
  for (const element of allElements(doc)) {
    if (!ids.has(captureIdOf(element) ?? -1)) continue;
    const inside = element instanceof HTMLTemplateElement ? element.content : element;
    for (const child of allElements(inside)) {
      const id = captureIdOf(child);
      if (id !== null) ids.add(id);
    }
  }
  return ids;
}

function tokensIn(text: string): string[] {
  return text.match(TOKEN_PATTERN) ?? [];
}

/** Applies the person's edits to a copy of the captured page. The preview shows this very copy. */
export function buildPage(
  capture: Capture,
  edits: Edits,
  bindings: readonly Binding[],
  title: string,
): BuiltPage {
  const { snapshot } = capture;
  const files: Record<string, string> = { ...snapshot?.files };
  const doc = new DOMParser().parseFromString(files["index.html"] ?? "", "text/html");

  const hidden = idsWithin(doc, edits.hidden);
  const removed = idsWithin(doc, edits.removed);
  const covers = coversOf(capture, edits, bindings, new Set([...hidden, ...removed]));
  if (!snapshot) return { files, nodes: [], bound: new Set(), tokens: [], covers };

  const boundTo = new Map(bindings.map((binding) => [binding.captureId, binding]));
  const missing = new Set(
    snapshot.resources
      .filter(
        ({ token, kind, base64 }) =>
          base64 === null ||
          edits.hiddenTokens.includes(token) ||
          (edits.hidePictures && kind === "image"),
      )
      .map(({ token }) => token),
  );
  const boxes = new Map(capture.measure.pictures.map(({ id, box }) => [id, box]));

  for (const element of allElements(doc)) {
    const id = captureIdOf(element);
    if (id !== null && edits.removed.includes(id)) element.remove();
  }

  const css = Object.entries(files)
    .filter(([name]) => name !== "index.html")
    .map(([, text]) => text);
  const markup = [...allElements(doc)].map((element) =>
    element.tagName === "STYLE" ? (element.textContent ?? "") : referencesIn(element),
  );
  const references = styleReferences([...css, ...markup]);

  const nodes: ManifestNode[] = [];
  const bound = new Set<number>();
  const nameNode = nodeNames();
  for (const element of allElements(doc)) {
    const id = captureIdOf(element);
    element.removeAttribute(NODE_ATTRIBUTE);
    const binding = id === null ? undefined : boundTo.get(id);
    const isHidden = id !== null && hidden.has(id);
    const hidesText = isHidden || (edits.hideOtherText && !binding);
    if (hidesText && element.tagName !== "STYLE") maskOwnText(element);
    if (isHidden || edits.hidePictures) hidePicture(element, missing);
    if (tokensIn(referencesIn(element)).some((token) => missing.has(token))) {
      holdPlace(element, id === null ? undefined : boxes.get(id));
    }
    if (binding) {
      const nodeId = nameNode(binding);
      bound.add(binding.captureId);
      element.setAttribute(NODE_ATTRIBUTE, nodeId);
      nodes.push({
        id: nodeId,
        key: binding.key,
        ...(binding.filePath ? { sourcePath: binding.filePath } : {}),
      });
    }
    cleanAttributes(element, references);
  }
  // The tab's title is not on the page, so the review does not show it.
  doc.title = title;

  files["index.html"] = `<!DOCTYPE html>\n${doc.documentElement.outerHTML}\n`;
  const used = new Set(Object.values(files).flatMap(tokensIn));
  return { files, nodes, bound, tokens: [...used].filter((token) => !missing.has(token)), covers };
}

/**
 * Names nodes after their string, not their place, so what people chose for a node in
 * Hyperlocalise still finds it after the next capture.
 */
function nodeNames() {
  const counts = new Map<string, number>();
  return ({ key, filePath }: Binding): string => {
    const name = hash(JSON.stringify([filePath ?? "", key]));
    const count = (counts.get(name) ?? 0) + 1;
    counts.set(name, count);
    return `${name}-${count}`;
  };
}

/** 64-bit FNV-1a: short, and the same on every computer. */
function hash(text: string): string {
  let value = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) {
    value = BigInt.asUintN(64, (value ^ BigInt(byte)) * 0x100000001b3n);
  }
  return value.toString(36);
}

function referencesIn(element: Element): string {
  return [...element.attributes]
    .filter(({ name }) => !name.startsWith("data-hl-"))
    .map(({ value }) => value)
    .join(" ");
}

function maskOwnText(element: Element) {
  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) node.textContent = maskText(node.textContent ?? "");
  }
  for (const name of ["placeholder", "value"]) {
    const value = element.getAttribute(name);
    if (value) element.setAttribute(name, maskText(value));
  }
}

/** Drawings carry their picture in the page itself, so it is taken out here. */
function hidePicture(element: Element, missing: Set<string>) {
  if (element.tagName.toLowerCase() === "svg") {
    element.replaceChildren();
    (element as SVGElement).style.setProperty("background", PLACEHOLDER_COLOR, "important");
  }
  for (const token of tokensIn(referencesIn(element))) missing.add(token);
}

/** Keeps the space of a picture that is not in the bundle, so the layout does not move. */
function holdPlace(element: Element, box: Box | undefined) {
  if (!(element instanceof HTMLElement)) return;
  if (element.tagName === "IMG") {
    element.removeAttribute("srcset");
    if (box) {
      element.style.width = `${box.width}px`;
      element.style.height = `${box.height}px`;
    }
  }
  element.style.backgroundColor = PLACEHOLDER_COLOR;
}

/** The parts of the screenshot that must not be seen. Form values are always among them. */
export function coversOf(
  capture: Capture,
  edits: Edits,
  bindings: readonly Binding[],
  hiddenIds: ReadonlySet<number>,
): Box[] {
  const { measure } = capture;
  const bound = new Set(bindings.map(({ captureId }) => captureId));
  return [
    ...measure.values,
    ...edits.covers,
    ...(edits.coverEmbeds ? measure.opaque : []),
    ...measure.pictures
      .filter(({ id }) => edits.hidePictures || hiddenIds.has(id))
      .map(({ box }) => box),
    ...measure.texts
      .filter(({ id }) => hiddenIds.has(id) || (edits.hideOtherText && !bound.has(id)))
      .flatMap(({ boxes }) => boxes),
  ];
}
