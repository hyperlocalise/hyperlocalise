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

import { render } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { EmptyScene } from "./empty-scene";

describe("EmptyScene", () => {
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
