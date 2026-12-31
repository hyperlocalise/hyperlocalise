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
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";

import { SEMANTIC_INTENTS } from "./semantic-intent";

const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
const MIN_TEXT_CONTRAST = 4.5;
/** Enough to see where a muted area ends. Plain `muted` used to be 1.00:1 on dark cards. */
const MIN_MUTED_CONTRAST = 1.1;
/** A step above dividers, still below the 3:1 of WCAG 1.4.11. See HL-1839. */
const MIN_FIELD_BORDER_CONTRAST = 1.5;
const COLOR_ALIAS = /^var\((--[\w-]+)\)$/;
const OKLCH_COLOR = /^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)$/;
const OKLAB_MIX = /^color-mix\(in oklab, (.+) (\d+)%, (.+)\)$/;
const TRANSLUCENT_OKLCH_COLOR = /^(oklch\([\d.]+%\s+[\d.]+\s+[\d.]+)\s*\/\s*([\d.]+)\)$/;

function themeTokens(selector: string) {
  const block = css.split(`\n.${selector} {`, 2)[1]?.split("\n}", 1)[0];
  if (!block) throw new Error(`Missing theme block for .${selector}`);
  return new Map(
    [...block.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)].map(([, name, value]) => [
      name,
      value.trim(),
    ]),
  );
}

/** Reads a token that mixes two opaque colors in oklab. */
function resolveMix(tokens: Map<string, string>, name: string): Rgb {
  const match = OKLAB_MIX.exec(tokens.get(name) ?? "");
  if (!match) return toSrgb(resolveColor(tokens, name));
  const [, first, percent, second] = match;
  const share = Number(percent) / 100;
  const [a, b] = [first, second].map((part) => {
    const alias = COLOR_ALIAS.exec(part);
    return toOklab(alias ? resolveColor(tokens, alias[1]) : part);
  });
  return oklabToSrgb([0, 1, 2].map((i) => a[i] * share + b[i] * (1 - share)) as Oklab);
}

function resolveColor(tokens: Map<string, string>, name: string) {
  const seen = new Set<string>();
  for (let token = name; !seen.has(token);) {
    seen.add(token);
    const value = tokens.get(token);
    if (!value) throw new Error(`Missing CSS color token ${token} (from ${name})`);
    const alias = COLOR_ALIAS.exec(value);
    if (!alias) return value;
    token = alias[1];
  }
  throw new Error(`Circular CSS color token reference from ${name}`);
}

type Rgb = [red: number, green: number, blue: number];

type Oklab = [lightness: number, a: number, b: number];

function toOklab(color: string): Oklab {
  const match = OKLCH_COLOR.exec(color);
  if (!match) throw new Error(`Expected an opaque OKLCH theme color, received ${color}`);

  const [, lightness, chroma, hue] = match;
  const radians = (Number(hue) * Math.PI) / 180;
  return [
    Number(lightness) / 100,
    Number(chroma) * Math.cos(radians),
    Number(chroma) * Math.sin(radians),
  ];
}

/** Gamma-encoded sRGB, the space browsers blend translucent colors in. */
function toSrgb(color: string): Rgb {
  return oklabToSrgb(toOklab(color));
}

function oklabToSrgb([l, a, b]: Oklab): Rgb {
  // Convert OKLab to linear sRGB and clamp the channels to the sRGB gamut.
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = 4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short;
  const g = -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short;
  const blue = -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short;
  return [encodeChannel(r), encodeChannel(g), encodeChannel(blue)];
}

function encodeChannel(channel: number) {
  const linear = clampChannel(channel);
  return linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055;
}

