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
import { autorun, makeAutoObservable } from "mobx";
import { describe, expect, it, vi } from "vite-plus/test";

import { ViewToolbarStore } from "./view-toolbar-store";

class FilterState {
  filter = "all";
  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }
  setFilter(filter: string) {
    this.filter = filter;
  }
}

describe("ViewToolbarStore", () => {
  it("merges extensions by order, then registration order", () => {
    const store = new ViewToolbarStore();
    store.register({
      id: "late",
      views: () => [{ id: "c", label: "C", kind: "saved" }],
    });
    store.register({
      id: "early",
      order: 1,
      views: () => [{ id: "a", label: "A", kind: "system" }],
    });
    store.register({
      id: "default",
      views: () => [{ id: "b", label: "B", kind: "system" }],
    });

    expect(store.views.map((view) => view.id)).toEqual(["a", "c", "b"]);
  });

  it("tracks observable state read inside extension getters", () => {
    const state = new FilterState();
    const store = new ViewToolbarStore();
    store.register({
      id: "queue",
      views: () => [
        { id: "all", label: "All", kind: "system" },
        { id: "untranslated", label: "Untranslated", kind: "system" },
      ],
      selectedViewId: () => state.filter,
      onSelectView: (viewId) => state.setFilter(viewId),
    });

    const seen: string[] = [];
    const dispose = autorun(() => seen.push(store.selectedViewId));
    store.selectView("untranslated");
    dispose();

    expect(state.filter).toBe("untranslated");
    expect(seen).toEqual(["all", "untranslated"]);
  });

  it("routes a selection to the extension that owns the view", () => {
    const store = new ViewToolbarStore();
    const onA = vi.fn();
    const onB = vi.fn();
    store.register({
      id: "a",
      views: () => [{ id: "x", label: "X", kind: "system" }],
      onSelectView: onA,
    });
    store.register({
      id: "b",
      views: () => [{ id: "y", label: "Y", kind: "saved" }],
      onSelectView: onB,
    });

    store.selectView("y");
    store.selectView("missing");

    expect(onA).not.toHaveBeenCalled();
    expect(onB).toHaveBeenCalledExactlyOnceWith("y");
  });

  it("returns the first non-null selection and falls back to an empty id", () => {
    const store = new ViewToolbarStore();
    expect(store.selectedViewId).toBe("");
    store.register({ id: "none", selectedViewId: () => null });
    store.register({ id: "some", selectedViewId: () => "saved-1" });
    expect(store.selectedViewId).toBe("saved-1");
  });

  it("collects quick filters, display toggles, and controls", () => {
    const store = new ViewToolbarStore();
    store.register({
      id: "qa",
      quickFilters: () => [{ id: "qa", label: "QA", active: false, onToggle: () => {} }],
      displayToggles: () => [
        { id: "wrap", label: "Wrap", checked: true, onCheckedChange: () => {} },
      ],
      renderControl: () => "control",
    });

    expect(store.quickFilters.map((filter) => filter.id)).toEqual(["qa"]);
    expect(store.displayToggles.map((toggle) => toggle.id)).toEqual(["wrap"]);
    expect(store.controls.map((control) => control.render())).toEqual(["control"]);
  });

  it("removes an extension on dispose without dropping a newer one with the same id", () => {
    const store = new ViewToolbarStore();
    const disposeFirst = store.register({
      id: "same",
      views: () => [{ id: "old", label: "Old", kind: "system" }],
    });
    const disposeSecond = store.register({
      id: "same",
      views: () => [{ id: "new", label: "New", kind: "system" }],
    });

    disposeFirst();
    expect(store.views.map((view) => view.id)).toEqual(["new"]);

    disposeSecond();
    expect(store.views).toEqual([]);
  });

  it("starts a view through the first extension that can, and routes edit, rename and delete to the owner", () => {
    const store = new ViewToolbarStore();
    const onStart = vi.fn();
    const onEdit = vi.fn();
    const onClose = vi.fn();
    const onRename = vi.fn();
    const onDelete = vi.fn();
    store.register({
      id: "built-in",
      order: 0,
      views: () => [{ id: "all", label: "All", kind: "system" }],
    });
    store.register({
      id: "saved",
      views: () => [{ id: "mine", label: "Mine", kind: "saved" }],
      newView: () => ({ onStart, unsaved: true }),
      viewEditor: () => ({ viewId: null, label: "QA" }),
      onCloseViewEditor: onClose,
      onEditView: onEdit,
      onRenameView: onRename,
      onDeleteView: onDelete,
    });

    expect(store.newView?.unsaved).toBe(true);
    expect(store.viewEditor?.label).toBe("QA");
    expect(store.canEditView("all")).toBe(false);
    expect(store.canRenameView("mine")).toBe(true);
    expect(store.canRenameView("all")).toBe(false);
    expect(store.canDeleteView("all")).toBe(false);

    store.newView?.onStart();
    store.closeViewEditor();
    store.editView("mine");
    store.renameView("mine", "Mine (old)");
    store.deleteView("mine");
    store.deleteView("all");

    expect(onStart).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(onEdit).toHaveBeenCalledExactlyOnceWith("mine");
    expect(onRename).toHaveBeenCalledExactlyOnceWith("mine", "Mine (old)");
    expect(onDelete).toHaveBeenCalledExactlyOnceWith("mine");
  });

  it("merges filter categories and routes toggles and clears to the owner", () => {
    const store = new ViewToolbarStore();
    const selected: Record<string, string[]> = { status: ["reviewed", "pending"] };
    const onToggle = vi.fn((field: string, value: string) => {
      selected[field] = (selected[field] ?? []).filter((item) => item !== value);
    });
    const onTagToggle = vi.fn();
    const onTagClear = vi.fn();
    store.register({
      id: "status",
      filterCategories: () => [
        {
          id: "status",
          label: "Status",
          options: [
            { value: "pending", label: "Pending" },
            { value: "reviewed", label: "Reviewed" },
          ],
        },
      ],
      selectedFilterValues: () => ({ ...selected, ignored: ["x"] }),
      onToggleFilterValue: onToggle,
    });
    store.register({
      id: "tags",
      filterCategories: () => [{ id: "tag", label: "Tag", options: [] }],
      selectedFilterValues: () => ({ tag: ["ui"] }),
      onToggleFilterValue: onTagToggle,
      onClearFilterField: onTagClear,
    });

    expect(store.selectedFilterValues).toEqual({ status: ["reviewed", "pending"], tag: ["ui"] });
    expect(store.activeFilterCount).toBe(3);
    expect(store.activeFilters).toEqual([
      { id: "status", field: "status", fieldLabel: "Status", valueLabel: "Reviewed, Pending" },
      { id: "tag", field: "tag", fieldLabel: "Tag", valueLabel: "ui" },
    ]);

    store.toggleFilterValue("tag", "ui");
    expect(onTagToggle).toHaveBeenCalledExactlyOnceWith("tag", "ui");

    store.clearAllFilters();
    // Without onClearFilterField, each selected value is toggled off.
    expect(onToggle.mock.calls).toEqual([
      ["status", "reviewed"],
      ["status", "pending"],
    ]);
    expect(onTagClear).toHaveBeenCalledExactlyOnceWith("tag");
  });

  it("takes single-owner display options from the first extension and merges the rest", () => {
    const store = new ViewToolbarStore();
    expect(store.hasDisplayOptions).toBe(false);

    const onLayout = vi.fn();
    const onProperty = vi.fn();
    store.register({
      id: "second",
      layouts: () => ({
        options: [{ id: "grid", label: "Grid" }],
        value: "grid",
        onChange: vi.fn(),
      }),
      displayProperties: () => [{ id: "key", label: "Key", visible: true }],
      onToggleDisplayProperty: onProperty,
    });
    store.register({
      id: "first",
      order: 0,
      layouts: () => ({
        options: [{ id: "list", label: "List" }],
        value: "list",
        onChange: onLayout,
      }),
      ordering: () => ({
        options: [{ value: "key", label: "Key" }],
        value: "key",
        onChange: vi.fn(),
        direction: "asc",
      }),
      displayProperties: () => [{ id: "status", label: "Status", visible: false }],
    });

    expect(store.hasDisplayOptions).toBe(true);
    expect(store.layouts?.value).toBe("list");
    expect(store.ordering?.direction).toBe("asc");
    expect(store.grouping).toBeNull();
    expect(store.displayProperties.map((property) => property.id)).toEqual(["status", "key"]);

    store.layouts?.onChange("list");
    store.toggleDisplayProperty("key");
    expect(onLayout).toHaveBeenCalledExactlyOnceWith("list");
    expect(onProperty).toHaveBeenCalledExactlyOnceWith("key");
  });
});
