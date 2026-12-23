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

import type { ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { Select, SelectValue } from "@/components/ui/select";
import { defaultProjectIcon, PROJECT_ICON_SWATCHES } from "@/lib/projects/project-icon";

import {
  WorkspaceFilterField,
  WorkspaceFilterSelectTrigger,
  WorkspaceResourceIdentity,
} from "./workspace-resource-shared";

function renderWithIntl(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

describe("WorkspaceResourceIdentity", () => {
  it("uses the project icon swatch assigned to the resource ID", () => {
    const id = "glossary-42";
    const { container } = render(
      <WorkspaceResourceIdentity id={id} kind="glossary" name="Product terms" />,
    );
    const tile = container.querySelector<HTMLElement>("span[aria-hidden]")!;
    const swatch = PROJECT_ICON_SWATCHES[defaultProjectIcon(id).color];

    expect(tile.style.getPropertyValue("--project-icon-bg")).toBe(swatch.background);
    expect(tile.style.getPropertyValue("--project-icon-bg-dark")).toBe(swatch.darkBackground);
  });
});

describe("WorkspaceFilterField", () => {
  it("labels a rendered Select trigger and a native control with distinct IDs", () => {
    renderWithIntl(
      <>
        <WorkspaceFilterField
          label="A long status label that can wrap"
          renderControl={(props) => (
            <Select defaultValue="active">
              <WorkspaceFilterSelectTrigger {...props}>
                <SelectValue>Active</SelectValue>
              </WorkspaceFilterSelectTrigger>
            </Select>
          )}
        />
        <WorkspaceFilterField
          label="Project name"
          renderControl={(props) => <input {...props} />}
        />
      </>,
    );

    const trigger = screen.getByRole("combobox", { name: "A long status label that can wrap" });
    const input = screen.getByRole("textbox", { name: "Project name" });
    expect(trigger.id).toBeTruthy();
    expect(input.id).toBeTruthy();
    expect(trigger.id).not.toBe(input.id);
    expect(screen.getByText("Project name")).toHaveAttribute("for", input.id);
  });

  it("preserves explicit control and label IDs and supplemental descriptions", () => {
    renderWithIntl(
      <>
        <WorkspaceFilterField
          label="Sort"
          controlId="workspace-sort"
          labelId="workspace-sort-label"
          renderControl={(props) => (
            <Select defaultValue="newest">
              <WorkspaceFilterSelectTrigger {...props} aria-describedby="sort-description">
                <SelectValue>Newest first</SelectValue>
              </WorkspaceFilterSelectTrigger>
            </Select>
          )}
        />
        <p id="sort-description">Sorts the provider results.</p>
      </>,
    );

    const trigger = screen.getByRole("combobox", { name: "Sort" });
    expect(trigger).toHaveAttribute("id", "workspace-sort");
    expect(trigger).toHaveAttribute("aria-labelledby", "workspace-sort-label");
    expect(trigger).toHaveAccessibleDescription("Sorts the provider results.");
  });
});
