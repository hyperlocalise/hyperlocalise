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

import { SettingsItem } from "./settings-item";
import { SettingsSection } from "./settings-section";

describe("SettingsSection", () => {
  it("groups settings and associates labels with their controls", () => {
    render(
      <SettingsSection title="Appearance">
        <SettingsItem label="Theme" description="Choose a color appearance." htmlFor="theme">
          <select id="theme" defaultValue="system">
            <option value="system">System</option>
          </select>
        </SettingsItem>
        <SettingsItem label="Editor density">Comfortable</SettingsItem>
      </SettingsSection>,
    );

    expect(screen.getByRole("heading", { name: "Appearance" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Theme" })).toHaveValue("system");
    expect(screen.getByText("Choose a color appearance.")).toBeInTheDocument();
    expect(screen.getByText("Editor density")).toBeInTheDocument();
    expect(screen.getByText("Comfortable")).toBeInTheDocument();
  });
});