function decodeChannel(channel: number) {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/** Paints a color that may be translucent over an opaque surface. */
function paintOver(color: string, surface: Rgb): Rgb {
  const match = TRANSLUCENT_OKLCH_COLOR.exec(color);
  if (!match) return toSrgb(color);
  const alpha = Number(match[2]);
  const top = toSrgb(`${match[1]})`);
  return [0, 1, 2].map((i) => top[i] * alpha + surface[i] * (1 - alpha)) as Rgb;
}

function contrastRatio(first: Rgb, second: Rgb) {
  const [darker, lighter] = [first, second]
    .map(
      ([r, g, b]) =>
        0.2126 * decodeChannel(r) + 0.7152 * decodeChannel(g) + 0.0722 * decodeChannel(b),
    )
    .sort((a, b) => a - b);
  return (lighter + 0.05) / (darker + 0.05);
}

function clampChannel(channel: number) {
  return Math.max(0, Math.min(1, channel));
}

const tooltipAccent = /--tooltip-accent: ([^;]+);/.exec(css)?.[1] ?? "";

describe.each(["light", "dark"])("%s semantic contrast", (theme) => {
  const tokens = themeTokens(theme);

  it.each([
    ["tooltip", "--tooltip-foreground", "--tooltip"],
    ["count", "--foreground", "--count"],
  ])("%s text is easy to read", (_name, foreground, background) => {
    const contrast = contrastRatio(
      toSrgb(resolveColor(tokens, foreground)),
      toSrgb(resolveColor(tokens, background)),
    );

    expect(contrast).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });

  it.each([
    "--foreground",
    "--muted-foreground",
    "--subtle-foreground",
    "--primary",
    "--success",
    "--warning",
    "--destructive",
  ])("%s is easy to read on the selection bar", (token) => {
    const onTooltip = new Map([
      ...tokens,
      ...themeTokens("on-tooltip"),
      ["--tooltip-accent", tooltipAccent],
    ]);
    const contrast = contrastRatio(
      toSrgb(resolveColor(onTooltip, token)),
      toSrgb(resolveColor(tokens, "--tooltip")),
    );

    expect(contrast, `${token} is ${contrast.toFixed(2)}:1`).toBeGreaterThanOrEqual(
      MIN_TEXT_CONTRAST,
    );
  });

  describe.each(SEMANTIC_INTENTS)("%s", (intent) => {
    it.each([
      ["solid", `--${intent}-foreground`],
      ["muted", `--${intent}`],
      ["solid-hover", `--${intent}-foreground`],
      ["muted-hover", `--${intent}`],
    ])("%s appearance meets normal-text contrast", (appearance, foreground) => {
      const background = `--${intent}-${appearance}`;
      const contrast = contrastRatio(
        toSrgb(resolveColor(tokens, foreground)),
        resolveMix(tokens, background),
      );

      expect(
        contrast,
        `${foreground} on ${background} is ${contrast.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    });
  });

  it.each(["--background", "--card", "--popover"])("muted is visible on %s", (surfaceToken) => {
    const surface = toSrgb(resolveColor(tokens, surfaceToken));
    const muted = paintOver(resolveColor(tokens, "--muted"), surface);

    expect(contrastRatio(muted, surface)).toBeGreaterThanOrEqual(MIN_MUTED_CONTRAST);
  });

  it.each(["--background", "--card"])("text stays readable on muted over %s", (surfaceToken) => {
    const surface = toSrgb(resolveColor(tokens, surfaceToken));
    const muted = paintOver(resolveColor(tokens, "--muted"), surface);
    const textTokens = [
      "--foreground",
      "--muted-foreground",
      "--subtle-foreground",
      ...SEMANTIC_INTENTS.map((intent) => `--${intent}`),
    ];

    for (const token of textTokens) {
      const contrast = contrastRatio(toSrgb(resolveColor(tokens, token)), muted);
      expect(contrast, `${token} is ${contrast.toFixed(2)}:1`).toBeGreaterThanOrEqual(
        MIN_TEXT_CONTRAST,
      );
    }
  });

  it.each(["--background", "--card", "--popover"])(
    "field borders stand out more than dividers on %s",
    (surfaceToken) => {
      const surface = toSrgb(resolveColor(tokens, surfaceToken));
      const contrastOf = (token: string) =>
        contrastRatio(paintOver(resolveColor(tokens, token), surface), surface);

      expect(contrastOf("--input-border")).toBeGreaterThanOrEqual(MIN_FIELD_BORDER_CONTRAST);
      expect(contrastOf("--input-border")).toBeGreaterThan(contrastOf("--border"));
    },
  );
});
