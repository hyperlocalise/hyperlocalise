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
import { useState, type ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { IssueListToolbar } from "./issue-list-toolbar";
import { clearIssueListFilters, type IssueListUrlState } from "./issue-list-url-state";

const baseState: IssueListUrlState = {
  view: "all_open",
  search: "",
  sort: "status",
  sortDir: "asc",
};

function ToolbarHarness({
  initialState = baseState,
  onStateChange,
  actions,
}: {
  initialState?: IssueListUrlState;
  onStateChange?: (patch: Partial<IssueListUrlState>) => void;
  actions?: ReactNode;
}) {
  const [state, setState] = useState(initialState);
  const [searchDraft, setSearchDraft] = useState(initialState.search);

  return (
    <IntlProvider locale="en">
      <IssueListToolbar
        state={state}
        searchDraft={searchDraft}
        onSearchDraftChange={setSearchDraft}
        onStateChange={(patch) => {
          onStateChange?.(patch);
          setState((current) => ({ ...current, ...patch }));
        }}
        onClearFilters={() => {
          setState((current) => clearIssueListFilters(current));
          setSearchDraft("");
        }}
        projects={[
          { id: "project_website", name: "Website localization" },
          { id: "project_mobile", name: "Mobile app" },
        ]}
        locales={["de-DE", "fr-FR"]}
        actions={actions}
      />
    </IntlProvider>
  );
}

describe("IssueListToolbar", () => {
  it("renders ViewToolbar with preset views and switches views", () => {
    const onStateChange = vi.fn();
    render(<ToolbarHarness onStateChange={onStateChange} />);

    expect(document.querySelector('[data-slot="view-toolbar"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All open" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const qaTriage = screen.getByRole("button", { name: "QA triage" });
    fireEvent.click(qaTriage);

    expect(onStateChange).toHaveBeenCalledWith({ view: "qa_triage" });
    expect(qaTriage).toHaveAttribute("aria-pressed", "true");
  });

  it("expands search input and clears it on Escape", () => {
    render(<ToolbarHarness />);

    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    const input = screen.getByRole("searchbox", { name: "Search" });
    fireEvent.change(input, { target: { value: "checkout" } });
    expect(input).toHaveValue("checkout");

    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.queryByRole("searchbox", { name: "Search" })).toBeNull();
  });

  it("applies quick filters and cascading category filters, renders active chips, and clears them", () => {
    const onStateChange = vi.fn();
    render(<ToolbarHarness onStateChange={onStateChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(screen.getByRole("button", { name: "Unassigned" }));
    expect(onStateChange).toHaveBeenCalledWith({ assignee: "unassigned" });

    fireEvent.click(screen.getByRole("menuitem", { name: "Locale" }));
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: /French \(France\)/i }));
    expect(onStateChange).toHaveBeenCalledWith({ locale: "fr-FR" });

    expect(screen.getByRole("button", { name: "Remove Assignee filter" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Locale filter" })).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove Locale filter" }));
    expect(screen.queryByRole("button", { name: "Remove Locale filter" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByRole("button", { name: "Remove Assignee filter" })).toBeNull();
  });

  it("excludes search from filter count badge and clears search via chip removal", () => {
    render(
      <ToolbarHarness
        initialState={{
          ...baseState,
          status: "open",
          search: "checkout",
        }}
      />,
    );

    const filterTrigger = screen.getByRole("button", { name: "Filter" });
    expect(filterTrigger).toHaveTextContent("1");
    expect(screen.getByRole("button", { name: "Remove Search filter" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove Search filter" }));
    expect(screen.queryByRole("button", { name: "Remove Search filter" })).toBeNull();
    expect(screen.queryByRole("searchbox", { name: "Search" })).toBeNull();
  });

  it("updates sort field and toggles sort direction from Display options", () => {
    const onStateChange = vi.fn();
    render(<ToolbarHarness onStateChange={onStateChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Display options" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Ordering" }), {
      target: { value: "priority" },
    });
    expect(onStateChange).toHaveBeenCalledWith({ sort: "priority" });

    fireEvent.click(screen.getByRole("button", { name: "Reverse sort direction" }));
    expect(onStateChange).toHaveBeenCalledWith({ sortDir: "desc" });
  });

  it("renders optional page actions inside ViewToolbarControls", () => {
    render(<ToolbarHarness actions={<button type="button">Issue</button>} />);

    const controls = document.querySelector('[data-slot="view-toolbar-controls"]');
    expect(controls).toContainElement(screen.getByRole("button", { name: "Issue" }));
  });
});
