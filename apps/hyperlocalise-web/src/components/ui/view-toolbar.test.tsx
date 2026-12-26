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
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarDisplayMenu,
  ViewToolbarFilterMenu,
  ViewToolbarViews,
  type ViewToolbarViewItem,
} from "./view-toolbar";

function renderWithIntl(ui: React.ReactElement) {
  return render(<IntlProvider locale="en">{ui}</IntlProvider>);
}

function Harness() {
  const [views, setViews] = useState<ViewToolbarViewItem[]>([
    { id: "all", label: "All segments", kind: "system" },
    { id: "untranslated", label: "Untranslated", kind: "system" },
    { id: "saved-qa", label: "QA Regressions", kind: "saved" },
  ]);
  const [selectedView, setSelectedView] = useState("all");
  const [selectedFilters, setSelectedFilters] = useState<Record<string, string[]>>({});
  const [layout, setLayout] = useState<"side-by-side" | "all-languages">("side-by-side");
  const [visibleProps, setVisibleProps] = useState<string[]>(["key", "status"]);

  function toggleValue(field: string, value: string) {
    setSelectedFilters((prev) => {
      const current = prev[field] ?? [];
      const next = current.includes(value)
        ? current.filter((v) => v !== value)
        : [...current, value];
      const copy = { ...prev };
      if (next.length === 0) delete copy[field];
      else copy[field] = next;
      return copy;
    });
  }

  const activeCount = Object.values(selectedFilters).reduce((sum, list) => sum + list.length, 0);

  return (
    <>
      <ViewToolbar>
        <ViewToolbarViews
          views={views}
          selectedViewId={selectedView}
          onSelectView={setSelectedView}
          onNewView={() => {}}
          onDeleteSavedView={(id) => setViews((prev) => prev.filter((v) => v.id !== id))}
        />
        <ViewToolbarControls>
          <ViewToolbarFilterMenu
            categories={[
              {
                id: "status",
                label: "Status",
                options: [
                  { value: "untranslated", label: "Untranslated" },
                  { value: "needs_review", label: "Needs review" },
                ],
              },
            ]}
            selectedValues={selectedFilters}
            onToggleValue={toggleValue}
            activeCount={activeCount}
            quickFilters={[
              {
                id: "quick-untranslated",
                label: "Untranslated only",
                active: (selectedFilters.status ?? []).includes("untranslated"),
                onToggle: () => toggleValue("status", "untranslated"),
              },
            ]}
          />
          <ViewToolbarDisplayMenu
            layouts={[
              { id: "side-by-side", label: "Side by side" },
              { id: "all-languages", label: "All languages" },
            ]}
            layout={layout}
            onLayoutChange={setLayout}
            properties={[
              { id: "key", label: "String key", visible: visibleProps.includes("key") },
              { id: "status", label: "Status", visible: visibleProps.includes("status") },
            ]}
            onToggleProperty={(propId) =>
              setVisibleProps((prev) =>
                prev.includes(propId) ? prev.filter((p) => p !== propId) : [...prev, propId],
              )
            }
          />
        </ViewToolbarControls>
      </ViewToolbar>
      <ViewToolbarActiveFilters
        filters={Object.entries(selectedFilters).map(([field, values]) => ({
          id: field,
          field,
          fieldLabel: "Status",
          valueLabel: values.join(", "),
        }))}
        onRemove={(field) =>
          setSelectedFilters((prev) => {
            const copy = { ...prev };
            delete copy[field];
            return copy;
          })
        }
        onClearAll={() => setSelectedFilters({})}
      />
    </>
  );
}

