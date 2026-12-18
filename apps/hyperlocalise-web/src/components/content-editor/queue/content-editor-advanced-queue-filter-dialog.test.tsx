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

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorAdvancedQueueFilterDialog } from "./content-editor-advanced-queue-filter-dialog";

function triggerTexts() {
  return screen
    .getAllByRole("combobox")
    .map((trigger) => trigger.querySelector("[data-slot=select-value]")?.textContent);
}

function renderDialog(
  props: Partial<Parameters<typeof ContentEditorAdvancedQueueFilterDialog>[0]> = {},
) {
  return renderWithContentEditorProviders(
    <ContentEditorAdvancedQueueFilterDialog
      open
      onOpenChange={vi.fn()}
      onApply={vi.fn()}
      providerKind="crowdin"
      {...props}
    />,
  );
}

describe("ContentEditorAdvancedQueueFilterDialog", () => {
  it("shows each choice's wording in its trigger, not the stored value", async () => {
    renderDialog();
    await screen.findByRole("dialog", { name: "Advanced Filter" });

    const triggers = screen.getAllByRole("combobox");
    expect(triggers.length).toBeGreaterThan(2);
    for (const trigger of triggers) {
      expect(trigger.textContent).not.toMatch(/__none__|include_all|exclude_all/);
    }
    expect(screen.getByLabelText("String type")).toHaveTextContent("Select…");
    expect(triggerTexts()).toEqual(
      expect.arrayContaining(["Labels: Include All", "Labels: Exclude All"]),
    );
  });

  it("shows the chosen option's wording after a choice", async () => {
    const user = userEvent.setup();
    renderDialog({ value: { includeLabelMode: "include_any" } });
    await screen.findByRole("dialog", { name: "Advanced Filter" });

    expect(triggerTexts()).toContain("Labels: Include Any");

    await user.click(screen.getByLabelText("String type"));
    await user.click(screen.getByRole("option", { name: "ICU" }));

    expect(screen.getByLabelText("String type")).toHaveTextContent("ICU");
  });

  it("refuses a date range that ends before it starts", async () => {
    const onApply = vi.fn();
    renderDialog({
      onApply,
      value: { updatedFrom: "2026-11-20", updatedTo: "2026-11-10" },
    });
    await screen.findByRole("dialog", { name: "Advanced Filter" });

    expect(screen.getByRole("alert")).toHaveTextContent("The end date is before the start date.");
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
  });

  it("applies a one-day range", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    renderDialog({ onApply, value: { updatedFrom: "2026-11-10", updatedTo: "2026-11-10" } });
    await screen.findByRole("dialog", { name: "Advanced Filter" });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith({ updatedFrom: "2026-11-10", updatedTo: "2026-11-10" });
  });

  it("clears the applied filter at once on Reset", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    const onOpenChange = vi.fn();
    renderDialog({ onApply, onOpenChange, value: { stringType: "icu" } });
    await screen.findByRole("dialog", { name: "Advanced Filter" });

    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(onApply).toHaveBeenCalledWith(undefined);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("offers the partial statuses on native projects", async () => {
    const user = userEvent.setup();
    renderDialog({ providerKind: "native" });
    await screen.findByRole("dialog", { name: "Advanced Filter" });

    await user.click(screen.getByLabelText("Translation status"));
    expect(screen.getByRole("option", { name: "Partially translated" })).toBeInTheDocument();
  });

  it("applies only the strings with no labels", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();
    renderDialog({ onApply, providerKind: "native" });
    await screen.findByRole("dialog", { name: "Advanced Filter" });

    await user.click(screen.getByRole("checkbox", { name: "Only strings with no labels" }));
    await user.click(screen.getByRole("button", { name: "Apply" }));
    expect(onApply).toHaveBeenCalledWith({ withoutLabels: true });
  });

  it("names the time zone the days are counted in on native projects", async () => {
    renderDialog({ providerKind: "native" });
    await screen.findByRole("dialog", { name: "Advanced Filter" });

    expect(
      screen.getByText(
        `Days are counted in your time zone (${Intl.DateTimeFormat().resolvedOptions().timeZone}).`,
      ),
    ).toBeInTheDocument();
  });
});
