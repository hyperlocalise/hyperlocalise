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

import { EmptyTitle } from "./empty";

describe("EmptyTitle", () => {
  it("renders a div by default", () => {
    render(<EmptyTitle>No glossaries</EmptyTitle>);

    expect(screen.getByText("No glossaries").tagName).toBe("DIV");
    expect(screen.getByText("No glossaries")).toHaveClass("text-lg", "font-semibold");
  });

  it("keeps the heading element when visual emphasis changes", () => {
    const { rerender } = render(<EmptyTitle tagName="h2">No variants yet</EmptyTitle>);
    expect(screen.getByRole("heading", { level: 2 })).toHaveClass("text-lg");

    rerender(
      <EmptyTitle tagName="h2" typographyRole="card-title">
        No variants yet
      </EmptyTitle>,
    );
    const heading = screen.getByRole("heading", { level: 2, name: "No variants yet" });
    expect(heading).toHaveClass("text-base");
    expect(heading).toHaveAttribute("data-slot", "empty-title");
  });
});
