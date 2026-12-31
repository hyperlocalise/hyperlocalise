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

import type { ComponentProps } from "react";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorQueueToolbar } from "./content-editor-queue-toolbar";

/** Opens the filter menu and the named category's option list. */
async function openFilterCategory(user: ReturnType<typeof userEvent.setup>, category: string) {
  await user.click(screen.getByRole("button", { name: /^Filter queue/ }));
  await user.click(screen.getByRole("menuitem", { name: category }));
}

describe("ContentEditorQueueToolbar", () => {
  it("includes Hidden in the Crowdin queue filter menu", async () => {
    const user = userEvent.setup();
    const onQueueFilterChange = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={onQueueFilterChange}
        availableQueueFilters={["all", "hidden", "not_hidden"]}
      />,
    );

    await openFilterCategory(user, "Visibility");
    await user.click(screen.getByRole("menuitemradio", { name: "Hidden" }));

    expect(onQueueFilterChange).toHaveBeenCalledWith("hidden");
  });

  it("includes Not hidden in the Crowdin queue filter menu", async () => {
    const user = userEvent.setup();
    const onQueueFilterChange = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={onQueueFilterChange}
        availableQueueFilters={["all", "hidden", "not_hidden"]}
      />,
    );

    await openFilterCategory(user, "Visibility");
    await user.click(screen.getByRole("menuitemradio", { name: "Not hidden" }));

    expect(onQueueFilterChange).toHaveBeenCalledWith("not_hidden");
  });

  it("shows Crowdin extra filters and the sort menu", async () => {
    const user = userEvent.setup();
    const onQueueFilterChange = vi.fn();
    const onQueueSortChange = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={onQueueFilterChange}
        availableQueueFilters={[
          "all",
          "unsaved",
          "qa_issues",
          "machine_translated",
          "with_comments",
        ]}
        queueSort="file_order"
        onQueueSortChange={onQueueSortChange}
        availableQueueSorts={["file_order", "untranslated_first"]}
      />,
    );

    await openFilterCategory(user, "Status");
    expect(
      screen.getByRole("menuitemcheckbox", { name: "Unsaved translations" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "QA issues" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Pre-translated" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Comments" }));
    expect(screen.getByRole("menuitemradio", { name: "With comments" })).toBeInTheDocument();

    await user.keyboard("{Escape}{Escape}");
    await user.click(screen.getByRole("button", { name: "View options" }));
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Ordering" }),
      "untranslated_first",
    );

    expect(onQueueSortChange).toHaveBeenCalledWith("untranslated_first");
  });

  it("clears the filters with a shortcut, also while typing, and keeps the task", async () => {
    const user = userEvent.setup();
    const onQueueFilterChange = vi.fn();
    const onQueueAdvancedChange = vi.fn();
    const toolbar = (queueFilter: "all" | "needs_review", advanced: { visibility?: "hidden" }) => (
      <>
        <textarea aria-label="Translation" />
        <ContentEditorQueueToolbar
          queueFilter={queueFilter}
          onQueueFilterChange={onQueueFilterChange}
          queueAdvanced={{ jobId: "job-1", ...advanced }}
          onQueueAdvancedChange={onQueueAdvancedChange}
        />
      </>
    );
    const { rerender } = renderWithContentEditorProviders(
      toolbar("needs_review", { visibility: "hidden" }),
    );

    await user.click(screen.getByRole("textbox", { name: "Translation" }));
    await user.keyboard("{Alt>}{Shift>}F{/Shift}{/Alt}");
    expect(onQueueFilterChange).toHaveBeenCalledExactlyOnceWith("all");
    expect(onQueueAdvancedChange).toHaveBeenCalledExactlyOnceWith({ jobId: "job-1" });

    // Without a filter there is nothing to clear.
    rerender(toolbar("all", {}));
    await user.keyboard("{Alt>}{Shift>}F{/Shift}{/Alt}");
    expect(onQueueFilterChange).toHaveBeenCalledOnce();
  });

  it("looks for whole words, and keeps the rest of the filters", async () => {
    const user = userEvent.setup();
    const onQueueAdvancedChange = vi.fn();
    const toolbar = (
      props: Pick<ComponentProps<typeof ContentEditorQueueToolbar>, "search" | "queueAdvanced">,
    ) => (
      <ContentEditorQueueToolbar
        onSearchChange={vi.fn()}
        onQueueAdvancedChange={onQueueAdvancedChange}
        providerKind="native"
        {...props}
      />
    );

    const { rerender } = renderWithContentEditorProviders(
      toolbar({ search: "", queueAdvanced: { jobId: "job_1" } }),
    );
    expect(screen.queryByRole("button", { name: "Whole words only" })).not.toBeInTheDocument();

    rerender(toolbar({ search: "cat", queueAdvanced: { jobId: "job_1" } }));
    await user.click(screen.getByRole("button", { name: "Whole words only", pressed: false }));
    expect(onQueueAdvancedChange).toHaveBeenLastCalledWith({ jobId: "job_1", wholeWord: true });

    rerender(toolbar({ search: "", queueAdvanced: { wholeWord: true } }));
    await user.click(screen.getByRole("button", { name: "Whole words only", pressed: true }));
    expect(onQueueAdvancedChange).toHaveBeenLastCalledWith(undefined);
  });

  it("offers regular expressions beside the search, and says when one is not valid", async () => {
    const user = userEvent.setup();
    const onQueueAdvancedChange = vi.fn();
    const onSearchChange = vi.fn();
    const toolbar = (props: Partial<ComponentProps<typeof ContentEditorQueueToolbar>>) => (
      <ContentEditorQueueToolbar
        onSearchChange={onSearchChange}
        onQueueAdvancedChange={onQueueAdvancedChange}
        providerKind="native"
        {...props}
      />
    );
    const { rerender } = renderWithContentEditorProviders(toolbar({ search: "" }));
    expect(screen.queryByRole("button", { name: "Regular expression" })).not.toBeInTheDocument();

    rerender(toolbar({ search: "colou?r" }));
    await user.click(screen.getByRole("button", { name: "Regular expression", pressed: false }));
    expect(onQueueAdvancedChange).toHaveBeenLastCalledWith({ regex: true });

    rerender(toolbar({ search: "colou?r", queueAdvanced: { regex: true } }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // go-svc has no lookahead, though the browser's own expressions do.
    for (const search of ["(colour", "colour(?=s)"]) {
      rerender(toolbar({ search, queueAdvanced: { regex: true }, isSearching: true }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      rerender(toolbar({ search, queueAdvanced: { regex: true } }));
      expect(screen.getByRole("alert")).toHaveTextContent("not a valid regular expression");
      rerender(toolbar({ search }));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    }

    // `tag:` is text in an expression, not the start of a filter.
    rerender(toolbar({ search: "tag:a", queueAdvanced: { regex: true } }));
    fireEvent.change(screen.getByDisplayValue("tag:a"), { target: { value: "tag:a b" } });
    expect(onSearchChange).toHaveBeenLastCalledWith("tag:a b");
  });

  it("has no whole words or regular expressions for a project whose strings another service searches", () => {
    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        search="cat"
        onSearchChange={vi.fn()}
        onQueueAdvancedChange={vi.fn()}
        providerKind="crowdin"
      />,
    );
    expect(screen.queryByRole("button", { name: "Whole words only" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Regular expression" })).not.toBeInTheDocument();
  });

  it("hides sort when untranslated first is not available", () => {
    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={vi.fn()}
        availableQueueFilters={["all"]}
        queueSort="file_order"
        onQueueSortChange={vi.fn()}
        availableQueueSorts={["file_order"]}
      />,
    );

    expect(screen.queryByRole("button", { name: "View options" })).not.toBeInTheDocument();
  });

  it("offers native sort options by key, length, date, QA count, and reverse order", async () => {
    const user = userEvent.setup();
    const onQueueSortChange = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={vi.fn()}
        queueSort="file_order"
        onQueueSortChange={onQueueSortChange}
        providerKind="native"
      />,
    );

    await user.click(screen.getByRole("button", { name: "View options" }));
    const ordering = screen.getByRole("combobox", { name: "Ordering" });
    for (const name of [
      "Reverse file order",
      "Key (A–Z)",
      "Longest source first",
      "Recently updated",
      "Newest added",
    ]) {
      expect(screen.getByRole("option", { name })).toBeInTheDocument();
    }
    await user.selectOptions(ordering, "qa_issues_desc");

    expect(onQueueSortChange).toHaveBeenCalledWith("qa_issues_desc");
  });

  it("keeps search and filter visible until strings are selected", () => {
    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        selectionMode
        onSelectionModeChange={vi.fn()}
        selectedCount={0}
        queueFilter="all"
        onQueueFilterChange={vi.fn()}
        onBulkApprove={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /^Filter queue/ })).toBeInTheDocument();
    expect(screen.queryByRole("toolbar", { name: "Bulk actions" })).not.toBeInTheDocument();
  });

  it("offers Hide and Unhide in the bulk bar More menu", async () => {
    const user = userEvent.setup();
    const onBulkHide = vi.fn();
    const onBulkUnhide = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        selectionMode
        onSelectionModeChange={vi.fn()}
        selectedCount={2}
        onBulkHide={onBulkHide}
        onBulkUnhide={onBulkUnhide}
      />,
    );

    expect(screen.getByRole("toolbar", { name: "Bulk actions" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("menuitem", { name: "Unhide selected" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Hide selected" }));

    expect(onBulkHide).toHaveBeenCalled();
  });

  it("offers Lock and Unlock in the bulk bar More menu", async () => {
    const user = userEvent.setup();
    const onBulkLock = vi.fn();
    const onBulkUnlock = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        selectionMode
        onSelectionModeChange={vi.fn()}
        selectedCount={2}
        onBulkLock={onBulkLock}
        onBulkUnlock={onBulkUnlock}
      />,
    );

    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("menuitem", { name: "Lock selected" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Unlock selected" }));

    expect(onBulkUnlock).toHaveBeenCalled();
  });

  it("names the language on per-language bulk actions when one is given", async () => {
    const user = userEvent.setup();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        selectionMode
        onSelectionModeChange={vi.fn()}
        selectedCount={2}
        bulkActionLocale="de-DE"
        onBulkApprove={vi.fn()}
        onBulkSkip={vi.fn()}
        onBulkHide={vi.fn()}
        onBulkLock={vi.fn()}
        onBulkUnlock={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Approve in German (Germany)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip selected" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("menuitem", { name: "Hide selected" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Lock in German (Germany)" })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Unlock in German (Germany)" }),
    ).toBeInTheDocument();
  });

  it("exits selection mode from the bulk bar", async () => {
    const user = userEvent.setup();
    const onSelectionModeChange = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        selectionMode
        onSelectionModeChange={onSelectionModeChange}
        selectedCount={2}
        onBulkApprove={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(onSelectionModeChange).toHaveBeenCalledWith(false);
  });

  it("disables select-all and bulk mutate while the queue is still loading placeholder data", async () => {
    const user = userEvent.setup();
    const onSelectAllVisible = vi.fn();
    const onBulkHide = vi.fn();
    const onBulkApprove = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        selectionMode
        onSelectionModeChange={vi.fn()}
        visibleCount={12}
        selectedCount={3}
        isQueueLoading
        onSelectAllVisible={onSelectAllVisible}
        onBulkHide={onBulkHide}
        onBulkApprove={onBulkApprove}
      />,
    );

    const selectAll = screen.getByRole("button", { name: /Select all loaded/ });
    const approveSelected = screen.getByRole("button", { name: "Approve selected" });
    expect(selectAll).toBeDisabled();
    expect(approveSelected).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "More" }));
    const hideSelected = screen.getByRole("menuitem", { name: "Hide selected" });
    expect(hideSelected).toHaveAttribute("aria-disabled", "true");

    await user.click(hideSelected);

    expect(onSelectAllVisible).not.toHaveBeenCalled();
    expect(onBulkHide).not.toHaveBeenCalled();
    expect(onBulkApprove).not.toHaveBeenCalled();
  });

  it("disables select-all while a bulk action is pending", async () => {
    const user = userEvent.setup();
    const onSelectAllVisible = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        selectionMode
        onSelectionModeChange={vi.fn()}
        visibleCount={12}
        selectedCount={3}
        isBulkActionPending
        onSelectAllVisible={onSelectAllVisible}
        onClearChecked={vi.fn()}
        onBulkApprove={vi.fn()}
      />,
    );

    const selectAll = screen.getByRole("button", { name: /Select all loaded/ });
    expect(selectAll).toBeDisabled();
    expect(screen.getByRole("button", { name: "More" })).toBeDisabled();

    await user.click(selectAll);

    expect(onSelectAllVisible).not.toHaveBeenCalled();
  });

  it("shows the Select toggle when onSelectionModeChange is provided, even without bulk handlers", async () => {
    const user = userEvent.setup();
    const onSelectionModeChange = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar onSelectionModeChange={onSelectionModeChange} />,
    );

    const selectToggle = screen.getByRole("button", { name: "Select" });
    expect(selectToggle).toHaveAttribute("aria-pressed", "false");

    await user.click(selectToggle);
    expect(onSelectionModeChange).toHaveBeenCalledWith(true);
  });

  it("lists QA qualifier submenu items", async () => {
    const user = userEvent.setup();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={vi.fn()}
        availableQueueFilters={["all", "qa_issues"]}
        providerKind="native"
      />,
    );

    await openFilterCategory(user, "QA issues");

    expect(await screen.findByRole("menuitemradio", { name: "Spelling" })).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: "Any" })).toBeInTheDocument();
  });

  it("adds a field to the filters that are on", async () => {
    const user = userEvent.setup();
    const onQueueFilterChange = vi.fn();
    const onQueueAdvancedChange = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="untranslated"
        onQueueFilterChange={onQueueFilterChange}
        onQueueAdvancedChange={onQueueAdvancedChange}
        queueAdvanced={{ stringType: "icu" }}
        availableQueueFilters={["all", "untranslated"]}
        providerKind="native"
      />,
    );

    await openFilterCategory(user, "Screenshots");
    await user.click(
      screen.getByRole("menuitemradio", { name: "Only automatic matches that need review" }),
    );

    expect(onQueueFilterChange).toHaveBeenLastCalledWith("untranslated");
    expect(onQueueAdvancedChange).toHaveBeenLastCalledWith({
      stringType: "icu",
      screenshots: "auto_only",
    });
  });

  it("lists only the fields the provider can filter by", async () => {
    const user = userEvent.setup();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={vi.fn()}
        availableQueueFilters={["all", "untranslated"]}
        providerKind="phrase"
      />,
    );

    await user.click(screen.getByRole("button", { name: /^Filter queue/ }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Status"]);
  });
});

