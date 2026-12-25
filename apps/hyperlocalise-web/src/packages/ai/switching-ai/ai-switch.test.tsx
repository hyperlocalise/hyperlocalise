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
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { AiSwitch } from "./ai-switch";

function renderSwitch(overrides: Partial<Parameters<typeof AiSwitch>[0]> = {}) {
  const onChange = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}}>
      <AiSwitch
        scope="project"
        aiDisabled={false}
        canChange
        isSaving={false}
        onChange={onChange}
        {...overrides}
      />
    </IntlProvider>,
  );
  return { onChange, user: userEvent.setup() };
}

describe("AiSwitch", () => {
  it("switches AI off at once", async () => {
    const { onChange, user } = renderSwitch();

    await user.click(screen.getByRole("switch", { name: "Use AI" }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("asks before it switches AI back on", async () => {
    const { onChange, user } = renderSwitch({ aiDisabled: true });
    const control = screen.getByRole("switch", { name: "Use AI" });
    expect(control).not.toBeChecked();

    await user.click(control);
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Keep AI off" }));
    expect(onChange).not.toHaveBeenCalled();

    await user.click(control);
    await user.click(screen.getByRole("button", { name: "Switch AI on" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("says that a wider switch wins, and still lets this one be set", async () => {
    const { onChange, user } = renderSwitch({ offAbove: "team" });
    expect(screen.getByText(/AI is off for the team that owns this project/)).toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "Use AI" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("can only be read by people who may not change it", () => {
    renderSwitch({ canChange: false });

    expect(screen.getByText("View only.")).toBeVisible();
    expect(screen.getByText("On")).toBeVisible();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