describe("ViewToolbar", () => {
  it("switches between built-in and saved views and supports deleting views", () => {
    renderWithIntl(<Harness />);

    const untranslated = screen.getByRole("button", { name: "Untranslated" });
    expect(untranslated).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(untranslated);
    expect(untranslated).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Options for QA Regressions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(screen.queryByRole("button", { name: "QA Regressions" })).toBeNull();
  });

  it("toggles quick filters, renders active filter chips, and clears them", () => {
    renderWithIntl(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(screen.getByRole("button", { name: "Untranslated only" }));

    expect(screen.getByRole("button", { name: "Remove Status filter" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByRole("button", { name: "Remove Status filter" })).toBeNull();
  });

  it("formats large active filter counts with Intl.NumberFormat", () => {
    renderWithIntl(
      <ViewToolbarFilterMenu
        categories={[]}
        selectedValues={{}}
        onToggleValue={vi.fn()}
        activeCount={1284}
      />,
    );
    expect(screen.getByText("1,284")).toBeInTheDocument();
  });

  it("finds a value from the search and applies it with Enter", () => {
    renderWithIntl(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const search = screen.getByRole("textbox", { name: "Filter by…" });
    fireEvent.change(search, { target: { value: "review" } });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(screen.getByRole("menuitemcheckbox", { name: "Status Needs review" })).toBeChecked();
  });

  it("switches layout and toggles display properties", () => {
    renderWithIntl(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: "Display options" }));
    const allLanguages = screen.getByRole("radio", { name: "All languages" });
    fireEvent.click(allLanguages);
    expect(allLanguages).toHaveAttribute("aria-checked", "true");

    const keyProp = screen.getByRole("button", { name: "String key" });
    expect(keyProp).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(keyProp);
    expect(keyProp).toHaveAttribute("aria-pressed", "false");
  });

  it("offers a new view, a form for each one, and to update the changed one", () => {
    const onNewView = vi.fn();
    const onClose = vi.fn();
    const onEdit = vi.fn();
    const onUpdate = vi.fn();
    const toolbar = (props: Partial<React.ComponentProps<typeof ViewToolbarViews>>) => (
      <IntlProvider locale="en">
        <ViewToolbarViews
          views={[{ id: "mine", label: "Mine", kind: "saved" }]}
          selectedViewId=""
          onSelectView={() => {}}
          onNewView={onNewView}
          onCloseViewEditor={onClose}
          onEditSavedView={onEdit}
          onUpdateSavedView={onUpdate}
          {...props}
        />
      </IntlProvider>
    );
    const { rerender } = render(toolbar({}));
    const newView = screen.getByRole("button", { name: "New view", expanded: false });
    fireEvent.click(newView);
    expect(onNewView).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Options for Mine" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit view" }));
    expect(onEdit).toHaveBeenCalledExactlyOnceWith("mine");

    rerender(toolbar({ hasUnsavedState: true }));
    expect(newView).toHaveTextContent("Save view");
    const changed = [{ id: "mine", label: "Mine", kind: "saved" as const, changed: true }];
    rerender(toolbar({ hasUnsavedState: true, views: changed }));
    expect(newView).toHaveTextContent("Save as new view");
    fireEvent.click(screen.getByRole("button", { name: "Update “Mine”" }));
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith("mine");

    rerender(toolbar({ viewEditor: { viewId: null, label: "Release" } }));
    expect(newView).toHaveAttribute("aria-expanded", "true");
    expect(newView).toHaveTextContent("Release");
    fireEvent.click(newView);
    expect(onClose).toHaveBeenCalledOnce();
    // The form took the focus with it, so the button gets it back.
    newView.blur();
    rerender(toolbar({}));
    expect(newView).toHaveFocus();
  });

  it("renames a saved view in place and respects per-view flags", () => {
    const onRename = vi.fn();
    const onDelete = vi.fn();
    renderWithIntl(
      <ViewToolbarViews
        views={[
          { id: "all", label: "All", kind: "system" },
          { id: "mine", label: "Mine", kind: "saved" },
          { id: "shared", label: "Shared", kind: "saved", canRename: false, canDelete: false },
        ]}
        selectedViewId="all"
        onSelectView={() => {}}
        onRenameSavedView={onRename}
        onDeleteSavedView={onDelete}
      />,
    );

    expect(screen.queryByRole("button", { name: "Options for Shared" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Options for Mine" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(onDelete).toHaveBeenCalledExactlyOnceWith("mine");

    fireEvent.doubleClick(screen.getByRole("button", { name: "Shared" }));
    expect(screen.queryByRole("textbox", { name: "Rename Shared" })).toBeNull();

    fireEvent.doubleClick(screen.getByRole("button", { name: "Mine" }));
    const input = screen.getByRole("textbox", { name: "Rename Mine" });
    fireEvent.change(input, { target: { value: "  QA pass  " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onRename).toHaveBeenCalledExactlyOnceWith("mine", "QA pass");
    expect(screen.queryByRole("textbox", { name: "Rename Mine" })).toBeNull();

    fireEvent.doubleClick(screen.getByRole("button", { name: "Mine" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Rename Mine" }), { key: "Escape" });
    expect(onRename).toHaveBeenCalledTimes(1);
  });
});
