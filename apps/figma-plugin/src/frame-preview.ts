/**
 * Portable translation previews from Figma frames. The sandbox reads a frame into a
 * `FrameSnapshot` (see `frame-preview-sandbox.ts`); this module turns the snapshot into the
 * files of an `.hlpreview.zip` bundle (format version 1), the same format Storybook
 * captures use, so the Content Editor can render the frame and apply draft text to it.
 * Everything here is pure so it can be tested without the Figma sandbox.
 */

import type { Rect } from "./design-context";

export const PREVIEW_BUNDLE_FORMAT = "hlpreview";
export const PREVIEW_BUNDLE_VERSION = 1;
/** go-svc refuses a viewport side over 10,000 px. */
export const PREVIEW_MAX_VIEWPORT_SIDE = 10_000;
/** go-svc refuses a bundle over 25 MB. */
export const PREVIEW_BUNDLE_MAX_BYTES = 25 * 1024 * 1024;
/** Marks an element that shows a string; its value is a node ID from the manifest. */
export const PREVIEW_NODE_ATTRIBUTE = "data-hl-node";
/** go-svc limits `source.title` to 512 UTF-8 bytes. */
export const PREVIEW_MAX_TITLE_BYTES = 512;
/** go-svc refuses a bundle with more nodes. */
export const PREVIEW_MAX_NODES = 5000;
/** go-svc refuses an archive with more entries. */
export const PREVIEW_MAX_FILES = 2000;
export const PREVIEW_FIDELITY_META = "hyperlocalise:design-fidelity";

/** RGBA, each channel 0 to 1, as Figma stores colors. */
export type PreviewColor = { r: number; g: number; b: number; a: number };

export type PreviewShadow = {
  inner: boolean;
  color: PreviewColor;
  x: number;
  y: number;
  blur: number;
  spread: number;
};

export type PreviewLineHeight =
  | { unit: "AUTO" }
  | { unit: "PIXELS"; value: number }
  | { unit: "PERCENT"; value: number };

export type PreviewTextStyle = {
  fontFamily: string;
  fontStyle: string;
  fontWeight: number;
  italic: boolean;
  fontSize: number;
  lineHeight: PreviewLineHeight;
  letterSpacing: { unit: "PIXELS" | "PERCENT"; value: number };
  color: PreviewColor | null;
  decoration: "NONE" | "UNDERLINE" | "STRIKETHROUGH";
  textCase: "ORIGINAL" | "UPPER" | "LOWER" | "TITLE" | "SMALL_CAPS" | "SMALL_CAPS_FORCED";
};

export type PreviewText = {
  characters: string;
  /** Runs of one style, in order. Their characters join to `characters`. */
  segments: Array<{ characters: string; style: PreviewTextStyle }>;
  align: "LEFT" | "CENTER" | "RIGHT" | "JUSTIFIED";
  verticalAlign: "TOP" | "CENTER" | "BOTTOM";
  autoResize: "NONE" | "WIDTH_AND_HEIGHT" | "HEIGHT" | "TRUNCATE";
  maxLines: number | null;
  /** The project string this layer shows, from Link to strings. */
  link: { key: string; sourcePath: string | null } | null;
};

export type PreviewAutoLayout = {
  direction: "row" | "column";
  wrap: boolean;
  /** Top, right, bottom, left. */
  padding: [number, number, number, number];
  gap: number;
  /** Space between wrapped lines. */
  crossGap: number;
  justify: "MIN" | "CENTER" | "MAX" | "SPACE_BETWEEN" | "SPACE_AROUND" | "SPACE_EVENLY";
  align: "MIN" | "CENTER" | "MAX" | "BASELINE";
};

export type PreviewSizing = "FIXED" | "HUG" | "FILL";

export type PreviewSizeLimits = {
  minWidth: number | null;
  maxWidth: number | null;
  minHeight: number | null;
  maxHeight: number | null;
};

export const NO_SIZE_LIMITS: PreviewSizeLimits = {
  minWidth: null,
  maxWidth: null,
  minHeight: null,
  maxHeight: null,
};