describe("ContentEditorQueueToolbar key job scope", () => {
  it("keeps the task scope when a preset filter is chosen, and leaves it on request", async () => {
    const user = userEvent.setup();
    const onQueueAdvancedChange = vi.fn();

    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={vi.fn()}
        availableQueueFilters={["all", "hidden", "not_hidden"]}
        queueAdvanced={{ jobId: "job_1", stringType: "plain" }}
        onQueueAdvancedChange={onQueueAdvancedChange}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Showing the strings of one job");

    await openFilterCategory(user, "Visibility");
    await user.click(screen.getByRole("menuitemradio", { name: "Hidden" }));
    expect(onQueueAdvancedChange).toHaveBeenLastCalledWith({ jobId: "job_1", stringType: "plain" });

    await user.click(screen.getByRole("button", { name: "Show all strings" }));
    expect(onQueueAdvancedChange).toHaveBeenLastCalledWith({ stringType: "plain" });
  });
});

describe("ContentEditorQueueToolbar new task hint", () => {
  it("explains how to make a task while ticking, and hides on request", async () => {
    const user = userEvent.setup();
    const onDismissNewTaskHint = vi.fn();
    const props = {
      queueFilter: "all" as const,
      onQueueFilterChange: vi.fn(),
      onSelectionModeChange: vi.fn(),
      onBulkCreateTask: vi.fn(),
      onDismissNewTaskHint,
    };

    const { rerender } = renderWithContentEditorProviders(
      <ContentEditorQueueToolbar {...props} selectionMode={false} />,
    );
    expect(screen.queryByText(/Tick the strings for the new job/)).toBeNull();

    rerender(<ContentEditorQueueToolbar {...props} selectionMode />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Tick the strings for the new job, then choose More → Add to a job…",
    );
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismissNewTaskHint).toHaveBeenCalledTimes(1);
  });

  it("counts the filters that are on", () => {
    renderWithContentEditorProviders(
      <ContentEditorQueueToolbar
        queueFilter="all"
        onQueueFilterChange={vi.fn()}
        onQueueAdvancedChange={vi.fn()}
        availableQueueFilters={["all"]}
        providerKind="native"
        queueAdvanced={{
          stringType: "plural",
          approvalStatus: "not_approved",
          updatedFrom: "2026-11-01",
          updatedTo: "2026-11-20",
        }}
      />,
    );

    expect(screen.getByRole("button", { name: "Filter queue 3" })).toBeInTheDocument();
  });
});
