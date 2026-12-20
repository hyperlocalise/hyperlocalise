import {
  NO_SIZE_LIMITS,
  type FrameSnapshot,
  type PreviewNode,
  type PreviewTextStyle,
} from "./frame-preview";

/**
 * A product card frame as the sandbox reads it: an auto-layout card with a title, a
 * price, two buttons that show the same string, an unlinked badge with mixed styles and a
 * photo exported as a picture. Boxes are the frame's own measurements from Figma, so tests
 * can compare the HTML against the original frame.
 */

/** A 2×2 white PNG, standing in for the reference image and the photo. */
export const FIXTURE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAADklEQVR4nGP4DwYMEAoAU7oL9ZisIGcAAAAASUVORK5CYII=";

export function fixturePng(): Uint8Array {
  return Uint8Array.from(atob(FIXTURE_PNG_BASE64), (char) => char.charCodeAt(0));
}

const INK = { r: 0.067, g: 0.094, b: 0.153, a: 1 };
const WHITE = { r: 1, g: 1, b: 1, a: 1 };
const BRAND = { r: 0.149, g: 0.388, b: 0.922, a: 1 };

export function textStyle(overrides: Partial<PreviewTextStyle> = {}): PreviewTextStyle {
  return {
    fontFamily: "Inter",
    fontStyle: "Regular",
    fontWeight: 400,
    italic: false,
    fontSize: 16,
    lineHeight: { unit: "PIXELS", value: 24 },
    letterSpacing: { unit: "PERCENT", value: 0 },
    color: INK,
    decoration: "NONE",
    textCase: "ORIGINAL",
    ...overrides,
  };
}

export function previewNode(
  overrides: Partial<PreviewNode> & Pick<PreviewNode, "id" | "name" | "box">,
): PreviewNode {
  return {
    kind: "box",
    opacity: 1,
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
    absolute: false,
    sizing: { horizontal: "FIXED", vertical: "FIXED" },
    limits: NO_SIZE_LIMITS,
    grow: 0,
    stretch: false,
    text: null,
    image: null,
    children: [],
    ...overrides,
  };
}

function linkedText(input: {
  id: string;
  name: string;
  box: PreviewNode["box"];
  characters: string;
  key: string;
  style?: Partial<PreviewTextStyle>;
  sizing?: PreviewNode["sizing"];
  autoResize?: NonNullable<PreviewNode["text"]>["autoResize"];
  align?: NonNullable<PreviewNode["text"]>["align"];
}): PreviewNode {
  return previewNode({
    id: input.id,
    name: input.name,
    kind: "text",
    box: input.box,
    sizing: input.sizing ?? { horizontal: "FILL", vertical: "HUG" },
    text: {
      characters: input.characters,
      segments: [{ characters: input.characters, style: textStyle(input.style) }],
      align: input.align ?? "LEFT",
      verticalAlign: "TOP",
      autoResize: input.autoResize ?? "HEIGHT",
      maxLines: null,
      link: { key: input.key, sourcePath: "locales/en.json" },
    },
  });
}

function button(id: string, x: number): PreviewNode {
  return previewNode({
    id,
    name: "Button",
    box: { x, y: 444, width: 132, height: 44 },
    background: BRAND,
    radius: [8, 8, 8, 8],
    sizing: { horizontal: "FILL", vertical: "HUG" },
    layout: {
      direction: "row",
      wrap: false,
      padding: [10, 16, 10, 16],
      gap: 0,
      crossGap: 0,
      justify: "CENTER",
      align: "CENTER",
    },
    children: [
      linkedText({
        id: `${id}:label`,
        name: "Label",
        box: { x: x + 16, y: 454, width: 100, height: 24 },
        characters: "Add to cart",
        key: "cart.add",
        style: { color: WHITE, fontStyle: "Semi Bold", fontWeight: 600 },
        sizing: { horizontal: "HUG", vertical: "HUG" },
        autoResize: "WIDTH_AND_HEIGHT",
        align: "CENTER",
      }),
    ],
  });
}

export function productCardSnapshot(): FrameSnapshot {
  const card = previewNode({
    id: "1:2",
    name: "Card",
    box: { x: 24, y: 24, width: 312, height: 492 },
    background: WHITE,
    radius: [16, 16, 16, 16],
    clips: true,
    stroke: { color: { r: 0.898, g: 0.906, b: 0.922, a: 1 }, weight: 1, align: "INSIDE" },
    shadows: [
      { inner: false, color: { r: 0, g: 0, b: 0, a: 0.12 }, x: 0, y: 4, blur: 12, spread: 0 },
    ],
    layout: {
      direction: "column",
      wrap: false,
      padding: [16, 16, 24, 16],
      gap: 12,
      crossGap: 0,
      justify: "MIN",
      align: "MIN",
    },
    children: [
      previewNode({
        id: "1:3",
        name: "Photo",
        kind: "image",
        image: "images/layer-1.png",
        box: { x: 40, y: 40, width: 280, height: 280 },
        radius: [12, 12, 12, 12],
      }),
      linkedText({
        id: "1:4",
        name: "Title",
        box: { x: 40, y: 332, width: 280, height: 32 },
        characters: "Trail running shoes",
        key: "product.title",
        style: {
          fontSize: 24,
          lineHeight: { unit: "PIXELS", value: 32 },
          fontStyle: "Bold",
          fontWeight: 700,
        },
      }),
      linkedText({
        id: "1:5",
        name: "Price",
        box: { x: 40, y: 376, width: 280, height: 24 },
        characters: "From $129",
        key: "product.price",
        style: { color: { r: 0.42, g: 0.447, b: 0.502, a: 1 } },
      }),
      previewNode({
        id: "1:6",
        name: "Actions",
        box: { x: 40, y: 444, width: 280, height: 44 },
        sizing: { horizontal: "FILL", vertical: "HUG" },
        layout: {
          direction: "row",
          wrap: false,
          padding: [0, 0, 0, 0],
          gap: 16,
          crossGap: 0,
          justify: "MIN",
          align: "CENTER",
        },
        children: [button("1:7", 40), button("1:8", 188)],
      }),
    ],
  });
  const badge = previewNode({
    id: "1:9",
    name: "Badge",
    kind: "text",
    box: { x: 248, y: 36, width: 76, height: 20 },
    absolute: true,
    text: {
      characters: "New in",
      segments: [
        {
          characters: "New ",
          style: textStyle({ fontSize: 12, fontStyle: "Bold", fontWeight: 700 }),
        },
        { characters: "in", style: textStyle({ fontSize: 12 }) },
      ],
      align: "RIGHT",
      verticalAlign: "CENTER",
      autoResize: "NONE",
      maxLines: null,
      link: null,
    },
  });
  card.children.push({ ...badge });
  return {
    nodeId: "1:1",
    name: "Product card",
    width: 360,
    height: 540,
    root: previewNode({
      id: "1:1",
      name: "Product card",
      box: { x: 0, y: 0, width: 360, height: 540 },
      background: { r: 0.976, g: 0.98, b: 0.984, a: 1 },
      children: [card],
    }),
    issues: [],
    fonts: [
      { family: "Inter", style: "Regular", missing: false },
      { family: "Inter", style: "Bold", missing: false },
      { family: "Inter", style: "Semi Bold", missing: false },
    ],
  };
}

export const FIXTURE_FILE_KEY = "AbCdEf123456";
