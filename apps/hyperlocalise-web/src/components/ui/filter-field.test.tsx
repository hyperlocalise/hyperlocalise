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

import { FilterField, FilterSelectTrigger } from "./filter-field";

function renderWithIntl(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

describe("FilterField", () => {
  it("labels a rendered Select trigger and a native control with distinct IDs", () => {
    renderWithIntl(
      <>
        <FilterField
          label="A long status label that can wrap"
          renderControl={(props) => (
            <Select defaultValue="active">
              <FilterSelectTrigger {...props}>
                <SelectValue>Active</SelectValue>
              </FilterSelectTrigger>
            </Select>
          )}
        />
        <FilterField label="Project name" renderControl={(props) => <input {...props} />} />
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
        <FilterField
          label="Sort"
          controlId="workspace-sort"
          labelId="workspace-sort-label"
          renderControl={(props) => (
            <Select defaultValue="newest">
              <FilterSelectTrigger {...props} aria-describedby="sort-description">
                <SelectValue>Newest first</SelectValue>
              </FilterSelectTrigger>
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
