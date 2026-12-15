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
import { FlaskIcon } from "@phosphor-icons/react/ssr";
import { render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { Select, SelectValue } from "@/components/ui/select";
import { defaultProjectIcon, PROJECT_ICON_SWATCHES } from "@/lib/projects/project-icon";

import {
  PageHeader,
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

describe("PageHeader", () => {
  it("keeps a screen-reader-only h1 when the shell owns the title", () => {
    renderWithIntl(<PageHeader title="Projects" actions={<button type="button">Create</button>} />);

    const heading = screen.getByRole("heading", { level: 1, name: "Projects" });
    expect(heading).toHaveClass("sr-only");
    expect(screen.getByRole("button", { name: "Create" }).closest("[data-slot]")).toHaveAttribute(
      "data-slot",
      "page-header-actions",
    );
  });

  it("shows the title, description and status when the page owns its title", () => {
    const { container } = renderWithIntl(
      <PageHeader
        titleVisibility="visible"
        icon={FlaskIcon}
        title="Pricing page headline test"
        description="Splits visitors between two headlines."
        statusLabel="Running"
      />,
    );

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).not.toHaveClass("sr-only");
    expect(heading).toHaveAccessibleName("Pricing page headline test");
    expect(screen.getByText("Splits visitors between two headlines.")).toHaveAttribute(
      "data-slot",
      "page-header-description",
    );
    expect(screen.getByText("Running")).toHaveAttribute("data-slot", "page-header-status");
    const icon = container.querySelector("svg");
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(heading.contains(icon)).toBe(false);
  });

  it("renders only the h1 when there are no controls", () => {
    const { container } = renderWithIntl(<PageHeader title="Quality" />);

    expect(screen.getByRole("heading", { level: 1, name: "Quality" })).toBeInTheDocument();
    expect(container.querySelector("[data-slot=page-header]")).toBeNull();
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
              <WorkspaceFilterSelectTrigger {...props} nativeButton={false} render={<div />}>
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
