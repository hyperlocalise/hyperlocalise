import type { Rect } from "./design-context";
import { FRAME_TYPES, readKeyLink } from "./design-sandbox";
import type {
  FrameSnapshot,
  PreviewAutoLayout,
  PreviewColor,
  PreviewFont,
  PreviewIssue,
  PreviewIssueCode,
  PreviewNode,
  PreviewShadow,
  PreviewSizing,
  PreviewText,
  PreviewTextStyle,
} from "./frame-preview";
import { NO_SIZE_LIMITS, type PreviewSizeLimits } from "./frame-preview";

/**
 * Figma sandbox side of preview export: reads a frame into a `FrameSnapshot` and exports
 * the pictures it needs. Runs only inside `code.ts`. Layers that CSS cannot draw (vectors,
 * images, gradients, rotated shapes) are exported as pictures when they hold no linked
 * text; when they do, the issue is reported and the HTML approximates them.
 */

export type ExportedPreviewImage = { path: string; bytes: Uint8Array };

export type ExportedFramePreview = {
  snapshot: FrameSnapshot;
  screenshot: ExportedPreviewImage;
  images: ExportedPreviewImage[];
};

/** PNG up to this size, then JPEG, for the reference image. */
const SCREENSHOT_MAX_PNG_BYTES = 8 * 1024 * 1024;
const SCREENSHOT_MAX_SIDE = 4096;
const IMAGE_SCALE = 2;
const IMAGE_MAX_SIDE = 4096;
const ROTATION_TOLERANCE_DEGREES = 0.01;

const CSS_BLEND_MODES: Partial<Record<BlendMode, string>> = {
  DARKEN: "darken",
  MULTIPLY: "multiply",
  COLOR_BURN: "color-burn",
  LIGHTEN: "lighten",
  SCREEN: "screen",
  COLOR_DODGE: "color-dodge",
  OVERLAY: "overlay",
  SOFT_LIGHT: "soft-light",
  HARD_LIGHT: "hard-light",
  DIFFERENCE: "difference",
  EXCLUSION: "exclusion",
  HUE: "hue",
  SATURATION: "saturation",
  COLOR: "color",
  LUMINOSITY: "luminosity",
};

const PICTURE_TYPES = new Set(["VECTOR", "BOOLEAN_OPERATION", "STAR", "POLYGON", "LINE"]);
const SKIPPED_TYPES = new Set(["SLICE"]);

type ExportContext = {
  origin: Rect;
  issues: PreviewIssue[];
  images: ExportedPreviewImage[];
  fonts: Map<string, PreviewFont>;
  available: Set<string>;
  /** Layers that are, or hold, visible linked text. */
  linked: Set<string>;
  /** Layers with a mask among their children. */
  masked: Set<string>;
};

function fontId(font: FontName) {
  return `${font.family}\u0000${font.style}`;
}

function relativeBox(box: Rect, origin: Rect): Rect {
  return { x: box.x - origin.x, y: box.y - origin.y, width: box.width, height: box.height };
}

function addIssue(
  context: ExportContext,
  node: SceneNode,
  code: PreviewIssueCode,
  geometry = false,
) {
  const exists = context.issues.some((issue) => issue.nodeId === node.id && issue.code === code);
  if (!exists) {
    context.issues.push({ code, nodeId: node.id, layerName: node.name, geometry });
  }
}

/** Adds each layer from `node` up to the frame, so lookups stay linear in the frame's size. */
function markAncestors(node: BaseNode, frame: SceneNode, into: Set<string>) {
  let current: BaseNode | null = node;
  while (current && !into.has(current.id)) {
    into.add(current.id);
    if (current.id === frame.id) break;
    current = current.parent;
  }
}

function indexFrame(frame: SceneNode & ChildrenMixin) {
  const linked = new Set<string>();
  const masked = new Set<string>();
  for (const text of frame.findAll((child) => child.type === "TEXT") as TextNode[]) {
    if (text.visible && readKeyLink(text)) markAncestors(text, frame, linked);
  }
  for (const mask of frame.findAll((child) => "isMask" in child && child.isMask)) {
    // A mask clips its siblings, so only its parent draws differently.
    if (mask.parent) masked.add(mask.parent.id);
  }
  return { linked, masked };
}