export type PreviewNode = {
  /** The Figma node ID. */
  id: string;
  name: string;
  /** `image` is a layer the sandbox exported as a picture, such as a vector or a photo. */
  kind: "box" | "text" | "image";
  /** Position and size relative to the exported frame. */
  box: Rect;
  opacity: number;
  clips: boolean;
  background: PreviewColor | null;
  ellipse: boolean;
  /** Top-left, top-right, bottom-right, bottom-left. */
  radius: [number, number, number, number];
  stroke: { color: PreviewColor; weight: number; align: "INSIDE" | "OUTSIDE" | "CENTER" } | null;
  shadows: PreviewShadow[];
  blur: number;
  backgroundBlur: number;
  /** A CSS `mix-blend-mode`, or null for normal. */
  blendMode: string | null;
  /** Set on a frame with auto layout. */
  layout: PreviewAutoLayout | null;
  /** Positioned absolutely inside an auto-layout parent. */
  absolute: boolean;
  sizing: { horizontal: PreviewSizing; vertical: PreviewSizing };
  /** Figma's minimum and maximum width and height, or null where there is none. */
  limits: PreviewSizeLimits;
  grow: number;
  /** Stretches across its auto-layout parent's counter axis. */
  stretch: boolean;
  text: PreviewText | null;
  /** Archive path of the exported picture, for `image` layers. */
  image: string | null;
  children: PreviewNode[];
};

export type PreviewIssueCode =
  | "missing_font"
  | "mixed_text_style"
  | "unsupported_fill"
  | "unsupported_effect"
  | "unsupported_blend_mode"
  | "unsupported_layout"
  | "mask"
  | "transformed_text";

export type PreviewIssue = {
  code: PreviewIssueCode;
  nodeId: string;
  layerName: string;
  /** True when the HTML can no longer place linked text where the design has it. */
  geometry: boolean;
};

export type PreviewFont = { family: string; style: string; missing: boolean };

export type FrameSnapshot = {
  nodeId: string;
  name: string;
  width: number;
  height: number;
  root: PreviewNode;
  issues: PreviewIssue[];
  fonts: PreviewFont[];
};

/**
 * How closely the HTML follows the design. `high`: everything converted. `approximate`:
 * some fonts or effects differ, but linked text sits where the design has it. `reference`:
 * the geometry is not reliable, so the page shows the reference image with the linked
 * text drawn over it.
 */
export type PreviewFidelity = "high" | "approximate" | "reference";

export type PreviewManifestNode = { id: string; key: string; sourcePath?: string };

export type PreviewManifest = {
  format: typeof PREVIEW_BUNDLE_FORMAT;
  version: typeof PREVIEW_BUNDLE_VERSION;
  source: { type: "figma"; screenId: string; title: string; variant: string };
  locale: string;
  direction: "ltr" | "rtl";
  viewport: { width: number; height: number };
  screenshot: string;
  nodes: PreviewManifestNode[];
  capturedAt?: string;
};

export type FramePreviewFile = { path: string; bytes: Uint8Array };

export type FramePreview = {
  manifest: PreviewManifest;
  html: string;
  fidelity: PreviewFidelity;
  issues: PreviewIssue[];
  fonts: PreviewFont[];
};

const RTL_LANGUAGES = new Set([
  "ar",
  "arc",
  "ckb",
  "dv",
  "fa",
  "he",
  "iw",
  "ku",
  "ps",
  "sd",
  "ug",
  "ur",
  "yi",
]);

export function localeDirection(locale: string): "ltr" | "rtl" {
  const [language = "", ...rest] = locale.toLowerCase().split(/[-_]/);
  if (rest.includes("arab") || rest.includes("hebr")) {
    return "rtl";
  }
  if (rest.includes("latn") || rest.includes("cyrl")) {
    return "ltr";
  }
  return RTL_LANGUAGES.has(language) ? "rtl" : "ltr";
}

export function frameFidelity(issues: PreviewIssue[]): PreviewFidelity {
  if (issues.some((issue) => issue.geometry)) {
    return "reference";
  }
  return issues.length > 0 ? "approximate" : "high";
}

/** The capture's screen ID: stable for one frame of one file, whatever its name. */
export function frameScreenId(fileKey: string, frameNodeId: string): string {
  return `figma:${fileKey}:${frameNodeId}`;
}

/** The viewport the frame renders at: its size in CSS pixels. */
export function frameViewport(snapshot: Pick<FrameSnapshot, "width" | "height" | "name">) {
  const width = Math.ceil(snapshot.width);
  const height = Math.ceil(snapshot.height);
  if (width < 1 || height < 1) {
    throw new Error(`Frame “${snapshot.name}” has no size to export.`);
  }
  if (width > PREVIEW_MAX_VIEWPORT_SIDE || height > PREVIEW_MAX_VIEWPORT_SIDE) {
    throw new Error(
      `Frame “${snapshot.name}” is larger than ${PREVIEW_MAX_VIEWPORT_SIDE} px. Split it into smaller frames.`,
    );
  }
  return { width, height };
}

