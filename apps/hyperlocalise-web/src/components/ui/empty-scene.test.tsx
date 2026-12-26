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
// @vitest-environment happy-dom

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { render } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { EmptyScene } from "./empty-scene";

const DRAWINGS = join(process.cwd(), "public/images/empty-scenes");
const INK = "#320140";
/** The unicorn's own colours and their pale tints. The peach is the plaster on a cloud. */
const PALETTE = new Set([
  INK,
  "#FFF",
  "#FFFFFF",
  "#7C6F86",
  "#FD8DA7",
  "#FCEE68",
  "#ADE7FF",
  "#FFC1EE",
  "#C9ADFF",
  "#946BE6",
  "#FDF7A2",
  "#D6F3FF",
  "#EAF7FF",
  "#DCCBFF",
  "#FDCFA8",
  "#FFE7CF",
]);

describe("scene drawings", () => {
  it.each(readdirSync(DRAWINGS))("draws %s with the unicorn's colours and line", (file) => {
    const svg = readFileSync(join(DRAWINGS, file), "utf8");

    const colors = [...svg.matchAll(/#[0-9a-f]{3,8}\b/gi)].map(([color]) => color.toUpperCase());
    expect(colors.filter((color) => !PALETTE.has(color))).toEqual([]);
    expect(svg).toContain(`stroke="${INK}" stroke-width="2.2"`);
    // Words would need a translation, and a gradient doesn't match the unicorn's flat fills.
    expect(svg).not.toMatch(/<text|Gradient/);
  });
});

describe("EmptyScene", () => {
  it.each([
    ["languages", ["ja-JP"], "あ"],
    ["languages", ["en-GB", "de-DE"], "ß"],
    ["languages", ["en-GB"], undefined],
    ["question", ["ar-EG"], "؟"],
    ["pictures", ["ja-JP"], undefined],
  ] as const)("draws %s for %s with %s", (scene, locales, letter) => {
    const { container } = render(
      <IntlProvider locale="en">
        <EmptyScene scene={scene} locales={locales} />
      </IntlProvider>,
    );
    expect(container.querySelector("text")?.textContent).toBe(letter);
  });

  it("is hidden from screen readers, because the title beside it says everything", () => {
    const { container } = render(<EmptyScene scene="pictures" />);

    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("draws the cloud over the resting unicorn", () => {
    const { container } = render(<EmptyScene scene="rest" />);
    const images = [...container.querySelectorAll("image")].map((image) =>
      image.getAttribute("href"),
    );

    expect(images).toEqual([
      "/images/empty-scenes/rest.svg",
      "/images/unicorn.svg",
      "/images/empty-scenes/rest-front.svg",
    ]);
  });
});