/** Rotated, skewed or flipped: CSS boxes would no longer match the design. */
function isTransformed(node: SceneNode) {
  if ("rotation" in node && Math.abs(node.rotation) > ROTATION_TOLERANCE_DEGREES) {
    return true;
  }
  if (!("relativeTransform" in node)) {
    return false;
  }
  const [[a, b], [c, d]] = node.relativeTransform;
  return a * d - b * c < 0;
}

function solidColor(paint: SolidPaint): PreviewColor {
  return { ...paint.color, a: paint.opacity ?? 1 };
}

/** The topmost visible solid paint, and whether any visible paint is not solid. */
function readPaints(paints: ReadonlyArray<Paint> | PluginAPI["mixed"] | undefined) {
  if (!paints || typeof paints === "symbol") {
    return { color: null, unsupported: false };
  }
  const visible = paints.filter((paint) => paint.visible !== false && (paint.opacity ?? 1) > 0);
  const solids = visible.filter((paint): paint is SolidPaint => paint.type === "SOLID");
  const top = solids[solids.length - 1];
  return {
    color: top ? solidColor(top) : null,
    unsupported: visible.some((paint) => paint.type !== "SOLID"),
  };
}

type EffectRead = {
  shadows: PreviewShadow[];
  blur: number;
  backgroundBlur: number;
  unsupported: boolean;
};

function readEffects(node: SceneNode): EffectRead {
  const read: EffectRead = { shadows: [], blur: 0, backgroundBlur: 0, unsupported: false };
  if (!("effects" in node)) {
    return read;
  }
  for (const effect of node.effects) {
    if (!effect.visible) continue;
    switch (effect.type) {
      case "DROP_SHADOW":
      case "INNER_SHADOW":
        read.shadows.push({
          inner: effect.type === "INNER_SHADOW",
          color: { r: effect.color.r, g: effect.color.g, b: effect.color.b, a: effect.color.a },
          x: effect.offset.x,
          y: effect.offset.y,
          blur: effect.radius,
          spread: effect.spread ?? 0,
        });
        if (effect.blendMode !== "NORMAL") read.unsupported = true;
        break;
      case "LAYER_BLUR":
      case "BACKGROUND_BLUR":
        if (effect.type === "LAYER_BLUR") read.blur = effect.radius;
        else read.backgroundBlur = effect.radius;
        if (effect.blurType === "PROGRESSIVE") read.unsupported = true;
        break;
      default:
        read.unsupported = true;
    }
  }
  return read;
}

function readRadius(node: SceneNode): [number, number, number, number] {
  if (!("cornerRadius" in node)) {
    return [0, 0, 0, 0];
  }
  if (typeof node.cornerRadius === "number") {
    const radius = node.cornerRadius;
    return [radius, radius, radius, radius];
  }
  if ("topLeftRadius" in node) {
    return [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius];
  }
  return [0, 0, 0, 0];
}

function readStroke(node: SceneNode): PreviewNode["stroke"] {
  if (!("strokes" in node)) {
    return null;
  }
  const { color } = readPaints(node.strokes);
  if (!color) {
    return null;
  }
  const weight =
    typeof node.strokeWeight === "number"
      ? node.strokeWeight
      : "strokeTopWeight" in node
        ? Math.max(
            node.strokeTopWeight,
            node.strokeRightWeight,
            node.strokeBottomWeight,
            node.strokeLeftWeight,
          )
        : 0;
  if (weight <= 0) {
    return null;
  }
  return { color, weight, align: node.strokeAlign };
}

