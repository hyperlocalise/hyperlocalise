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

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { Section } from "./section";

describe("Section", () => {
  it("names a part of the page after its title", () => {
    render(
      <Section title="Languages" description="What this project is translated into.">
        <p>French</p>
      </Section>,
    );

    const section = screen.getByRole("region", { name: "Languages" });
    expect(within(section).getByRole("heading", { level: 2 })).toHaveClass("text-lg");
    expect(within(section).getByText("What this project is translated into.")).toBeVisible();
    expect(within(section).getByText("French")).toBeVisible();
  });

  it("makes a group a smaller step in the outline, and not a landmark", () => {
    render(<Section level="group" title="Review" />);

    const group = screen.getByRole("group", { name: "Review" });
    expect(within(group).getByRole("heading", { level: 3 })).toHaveClass("text-sm");
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  it("shows actions beside the title", () => {
    render(<Section title="People" actions={<button type="button">Share</button>} />);

    expect(screen.getByRole("button", { name: "Share" })).toBeVisible();
  });
});
