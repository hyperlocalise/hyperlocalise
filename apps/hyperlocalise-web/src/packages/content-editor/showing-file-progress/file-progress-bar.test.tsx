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
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { FileProgressBar } from "./file-progress-bar";

function renderBar(props: Partial<ComponentProps<typeof FileProgressBar>> = {}) {
  const onFilterChange = vi.fn();
  render(
    <IntlProvider locale="en">
      <FileProgressBar
        locale="vi"
        counts={{
          total: 50,
          untranslated: 10,
          needsReview: 8,
          approved: 32,
          wordsLeft: 148,
          qaIssues: 0,
          openQueries: 3,
        }}
        activeFilter={null}
        canFilterBy={() => true}
        onFilterChange={onFilterChange}
        {...props}
      />
    </IntlProvider>,
  );
  return onFilterChange;
}

describe("FileProgressBar", () => {
  it("shows how far the file is", () => {
    renderBar();
    expect(screen.getByRole("group", { name: "File progress" })).toHaveTextContent("64%");
    expect(screen.getByText("148 words left")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "0 QA issues" })).toBeInTheDocument();
  });

  it("filters by a number, and shows every string when it is pressed again", async () => {
    const user = userEvent.setup();
    const onFilterChange = renderBar({ activeFilter: "needs_review" });

    await user.click(screen.getByRole("button", { name: "3 Open queries" }));
    expect(onFilterChange).toHaveBeenLastCalledWith("has_issues");

    const active = screen.getByRole("button", { name: "8 Needs review", pressed: true });
    await user.click(active);
    expect(onFilterChange).toHaveBeenLastCalledWith(null);
  });

  it("shortens large numbers", () => {
    renderBar({
      counts: { total: 120_900, untranslated: 98_412, needsReview: 6_100, approved: 16_388 },
    });
    expect(screen.getByRole("button", { name: "98.4K Untranslated" })).toBeInTheDocument();
    expect(screen.queryByText(/words left/)).toBeNull();
    expect(screen.queryByText("QA issues")).toBeNull();
  });

  it("shows plain numbers where the strings can't be filtered", () => {
    renderBar({ canFilterBy: () => false });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Untranslated")).toBeInTheDocument();
  });
});