function readAutoLayout(node: SceneNode, context: ExportContext): PreviewAutoLayout | null {
  if (!("layoutMode" in node) || node.layoutMode === "NONE") {
    return null;
  }
  if (node.layoutMode === "GRID") {
    // Children keep their positions; they no longer reflow.
    addIssue(context, node, "unsupported_layout");
    return null;
  }
  return {
    direction: node.layoutMode === "HORIZONTAL" ? "row" : "column",
    wrap: node.layoutWrap === "WRAP",
    padding: [node.paddingTop, node.paddingRight, node.paddingBottom, node.paddingLeft],
    gap: node.itemSpacing,
    crossGap: node.counterAxisSpacing ?? 0,
    justify: node.primaryAxisAlignItems,
    align: node.counterAxisAlignItems,
  };
}

function sizing(node: SceneNode, axis: "Horizontal" | "Vertical"): PreviewSizing {
  const key = `layoutSizing${axis}` as const;
  return key in node ? (node as unknown as Record<typeof key, PreviewSizing>)[key] : "FIXED";
}

function fontWeight(style: string, reported: number | undefined) {
  if (reported && reported > 0) return reported;
  const lower = style.toLowerCase();
  const weights: Array<[string, number]> = [
    ["thin", 100],
    ["extralight", 200],
    ["extra light", 200],
    ["light", 300],
    ["medium", 500],
    ["semibold", 600],
    ["semi bold", 600],
    ["extrabold", 800],
    ["extra bold", 800],
    ["bold", 700],
    ["black", 900],
  ];
  return weights.find(([name]) => lower.includes(name))?.[1] ?? 400;
}

function readText(node: TextNode, context: ExportContext): PreviewText {
  const segments = node.getStyledTextSegments([
    "fontName",
    "fontSize",
    "fontWeight",
    "lineHeight",
    "letterSpacing",
    "fills",
    "textDecoration",
    "textCase",
  ]);
  const read: PreviewText = {
    characters: node.characters,
    segments: segments.map((segment) => {
      const paints = readPaints(segment.fills);
      if (paints.unsupported) addIssue(context, node, "unsupported_fill");
      const font = segment.fontName;
      const id = fontId(font);
      if (!context.fonts.has(id)) {
        context.fonts.set(id, {
          family: font.family,
          style: font.style,
          missing: context.available.size > 0 && !context.available.has(id),
        });
      }
      const style: PreviewTextStyle = {
        fontFamily: font.family,
        fontStyle: font.style,
        fontWeight: fontWeight(font.style, segment.fontWeight),
        italic: /italic|oblique/i.test(font.style),
        fontSize: segment.fontSize,
        lineHeight:
          segment.lineHeight.unit === "AUTO"
            ? { unit: "AUTO" }
            : { unit: segment.lineHeight.unit, value: segment.lineHeight.value },
        letterSpacing: { unit: segment.letterSpacing.unit, value: segment.letterSpacing.value },
        color: paints.color,
        decoration: segment.textDecoration,
        textCase: segment.textCase,
      };
      return { characters: segment.characters, style };
    }),
    align: node.textAlignHorizontal,
    verticalAlign: node.textAlignVertical,
    autoResize:
      node.textTruncation === "ENDING" && node.textAutoResize !== "WIDTH_AND_HEIGHT"
        ? "TRUNCATE"
        : node.textAutoResize,
    maxLines: node.maxLines,
    link: null,
  };
  const link = readKeyLink(node);
  if (link) {
    read.link = { key: link.key, sourcePath: link.sourcePath };
  }
  // With the font list, missing fonts are reported once per font instead.
  if (node.hasMissingFont && context.available.size === 0) {
    addIssue(context, node, "missing_font");
  }
  return read;
}

async function exportPicture(node: SceneNode, box: Rect, context: ExportContext) {
  const longest = Math.max(box.width, box.height, 1);
  const scale = Math.min(IMAGE_SCALE, IMAGE_MAX_SIDE / longest);
  const bytes = await node.exportAsync({
    format: "PNG",
    useAbsoluteBounds: true,
    constraint: { type: "SCALE", value: scale },
  });
  const path = `images/layer-${context.images.length + 1}.png`;
  context.images.push({ path, bytes });
  return path;
}

