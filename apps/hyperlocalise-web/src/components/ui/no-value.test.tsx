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
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { DueDate } from "./due-date";
import { NoValue, ValueLoadError } from "./no-value";

const show = (children: ReactNode) =>
  render(
    <IntlProvider locale="en" messages={{}}>
      {children}
    </IntlProvider>,
  );

afterEach(cleanup);

describe("NoValue", () => {
  it("is a dash with a name", () => {
    show(<NoValue />);
    expect(screen.getByRole("img", { name: "No value" }).textContent).toBe("—");
  });

  it("can say what is missing", () => {
    show(<NoValue label="No role" />);
    expect(screen.getByRole("img", { name: "No role" })).toBeTruthy();
  });

  it("stands where a due date is missing", () => {
    show(<DueDate value={null} />);
    expect(screen.getByRole("img", { name: "No due date" })).toBeTruthy();
  });
});

describe("ValueLoadError", () => {
  it("says so and loads again", async () => {
    const onRetry = vi.fn();
    show(<ValueLoadError onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: "Try again", description: "Couldn't load" });
    await userEvent.click(button);
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("has no button when trying again can't help", () => {
    show(<ValueLoadError />);
    expect(screen.getByText("Couldn't load")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
