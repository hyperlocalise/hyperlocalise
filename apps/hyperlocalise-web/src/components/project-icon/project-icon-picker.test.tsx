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

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { ProjectIcon } from "@/lib/projects/project-icon";

import { ProjectIconPicker } from "./project-icon-picker";

afterEach(cleanup);

function renderPicker(props: Partial<Parameters<typeof ProjectIconPicker>[0]> = {}) {
  const onChange = vi.fn<(icon: ProjectIcon) => void>();
  const onReset = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}}>
      <ProjectIconPicker
        value={{ type: "icon", name: "rocket", color: "mint" }}
        isCustom
        onChange={onChange}
        onReset={onReset}
        {...props}
      />
    </IntlProvider>,
  );
  return { onChange, onReset };
}

describe("ProjectIconPicker", () => {
  it("picks an icon, a color and an emoji", async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();

    await user.click(screen.getByRole("button", { name: "Change project icon" }));
    await user.click(await screen.findByRole("button", { name: "globe" }));
    expect(onChange).toHaveBeenLastCalledWith({ type: "icon", name: "globe", color: "mint" });

    await user.click(screen.getByRole("radio", { name: "Lavender" }));
    expect(onChange).toHaveBeenLastCalledWith({ type: "icon", name: "rocket", color: "lavender" });

    await user.click(screen.getByRole("tab", { name: "Emojis" }));
    await user.type(screen.getByRole("searchbox", { name: "Search emojis…" }), "sushi");
    await user.click(screen.getByRole("button", { name: "sushi" }));
    expect(onChange).toHaveBeenLastCalledWith({ type: "emoji", emoji: "🍣", color: "mint" });
  });

  it("filters icons by keyword and says when nothing matches", async () => {
    const user = userEvent.setup();
    renderPicker();

    await user.click(screen.getByRole("button", { name: "Change project icon" }));
    const search = await screen.findByRole("searchbox", { name: "Search icons…" });
    await user.type(search, "launch");
    expect(screen.getByRole("button", { name: "rocket" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "globe" })).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.getByText("Nothing matches “zzz”")).toBeInTheDocument();
  });

  it("offers a reset only for a picked icon", async () => {
    const user = userEvent.setup();
    const { onReset } = renderPicker();
    await user.click(screen.getByRole("button", { name: "Change project icon" }));
    await user.click(await screen.findByRole("button", { name: "Reset to default" }));
    expect(onReset).toHaveBeenCalledOnce();

    cleanup();
    renderPicker({ isCustom: false });
    await user.click(screen.getByRole("button", { name: "Change project icon" }));
    await screen.findByRole("searchbox", { name: "Search icons…" });
    expect(screen.queryByRole("button", { name: "Reset to default" })).not.toBeInTheDocument();
  });
});