/** The longest prefix of whole characters that fits in `maxBytes` of UTF-8. */
export function truncateUtf8(value: string, maxBytes: number): string {
  const encoder = new TextEncoder();
  if (encoder.encode(value).length <= maxBytes) {
    return value;
  }
  let bytes = 0;
  let end = 0;
  for (const char of value) {
    const size = encoder.encode(char).length;
    if (bytes + size > maxBytes) break;
    bytes += size;
    end += char.length;
  }
  return value.slice(0, end);
}

// --- CSS values --------------------------------------------------------------------------

function px(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${Object.is(rounded, -0) ? 0 : rounded}px`;
}

function channel(value: number) {
  return Math.round(Math.min(1, Math.max(0, value)) * 255);
}

export function cssColor(color: PreviewColor): string {
  const alpha = Math.round(Math.min(1, Math.max(0, color.a)) * 1000) / 1000;
  const rgb = `${channel(color.r)}, ${channel(color.g)}, ${channel(color.b)}`;
  return alpha >= 1 ? `rgb(${rgb})` : `rgba(${rgb}, ${alpha})`;
}

/** A CSS string, safe inside a `style` attribute. */
function cssString(value: string): string {
  const escaped = value
    .replace(/[\\"]/g, (char) => `\\${char}`)
    .replace(/[\n\r\f<>&]/g, (char) => {
      return `\\${char.charCodeAt(0).toString(16)} `;
    });
  return `"${escaped}"`;
}

const GENERIC_FAMILY = "sans-serif";

function fontFamily(family: string) {
  return `${cssString(family)}, ${GENERIC_FAMILY}`;
}

function lineHeight(style: PreviewTextStyle): string | null {
  switch (style.lineHeight.unit) {
    case "AUTO":
      return "normal";
    case "PIXELS":
      return px(style.lineHeight.value);
    case "PERCENT":
      return `${Math.round(style.lineHeight.value * 100) / 10000}`;
  }
}

function letterSpacing(style: PreviewTextStyle): string | null {
  const { unit, value } = style.letterSpacing;
  if (value === 0) {
    return null;
  }
  return unit === "PIXELS" ? px(value) : `${Math.round(value * 100) / 10000}em`;
}

const TEXT_TRANSFORMS: Partial<Record<PreviewTextStyle["textCase"], string>> = {
  UPPER: "uppercase",
  LOWER: "lowercase",
  TITLE: "capitalize",
};

const TEXT_ALIGN: Record<PreviewText["align"], string> = {
  LEFT: "left",
  CENTER: "center",
  RIGHT: "right",
  JUSTIFIED: "justify",
};

const FLEX_ALIGN: Record<PreviewText["verticalAlign"], string> = {
  TOP: "flex-start",
  CENTER: "center",
  BOTTOM: "flex-end",
};

const JUSTIFY: Record<PreviewAutoLayout["justify"], string> = {
  MIN: "flex-start",
  CENTER: "center",
  MAX: "flex-end",
  SPACE_BETWEEN: "space-between",
  SPACE_AROUND: "space-around",
  SPACE_EVENLY: "space-evenly",
};

const ALIGN_ITEMS: Record<PreviewAutoLayout["align"], string> = {
  MIN: "flex-start",
  CENTER: "center",
  MAX: "flex-end",
  BASELINE: "baseline",
};

function textStyleDeclarations(style: PreviewTextStyle): string[] {
  const declarations = [
    `font-family: ${fontFamily(style.fontFamily)}`,
    `font-size: ${px(style.fontSize)}`,
    `font-weight: ${style.fontWeight}`,
  ];
  if (style.italic) declarations.push("font-style: italic");
  const height = lineHeight(style);
  if (height) declarations.push(`line-height: ${height}`);
  const spacing = letterSpacing(style);
  if (spacing) declarations.push(`letter-spacing: ${spacing}`);
  if (style.color) declarations.push(`color: ${cssColor(style.color)}`);
  if (style.decoration === "UNDERLINE") declarations.push("text-decoration: underline");
  if (style.decoration === "STRIKETHROUGH") declarations.push("text-decoration: line-through");
  const transform = TEXT_TRANSFORMS[style.textCase];
  if (transform) declarations.push(`text-transform: ${transform}`);
  if (style.textCase === "SMALL_CAPS" || style.textCase === "SMALL_CAPS_FORCED") {
    declarations.push("font-variant-caps: small-caps");
  }
  return declarations;
}

function sameStyle(a: PreviewTextStyle, b: PreviewTextStyle) {
  return textStyleDeclarations(a).join(";") === textStyleDeclarations(b).join(";");
}

/** The style most of the text uses, for a layer rendered with one style. */
export function dominantTextStyle(text: PreviewText): PreviewTextStyle | null {
  let best: { style: PreviewTextStyle; length: number } | null = null;
  const lengths: Array<{ style: PreviewTextStyle; length: number }> = [];
  for (const segment of text.segments) {
    const entry = lengths.find((candidate) => sameStyle(candidate.style, segment.style));
    if (entry) {
      entry.length += segment.characters.length;
    } else {
      lengths.push({ style: segment.style, length: segment.characters.length });
    }
  }
  for (const entry of lengths) {
    if (!best || entry.length > best.length) best = entry;
  }
  return best?.style ?? null;
}

export function hasMixedTextStyle(text: PreviewText): boolean {
  const [first, ...rest] = text.segments;
  return Boolean(first && rest.some((segment) => !sameStyle(first.style, segment.style)));
}

// --- HTML ------------------------------------------------------------------------------

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

type RenderState = {
  nodes: PreviewManifestNode[];
};

function nextNodeId(state: RenderState) {
  return `n${state.nodes.length + 1}`;
}

function inFlow(node: PreviewNode, parent: PreviewNode | null) {
  return Boolean(parent?.layout && !node.absolute);
}

function sizeDeclarations(node: PreviewNode, parent: PreviewNode | null): string[] {
  const declarations: string[] = [];
  const flow = inFlow(node, parent);
  const direction = parent?.layout?.direction;
  const text = node.text;

  const axis = (
    sizing: PreviewSizing,
    size: number,
    property: "width" | "height",
    primary: boolean,
  ) => {
    if (sizing === "FILL" && flow) {
      if (primary) {
        declarations.push(`flex: ${node.grow > 0 ? node.grow : 1} 1 0px`, `min-${property}: 0`);
      } else {
        declarations.push("align-self: stretch");
      }
      return;
    }
    // Text that grows with its content keeps growing when a translation is longer.
    const textHugs =
      text &&
      (text.autoResize === "WIDTH_AND_HEIGHT" ||
        (property === "height" && text.autoResize === "HEIGHT"));
    if (textHugs || (sizing === "HUG" && node.layout)) {
      if (!flow) {
        declarations.push(`${property}: max-content`);
      }
      return;
    }
    declarations.push(`${property}: ${px(size)}`);
  };

  axis(node.sizing.horizontal, node.box.width, "width", direction === "row");
  axis(node.sizing.vertical, node.box.height, "height", direction === "column");
  if (flow && node.stretch && !declarations.includes("align-self: stretch")) {
    declarations.push("align-self: stretch");
  }
  if (flow && !declarations.some((declaration) => declaration.startsWith("flex:"))) {
    declarations.push("flex-shrink: 0");
  }
  // After the sizes, so a limit wins over `min-width: 0` on a filling item.
  const { minWidth, maxWidth, minHeight, maxHeight } = node.limits;
  if (minWidth !== null) declarations.push(`min-width: ${px(minWidth)}`);
  if (maxWidth !== null) declarations.push(`max-width: ${px(maxWidth)}`);
  if (minHeight !== null) declarations.push(`min-height: ${px(minHeight)}`);
  if (maxHeight !== null) declarations.push(`max-height: ${px(maxHeight)}`);
  return declarations;
}

function positionDeclarations(node: PreviewNode, parent: PreviewNode | null): string[] {
  if (!parent) {
    // Figma lays rows out in layer order whatever the language; an RTL page must not
    // reverse them. Text sets its own direction (`unicode-bidi: plaintext`).
    return ["position: relative", "direction: ltr"];
  }
  if (inFlow(node, parent)) {
    return ["position: relative"];
  }
  return [
    "position: absolute",
    `left: ${px(node.box.x - parent.box.x)}`,
    `top: ${px(node.box.y - parent.box.y)}`,
  ];
}

function shadowList(node: PreviewNode): string[] {
  const shadows = node.shadows.map((shadow) =>
    [
      shadow.inner ? "inset" : "",
      px(shadow.x),
      px(shadow.y),
      px(shadow.blur),
      px(shadow.spread),
      cssColor(shadow.color),
    ]
      .filter(Boolean)
      .join(" "),
  );
  if (node.stroke?.align === "INSIDE") {
    shadows.push(`inset 0 0 0 ${px(node.stroke.weight)} ${cssColor(node.stroke.color)}`);
  }
  return shadows;
}

function boxDeclarations(node: PreviewNode): string[] {
  const declarations: string[] = [];
  if (node.background) declarations.push(`background-color: ${cssColor(node.background)}`);
  if (node.ellipse) {
    declarations.push("border-radius: 50%");
  } else if (node.radius.some((radius) => radius > 0)) {
    declarations.push(`border-radius: ${node.radius.map(px).join(" ")}`);
  }
  if (node.clips) declarations.push("overflow: hidden");
  if (node.opacity < 1) declarations.push(`opacity: ${Math.round(node.opacity * 1000) / 1000}`);
  if (node.text) {
    const shadows = node.shadows
      .filter((shadow) => !shadow.inner)
      .map(
        (shadow) => `${px(shadow.x)} ${px(shadow.y)} ${px(shadow.blur)} ${cssColor(shadow.color)}`,
      );
    if (shadows.length > 0) declarations.push(`text-shadow: ${shadows.join(", ")}`);
  } else {
    const shadows = shadowList(node);
    if (shadows.length > 0) declarations.push(`box-shadow: ${shadows.join(", ")}`);
    if (node.stroke && node.stroke.align !== "INSIDE") {
      declarations.push(
        `outline: ${px(node.stroke.weight)} solid ${cssColor(node.stroke.color)}`,
        `outline-offset: ${px(node.stroke.align === "CENTER" ? -node.stroke.weight / 2 : 0)}`,
      );
    }
  }
  // Figma's blur radius is about twice the CSS standard deviation.
  if (node.blur > 0) declarations.push(`filter: blur(${px(node.blur / 2)})`);
  if (node.backgroundBlur > 0) {
    declarations.push(`backdrop-filter: blur(${px(node.backgroundBlur / 2)})`);
  }
  if (node.blendMode) declarations.push(`mix-blend-mode: ${node.blendMode}`);
  return declarations;
}

function layoutDeclarations(layout: PreviewAutoLayout): string[] {
  const declarations = [
    "display: flex",
    `flex-direction: ${layout.direction}`,
    `justify-content: ${JUSTIFY[layout.justify]}`,
    `align-items: ${ALIGN_ITEMS[layout.align]}`,
  ];
  if (layout.padding.some((value) => value !== 0)) {
    declarations.push(`padding: ${layout.padding.map(px).join(" ")}`);
  }
  if (layout.wrap) {
    declarations.push("flex-wrap: wrap");
  }
  // Figma ignores the gap when it spreads items out.
  if (!layout.justify.startsWith("SPACE_") && layout.gap !== 0) {
    declarations.push(
      layout.direction === "row" ? `column-gap: ${px(layout.gap)}` : `row-gap: ${px(layout.gap)}`,
    );
  }
  if (layout.wrap && layout.crossGap !== 0) {
    declarations.push(
      layout.direction === "row"
        ? `row-gap: ${px(layout.crossGap)}`
        : `column-gap: ${px(layout.crossGap)}`,
    );
  }
  return declarations;
}

function textDeclarations(
  text: PreviewText,
  style: PreviewTextStyle | null,
  maxWidth: number | null = null,
): string[] {
  // Auto-width text stays on one line until it reaches its maximum width, then wraps.
  const oneLine = text.autoResize === "WIDTH_AND_HEIGHT" && maxWidth === null;
  const declarations = [
    `white-space: ${oneLine ? "pre" : "pre-wrap"}`,
    // Text runs in its own direction; the layout keeps Figma's layer order.
    "unicode-bidi: plaintext",
    "overflow-wrap: break-word",
    `text-align: ${TEXT_ALIGN[text.align]}`,
  ];
  if (text.verticalAlign !== "TOP") {
    declarations.push(
      "display: flex",
      "flex-direction: column",
      `justify-content: ${FLEX_ALIGN[text.verticalAlign]}`,
    );
  }
  if (style) declarations.push(...textStyleDeclarations(style));
  if (text.autoResize === "TRUNCATE") {
    declarations.push("overflow: hidden", "text-overflow: ellipsis");
    if (text.maxLines && text.maxLines > 1) {
      declarations.push(
        "display: -webkit-box",
        "-webkit-box-orient: vertical",
        `-webkit-line-clamp: ${text.maxLines}`,
      );
    } else {
      declarations.push("white-space: pre");
    }
  }
  return declarations;
}

function styleAttribute(declarations: string[]): string {
  return declarations.length > 0 ? ` style="${escapeHtml(declarations.join("; "))}"` : "";
}

function textContent(node: PreviewNode, text: PreviewText, state: RenderState) {
  if (text.link) {
    // The editor replaces the text of a mapped element, so it holds one run of text.
    const id = nextNodeId(state);
    state.nodes.push({
      id,
      key: text.link.key,
      ...(text.link.sourcePath ? { sourcePath: text.link.sourcePath } : {}),
    });
    return { attributes: ` ${PREVIEW_NODE_ATTRIBUTE}="${id}"`, inner: escapeHtml(text.characters) };
  }
  if (!hasMixedTextStyle(text)) {
    return { attributes: "", inner: escapeHtml(text.characters) };
  }
  const spans = text.segments
    .map(
      (segment) =>
        `<span${styleAttribute(textStyleDeclarations(segment.style))}>${escapeHtml(segment.characters)}</span>`,
    )
    .join("");
  // Spans are inline; a flex column would make each one a block.
  return {
    attributes: "",
    inner: node.text?.verticalAlign === "TOP" ? spans : `<span>${spans}</span>`,
  };
}

function renderNode(node: PreviewNode, parent: PreviewNode | null, state: RenderState): string {
  const declarations = [
    ...positionDeclarations(node, parent),
    ...sizeDeclarations(node, parent),
    ...boxDeclarations(node),
  ];
  const label = ` data-figma-layer="${escapeHtml(node.name)}"`;
  if (node.kind === "image" && node.image) {
    return `<img src="${escapeHtml(node.image)}" alt=""${label}${styleAttribute(declarations)}>`;
  }
  if (node.kind === "text" && node.text) {
    declarations.push(
      ...textDeclarations(node.text, dominantTextStyle(node.text), node.limits.maxWidth),
    );
    const { attributes, inner } = textContent(node, node.text, state);
    return `<div${attributes}${label}${styleAttribute(declarations)}>${inner}</div>`;
  }
  if (node.layout) {
    declarations.push(...layoutDeclarations(node.layout));
  }
  const children = node.children.map((child) => renderNode(child, node, state)).join("");
  return `<div${label}${styleAttribute(declarations)}>${children}</div>`;
}

// --- Reference mode ----------------------------------------------------------------------

type LinkedText = { node: PreviewNode; backdrop: PreviewColor };

const WHITE: PreviewColor = { r: 1, g: 1, b: 1, a: 1 };

function collectLinkedText(
  node: PreviewNode,
  backdrop: PreviewColor,
  found: LinkedText[] = [],
): LinkedText[] {
  const own = node.background && node.background.a >= 1 ? node.background : backdrop;
  if (node.text?.link) {
    found.push({ node, backdrop: own });
  }
  for (const child of node.children) {
    collectLinkedText(child, own, found);
  }
  return found;
}

/**
 * The reference image with each linked layer drawn over it at the size the design gives
 * it, on the nearest opaque fill, so a draft hides the source text under it.
 */
function renderReference(snapshot: FrameSnapshot, screenshotPath: string, state: RenderState) {
  const overlays = collectLinkedText(snapshot.root, snapshot.root.background ?? WHITE).map(
    ({ node, backdrop }) => {
      const text = node.text!;
      const style = dominantTextStyle(text);
      const declarations = [
        "position: absolute",
        `left: ${px(node.box.x)}`,
        `top: ${px(node.box.y)}`,
        `width: ${px(node.box.width)}`,
        `height: ${px(node.box.height)}`,
        `background-color: ${cssColor(backdrop)}`,
        ...textDeclarations({ ...text, autoResize: "NONE" }, style),
      ];
      const { attributes, inner } = textContent(node, text, state);
      return `<div${attributes} data-figma-layer="${escapeHtml(node.name)}"${styleAttribute(declarations)}>${inner}</div>`;
    },
  );
  const viewport = frameViewport(snapshot);
  const frame = [
    "position: relative",
    `width: ${px(viewport.width)}`,
    `height: ${px(viewport.height)}`,
    "overflow: hidden",
    "direction: ltr",
  ];
  const image = `<img src="${escapeHtml(screenshotPath)}" alt="" style="position: absolute; left: 0px; top: 0px; width: 100%; height: 100%">`;
  return `<div data-figma-layer="${escapeHtml(snapshot.name)}"${styleAttribute(frame)}>${image}${overlays.join("")}</div>`;
}

const BASE_CSS = [
  "*, *::before, *::after { box-sizing: border-box; }",
  "html, body { margin: 0; padding: 0; }",
  "body { overflow: hidden; }",
  "img { display: block; }",
].join("\n");

/** The `index.html`, `manifest.json` content and report for one frame. */
export function renderFramePreview(input: {
  snapshot: FrameSnapshot;
  fileKey: string;
  locale: string;
  screenshotPath: string;
  capturedAt?: string;
}): FramePreview {
  const { snapshot } = input;
  const viewport = frameViewport(snapshot);
  const fidelity = frameFidelity(snapshot.issues);
  const direction = localeDirection(input.locale);
  const state: RenderState = { nodes: [] };
  const body =
    fidelity === "reference"
      ? renderReference(snapshot, input.screenshotPath, state)
      : renderNode(
          // The frame is the page: it starts at the origin, whatever its canvas position.
          {
            ...snapshot.root,
            box: { x: 0, y: 0, width: viewport.width, height: viewport.height },
            sizing: { horizontal: "FIXED", vertical: "FIXED" },
            limits: NO_SIZE_LIMITS,
          },
          null,
          state,
        );
  const html = [
    "<!DOCTYPE html>",
    `<html lang="${escapeHtml(input.locale.replace(/_/g, "-"))}" dir="${direction}">`,
    "<head>",
    '<meta charset="utf-8">',
    `<meta name="viewport" content="width=${viewport.width}">`,
    `<meta name="${PREVIEW_FIDELITY_META}" content="${fidelity}">`,
    `<title>${escapeHtml(snapshot.name)}</title>`,
    `<style>\n${BASE_CSS}\n</style>`,
    "</head>",
    `<body>${body}</body>`,
    "</html>",
    "",
  ].join("\n");
  const manifest: PreviewManifest = {
    format: PREVIEW_BUNDLE_FORMAT,
    version: PREVIEW_BUNDLE_VERSION,
    source: {
      type: "figma",
      screenId: frameScreenId(input.fileKey, snapshot.nodeId),
      title: truncateUtf8(snapshot.name.trim(), PREVIEW_MAX_TITLE_BYTES),
      variant: "default",
    },
    locale: input.locale,
    direction,
    viewport,
    screenshot: input.screenshotPath,
    nodes: state.nodes,
    ...(input.capturedAt ? { capturedAt: input.capturedAt } : {}),
  };
  return { manifest, html, fidelity, issues: snapshot.issues, fonts: snapshot.fonts };
}

/** A file name for the downloaded bundle. */
export function previewBundleFileName(frameName: string): string {
  const slug = frameName
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${slug || "frame"}.hlpreview.zip`;
}

const ISSUE_LABELS: Record<PreviewIssueCode, string> = {
  missing_font: "missing fonts",
  mixed_text_style: "linked text with mixed styles",
  unsupported_fill: "unsupported fills",
  unsupported_effect: "unsupported effects",
  unsupported_blend_mode: "unsupported blend modes",
  unsupported_layout: "unsupported layout",
  mask: "masks",
  transformed_text: "rotated or flipped text",
};

/** One line on what the export could not convert, for the plugin's report. */
export function describePreviewIssues(issues: PreviewIssue[]): string {
  const counts = new Map<PreviewIssueCode, number>();
  for (const issue of issues) {
    counts.set(issue.code, (counts.get(issue.code) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(
      ([code, count]) => `${count} ${count === 1 ? "layer" : "layers"} with ${ISSUE_LABELS[code]}`,
    )
    .join(", ");
}

export const FIDELITY_LABELS: Record<PreviewFidelity, string> = {
  high: "High fidelity",
  approximate: "Approximate",
  reference: "Reference image",
};
