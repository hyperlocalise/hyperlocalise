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

import { ProjectTargetLocalesPicker } from "./project-locale-picker";

afterEach(cleanup);

function renderTargetLocalesPicker(
  props: Partial<Parameters<typeof ProjectTargetLocalesPicker>[0]> = {},
) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <ProjectTargetLocalesPicker
        value={["fr-FR", "zu-ZA"]}
        sourceLocale="en-US"
        onChange={vi.fn()}
        {...props}
      />
    </IntlProvider>,
  );
}

describe("ProjectTargetLocalesPicker", () => {
  it("shows target locale display names while keeping locale codes in button labels", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    renderTargetLocalesPicker({ onChange });

    expect(screen.getByText("French (France)")).toBeInTheDocument();
    expect(screen.getByText("Zulu (South Africa)")).toBeInTheDocument();
    expect(screen.queryByText("fr-FR")).not.toBeInTheDocument();
    expect(screen.queryByText("zu-ZA")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "French (France) (fr-FR)" }));

    expect(onChange).toHaveBeenCalledWith(["zu-ZA"]);
  });

  it("marks the chosen locales as pressed", () => {
    renderTargetLocalesPicker();

    expect(screen.getByRole("button", { name: "French (France) (fr-FR)" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "German (Germany) (de-DE)" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("explains a typed source locale even when the last save left another error", async () => {
    const user = userEvent.setup();
    renderTargetLocalesPicker({ value: [], error: "Select at least one valid target locale." });

    await user.click(screen.getByRole("button", { name: "Add other target locale" }));
    await user.type(screen.getByPlaceholderText("Other target locale"), "en-US");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Target locale cannot match the source locale.",
    );
  });

  it("adds a typed locale, and keeps one that is chosen already", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderTargetLocalesPicker({ onChange });

    for (const locale of ["fr-FR", "FR-fr"]) {
      await user.click(screen.getByRole("button", { name: "Add other target locale" }));
      await user.type(screen.getByPlaceholderText("Other target locale"), locale);
      await user.click(screen.getByRole("button", { name: "Add" }));
    }
    expect(onChange).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Add other target locale" }));
    await user.type(screen.getByPlaceholderText("Other target locale"), "fr-CA");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(["fr-CA", "fr-FR", "zu-ZA"]);
  });
});
