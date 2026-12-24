/**
 * Attributes hold data nobody sees in the review: record IDs, emails in labels, state for
 * scripts. Only those that change how the page looks are kept.
 */

const LAYOUT_ATTRIBUTES = new Set([
  "align",
  "bgcolor",
  "border",
  "cellpadding",
  "cellspacing",
  "charset",
  "class",
  "color",
  "cols",
  "colspan",
  "dir",
  "disabled",
  "face",
  "height",
  "hidden",
  "href",
  "lang",
  "media",
  "multiple",
  "nowrap",
  "open",
  "placeholder",
  "rel",
  "reversed",
  "rows",
  "rowspan",
  "shadowrootmode",
  "size",
  "sizes",
  "slot",
  "span",
  "src",
  "srcset",
  "start",
  "style",
  "type",
  "valign",
  "value",
  "width",
  "wrap",
]);
const CAPTURE_PREFIX = "data-hl-";
/** A value a style rule can test for, such as `open` or `selected`. */
const STATE_VALUE = /^[a-z][a-z-]{0,23}$/i;
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

export type StyleReferences = { attributes: ReadonlySet<string>; ids: ReadonlySet<string> };

/** The attribute names and IDs the page's styles and drawings refer to. */
export function styleReferences(sources: readonly string[]): StyleReferences {
  const attributes = new Set<string>();
  const ids = new Set<string>();
  for (const source of sources) {
    for (const [, name] of source.matchAll(/\[\s*([a-z_][\w-]*)/gi))
      attributes.add(name!.toLowerCase());
    for (const [, id] of source.matchAll(/#([\w-]+)/g)) ids.add(id!);
  }
  return { attributes, ids };
}

export function cleanAttributes(element: Element, references: StyleReferences): void {
  const isDrawing = element.namespaceURI === SVG_NAMESPACE;
  const isViewport = element.tagName === "META" && element.getAttribute("name") === "viewport";
  for (const { name, value } of Array.from(element.attributes)) {
    const lower = name.toLowerCase();
    if (lower.startsWith(CAPTURE_PREFIX) || isViewport) continue;
    if (lower === "id") {
      if (!references.ids.has(value)) element.removeAttribute(name);
      continue;
    }
    if (lower === "href" || lower === "xlink:href") {
      const isStylesheet = element.tagName === "LINK";
      const isPicture = isDrawing && /^(image|feimage)$/i.test(element.tagName);
      if (!value.startsWith("#") && !isStylesheet && !isPicture) element.removeAttribute(name);
      continue;
    }
    if (/^(data|aria)-/.test(lower) || lower === "role" || lower === "title" || lower === "alt") {
      if (!references.attributes.has(lower) || !STATE_VALUE.test(value))
        element.removeAttribute(name);
      continue;
    }
    if (!isDrawing && !LAYOUT_ATTRIBUTES.has(lower)) element.removeAttribute(name);
  }
}
