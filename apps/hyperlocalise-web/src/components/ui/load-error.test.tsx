// @vitest-environment happy-dom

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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { LoadError, type LoadErrorProps } from "./load-error";

function renderLoadError(props: Partial<LoadErrorProps> = {}) {
  return render(
    <IntlProvider locale="en">
      <LoadError title="Terms didn’t load" {...props} />
    </IntlProvider>,
  );
}

describe("LoadError", () => {
  it.each(["default", "compact"] as const)(
    "announces what failed and loads it again (%s)",
    async (size) => {
      const onRetry = vi.fn();
      renderLoadError({ size, description: "The server is busy.", onRetry });

      expect(screen.getByRole("alert")).toHaveTextContent("Terms didn’t load");
      expect(screen.getByRole("alert")).toHaveTextContent("The server is busy.");
      const retry = screen.getByRole("button", { name: "Try again" });
      expect(retry).toHaveAccessibleDescription("Terms didn’t load");

      await userEvent.click(retry);
      expect(onRetry).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps focus and ignores presses while the retry runs", async () => {
    const onRetry = vi.fn();
    const { rerender } = renderLoadError({ onRetry });
    await userEvent.click(screen.getByRole("button"));

    rerender(
      <IntlProvider locale="en">
        <LoadError title="Terms didn’t load" onRetry={onRetry} retrying />
      </IntlProvider>,
    );
    const retry = screen.getByRole("button", { name: "Try again" });
    expect(retry).toHaveFocus();
    expect(retry).toHaveAttribute("aria-busy", "true");

    await userEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("has no button when trying again can’t help, but keeps the other ways on", () => {
    renderLoadError({ actions: <a href="/terms">All terms</a> });

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All terms" })).toBeInTheDocument();
  });

  it.each(["default", "compact"] as const)("can title a page (%s)", (size) => {
    renderLoadError({ size, titleTagName: "h1" });

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Terms didn’t load");
  });
});