function readSizeLimits(node: SceneNode): PreviewSizeLimits {
  if (!("minWidth" in node)) {
    return NO_SIZE_LIMITS;
  }
  return {
    minWidth: node.minWidth,
    maxWidth: node.maxWidth,
    minHeight: node.minHeight,
    maxHeight: node.maxHeight,
  };
}

function baseNode(node: SceneNode, box: Rect, parentLayout: boolean): PreviewNode {
  return {
    id: node.id,
    name: node.name,
    kind: "box",
    box,
    opacity: "opacity" in node ? node.opacity : 1,
    clips: false,
    background: null,
    ellipse: false,
    radius: [0, 0, 0, 0],
    stroke: null,
    shadows: [],
    blur: 0,
    backgroundBlur: 0,
    blendMode: null,
    layout: null,
    absolute: parentLayout && "layoutPositioning" in node && node.layoutPositioning === "ABSOLUTE",
    sizing: { horizontal: sizing(node, "Horizontal"), vertical: sizing(node, "Vertical") },
    limits: readSizeLimits(node),
    grow: "layoutGrow" in node ? node.layoutGrow : 0,
    stretch: "layoutAlign" in node && node.layoutAlign === "STRETCH",
    text: null,
    image: null,
    children: [],
  };
}

function isPlainEllipse(node: SceneNode) {
  if (node.type !== "ELLIPSE") return false;
  const { startingAngle, endingAngle, innerRadius } = node.arcData;
  return innerRadius === 0 && Math.abs(endingAngle - startingAngle - 2 * Math.PI) < 1e-3;
}

/**
 * A layer drawn as its exported picture. The export already applies the layer's opacity,
 * so the page must not apply it again.
 */
export function picture(preview: PreviewNode, path: string): PreviewNode {
  return { ...preview, kind: "image", image: path, opacity: 1 };
}

async function readNode(
  node: SceneNode,
  parentLayout: boolean,
  context: ExportContext,
): Promise<PreviewNode | null> {
  if (!node.visible || SKIPPED_TYPES.has(node.type)) {
    return null;
  }
  const absolute = "absoluteBoundingBox" in node ? node.absoluteBoundingBox : null;
  if (!absolute) {
    return null;
  }
  const box = relativeBox(absolute, context.origin);
  const preview = baseNode(node, box, parentLayout);
  const linked = context.linked.has(node.id);
  const fills = "fills" in node ? readPaints(node.fills) : { color: null, unsupported: false };
  const effects = readEffects(node);
  const blend =
    "blendMode" in node && node.blendMode !== "NORMAL" && node.blendMode !== "PASS_THROUGH"
      ? node.blendMode
      : null;
  const cssBlend = blend ? (CSS_BLEND_MODES[blend] ?? null) : null;
  const mask = "isMask" in node && node.isMask;
  const containsMask = context.masked.has(node.id);
  const transformed = isTransformed(node);
  const unsupported =
    fills.unsupported ||
    effects.unsupported ||
    Boolean(blend && !cssBlend) ||
    Boolean(containsMask) ||
    transformed ||
    PICTURE_TYPES.has(node.type) ||
    (node.type === "ELLIPSE" && !isPlainEllipse(node));

  // A picture is exact, but its text cannot change; keep linked text live instead.
  if (unsupported && !linked && node.type !== "TEXT") {
    return picture(preview, await exportPicture(node, absolute, context));
  }
  if (transformed && node.type === "TEXT" && !linked) {
    return picture(preview, await exportPicture(node, absolute, context));
  }
  if (transformed) addIssue(context, node, "transformed_text", true);
  if (fills.unsupported && node.type !== "TEXT") addIssue(context, node, "unsupported_fill");
  if (effects.unsupported) addIssue(context, node, "unsupported_effect");
  if (blend && !cssBlend) addIssue(context, node, "unsupported_blend_mode");
  if (mask || containsMask) addIssue(context, node, "mask");
  if (mask) return null;

  preview.shadows = effects.shadows;
  preview.blur = effects.blur;
  preview.backgroundBlur = effects.backgroundBlur;
  preview.blendMode = cssBlend;
  preview.radius = readRadius(node);
  preview.stroke = readStroke(node);
  preview.ellipse = node.type === "ELLIPSE";

  if (node.type === "TEXT") {
    const text = readText(node, context);
    if (text.link && text.segments.length > 1) {
      const first = JSON.stringify(text.segments[0]?.style);
      if (text.segments.some((segment) => JSON.stringify(segment.style) !== first)) {
        addIssue(context, node, "mixed_text_style");
      }
    }
    return { ...preview, kind: "text", text };
  }

  preview.background = fills.color;
  preview.clips = "clipsContent" in node && node.clipsContent;
  preview.layout = readAutoLayout(node, context);
  if ("children" in node) {
    for (const child of node.children) {
      const read = await readNode(child, preview.layout !== null, context);
      if (read) preview.children.push(read);
    }
  }
  return preview;
}

