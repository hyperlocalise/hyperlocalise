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
import { describe, expect, it } from "vite-plus/test";

import {
  PROJECT_ICON_COLORS,
  PROJECT_ICON_EMOJIS,
  PROJECT_ICON_GLYPHS,
  PROJECT_ICON_VALUE_MAX_LENGTH,
  defaultProjectIcon,
  isProjectIconName,
  matchesProjectIconQuery,
  parseProjectIcon,
  resolveProjectIcon,
} from "./project-icon";

describe("defaultProjectIcon", () => {
  it("gives the same icon for the same seed", () => {
    expect(defaultProjectIcon("project_123")).toEqual(defaultProjectIcon("project_123"));
  });

  it("spreads projects over several icons and colors", () => {
    const icons = Array.from({ length: 40 }, (_, index) => defaultProjectIcon(`project_${index}`));
    expect(
      new Set(icons.map((icon) => (icon.type === "icon" ? icon.name : ""))).size,
    ).toBeGreaterThan(10);
    expect(new Set(icons.map((icon) => icon.color)).size).toBeGreaterThan(5);
    for (const icon of icons) {
      expect(icon.type === "icon" && isProjectIconName(icon.name)).toBe(true);
      expect(icon.color).not.toBe("stone");
    }
  });
});

describe("parseProjectIcon", () => {
  it("reads icons and emojis", () => {
    expect(parseProjectIcon({ type: "icon", name: "rocket", color: "mint" })).toEqual({
      type: "icon",
      name: "rocket",
      color: "mint",
    });
    expect(parseProjectIcon({ type: "emoji", emoji: "🚀", color: "sky" })).toEqual({
      type: "emoji",
      emoji: "🚀",
      color: "sky",
    });
  });

  it("treats anything else as no icon", () => {
    expect(parseProjectIcon(null)).toBeNull();
    expect(parseProjectIcon("rocket")).toBeNull();
    expect(parseProjectIcon({ type: "icon", name: "no-such-icon", color: "mint" })).toBeNull();
    expect(parseProjectIcon({ type: "icon", name: "rocket", color: "neon" })).toBeNull();
    expect(parseProjectIcon({ type: "emoji", emoji: "", color: "mint" })).toBeNull();
  });

  it("falls back to the default for unknown values", () => {
    expect(resolveProjectIcon({ type: "icon", name: "gone", color: "mint" }, "p1")).toEqual(
      defaultProjectIcon("p1"),
    );
  });
});

describe("catalog", () => {
  it("has unique, kebab-case icon names and short emojis", () => {
    const names = PROJECT_ICON_GLYPHS.map((glyph) => glyph.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) {
      expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
    const emojis = PROJECT_ICON_EMOJIS.map((entry) => entry.emoji);
    expect(new Set(emojis).size).toBe(emojis.length);
    for (const emoji of emojis) {
      expect(emoji.length).toBeLessThanOrEqual(PROJECT_ICON_VALUE_MAX_LENGTH);
    }
    expect(PROJECT_ICON_COLORS).toHaveLength(10);
  });
});

describe("matchesProjectIconQuery", () => {
  it("needs every word of the query", () => {
    expect(matchesProjectIconQuery("rocket launch space", "space rock")).toBe(true);
    expect(matchesProjectIconQuery("rocket launch space", "space cat")).toBe(false);
    expect(matchesProjectIconQuery("anything", "  ")).toBe(true);
  });
});
