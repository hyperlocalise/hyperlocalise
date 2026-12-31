"use client";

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

import { defaultProjectIcon, PROJECT_ICON_SWATCHES } from "./project-icon";

import { ResourceIdentity } from "./resource-identity";

describe("ResourceIdentity", () => {
  it("uses the project icon swatch assigned to the resource ID", () => {
    const id = "glossary-42";
    const { container } = render(<ResourceIdentity id={id} kind="glossary" name="Product terms" />);
    const tile = container.querySelector<HTMLElement>("span[aria-hidden]")!;
    const swatch = PROJECT_ICON_SWATCHES[defaultProjectIcon(id).color];

    expect(tile.style.getPropertyValue("--project-icon-bg")).toBe(swatch.background);
    expect(tile.style.getPropertyValue("--project-icon-bg-dark")).toBe(swatch.darkBackground);
  });

  it("shows its own icon in place of the icon of its kind", () => {
    const { container } = render(
      <ResourceIdentity
        id="glossary-42"
        kind="glossary"
        icon={{ type: "emoji", emoji: "🚀", color: "mint" }}
        name="Product terms"
      />,
    );
    const tile = container.querySelector<HTMLElement>('[data-slot="project-icon-tile"]')!;

    expect(tile.dataset.color).toBe("mint");
    expect(tile.textContent).toBe("🚀");
  });
});
