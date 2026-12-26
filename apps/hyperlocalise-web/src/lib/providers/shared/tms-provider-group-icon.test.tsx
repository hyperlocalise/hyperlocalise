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

import { TmsProviderGroupIcon } from "./tms-provider-group-icon";

describe("TmsProviderGroupIcon", () => {
  it("shows our logo for native records", () => {
    const { container } = render(<TmsProviderGroupIcon providerKind="native" />);

    for (const mode of ["light", "dark"]) {
      expect(container.querySelector(`img[src*="logomark-${mode}-mode.svg"]`)).toHaveAttribute(
        "alt",
        "",
      );
    }
  });

  it("shows the provider's logo", () => {
    const { container } = render(<TmsProviderGroupIcon providerKind="phrase" />);

    expect(container.querySelector('img[src*="phrase-mark.png"]')).toHaveAttribute("alt", "");
  });

  it("shows a plug for a provider without a logo", () => {
    const { container } = render(<TmsProviderGroupIcon providerKind="unknown" />);

    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
