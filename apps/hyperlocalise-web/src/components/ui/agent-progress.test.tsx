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

import { AgentLoader, AgentProgress } from "./agent-progress";

describe("AgentProgress", () => {
  it("reports the real percentage and puts the unicorn at the tip", () => {
    const { container } = render(<AgentProgress value={65} aria-label="de-DE" />);

    expect(screen.getByRole("progressbar", { name: "de-DE" })).toHaveAttribute(
      "aria-valuenow",
      "65",
    );
    expect(container.querySelector<HTMLElement>(".agent-rider")?.getAttribute("style")).toContain(
      "65%",
    );
  });

  it("reports no number while there is nothing to count", () => {
    render(<AgentProgress value={null} aria-label="Preparing" />);

    expect(screen.getByRole("progressbar", { name: "Preparing" })).not.toHaveAttribute(
      "aria-valuenow",
    );
  });

  it("keeps the bar without a unicorn in long lists", () => {
    const { container } = render(<AgentProgress value={35} unicorn={false} aria-label="ja-JP" />);

    expect(screen.getByRole("progressbar", { name: "ja-JP" })).toBeInTheDocument();
    expect(container.querySelector(".agent-rider")).toBeNull();
  });
});

describe("AgentLoader", () => {
  it("is named only when nothing beside it says what is going on", () => {
    const { rerender } = render(<AgentLoader />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    rerender(<AgentLoader label="Translating" />);
    expect(screen.getByRole("img", { name: "Translating" })).toBeInTheDocument();
  });
});
