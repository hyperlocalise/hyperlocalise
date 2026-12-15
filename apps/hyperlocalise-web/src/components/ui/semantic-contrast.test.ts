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
const COLOR_ALIAS = /^var\((--[\w-]+)\)$/;
const OKLCH_COLOR = /^oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)\)$/;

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

function luminance(color: string) {
  const match = OKLCH_COLOR.exec(color);
  if (!match) throw new Error(`Expected an opaque OKLCH theme color, received ${color}`);

  const [, lightness, chroma, hue] = match;
  const l = Number(lightness) / 100;
  const radians = (Number(hue) * Math.PI) / 180;
  const a = Number(chroma) * Math.cos(radians);
  const b = Number(chroma) * Math.sin(radians);

  // Convert OKLab to linear sRGB and clamp the channels to the sRGB gamut.
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = 4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short;
  const g = -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short;
  const blue = -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short;
  return 0.2126 * clampChannel(r) + 0.7152 * clampChannel(g) + 0.0722 * clampChannel(blue);
}

function clampChannel(channel: number) {
  return Math.max(0, Math.min(1, channel));
}

describe.each(["light", "dark"])("%s semantic contrast", (theme) => {
  const tokens = themeTokens(theme);

  describe.each(SEMANTIC_INTENTS)("%s", (intent) => {
    it.each([
      ["solid", `--${intent}-foreground`],
      ["muted", `--${intent}`],
    ])("%s appearance meets normal-text contrast", (appearance, foreground) => {
      const background = `--${intent}-${appearance}`;
      const textLuminance = luminance(resolveColor(tokens, foreground));
      const fillLuminance = luminance(resolveColor(tokens, background));
      const contrast =
        (Math.max(textLuminance, fillLuminance) + 0.05) /
        (Math.min(textLuminance, fillLuminance) + 0.05);

      expect(
        contrast,
        `${foreground} on ${background} is ${contrast.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    });
  });
});
