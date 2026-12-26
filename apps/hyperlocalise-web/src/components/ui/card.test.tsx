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

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { CardTitle } from "./card";

describe("CardTitle", () => {
  it("renders a div by default so existing cards keep their outline", () => {
    render(<CardTitle>Usage</CardTitle>);

    expect(screen.getByText("Usage").tagName).toBe("DIV");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("renders the selected heading level", () => {
    render(<CardTitle tagName="h2">Details</CardTitle>);

    expect(screen.getByRole("heading", { level: 2, name: "Details" })).toHaveAttribute(
      "data-slot",
      "card-title",
    );
  });

  it("keeps the heading element when visual emphasis changes", () => {
    const { rerender } = render(<CardTitle tagName="h3">Rollout</CardTitle>);
    expect(screen.getByRole("heading", { level: 3 })).toHaveClass("text-base");

    rerender(
      <CardTitle tagName="h3" typographyRole="section-title">
        Rollout
      </CardTitle>,
    );
    const heading = screen.getByRole("heading", { level: 3, name: "Rollout" });
    expect(heading).toHaveClass("text-lg");
    expect(heading).toHaveAttribute("data-typography-role", "section-title");
  });
});