async function exportScreenshot(frame: SceneNode, box: Rect): Promise<ExportedPreviewImage> {
  const longest = Math.max(box.width, box.height, 1);
  const scale = Math.min(2, SCREENSHOT_MAX_SIDE / longest);
  const png = await frame.exportAsync({
    format: "PNG",
    useAbsoluteBounds: true,
    constraint: { type: "SCALE", value: scale },
  });
  if (png.byteLength <= SCREENSHOT_MAX_PNG_BYTES) {
    return { path: "reference.png", bytes: png };
  }
  const jpeg = await frame.exportAsync({
    format: "JPG",
    useAbsoluteBounds: true,
    constraint: { type: "SCALE", value: Math.min(1, scale) },
  });
  return { path: "reference.jpg", bytes: jpeg };
}

async function availableFonts(): Promise<Set<string>> {
  try {
    const fonts = await figma.listAvailableFontsAsync();
    return new Set(fonts.map((font) => fontId(font.fontName)));
  } catch {
    // Without the list, only Figma's own missing-font flag is reported.
    return new Set();
  }
}

/** Reads one top-level frame for the preview bundle, with its reference image. */
export async function exportFramePreview(frameNodeId: string): Promise<ExportedFramePreview> {
  const node = await figma.getNodeByIdAsync(frameNodeId);
  if (!node || !FRAME_TYPES.has(node.type) || !("absoluteBoundingBox" in node)) {
    throw new Error("This frame is no longer in the file.");
  }
  const frame = node as SceneNode & { absoluteBoundingBox: Rect | null };
  const origin = frame.absoluteBoundingBox;
  if (!origin) {
    throw new Error(`Frame “${frame.name}” has no size to export.`);
  }
  const context: ExportContext = {
    origin,
    issues: [],
    images: [],
    fonts: new Map(),
    available: await availableFonts(),
    ...("findAll" in frame
      ? indexFrame(frame as SceneNode & ChildrenMixin)
      : { linked: new Set<string>(), masked: new Set<string>() }),
  };
  const root = await readNode(frame, false, context);
  if (!root) {
    throw new Error(`Frame “${frame.name}” is hidden.`);
  }
  // The frame itself is the page; it is never a picture of itself.
  const page = root.kind === "image" ? { ...root, kind: "box" as const, image: null } : root;
  for (const font of context.fonts.values()) {
    if (font.missing) {
      context.issues.push({
        code: "missing_font",
        nodeId: frame.id,
        layerName: `${font.family} ${font.style}`,
        geometry: false,
      });
    }
  }
  const screenshot = await exportScreenshot(frame, origin);
  return {
    snapshot: {
      nodeId: frame.id,
      name: frame.name,
      width: origin.width,
      height: origin.height,
      root: page,
      issues: context.issues,
      fonts: [...context.fonts.values()],
    },
    screenshot,
    images: page === root ? context.images : [],
  };
}
