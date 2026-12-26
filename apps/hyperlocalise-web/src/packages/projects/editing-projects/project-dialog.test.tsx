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

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProjectDialog } from "./project-dialog";
import {
  createEmptyProjectForm,
  type ProjectFormValues,
  type ProjectTemplateChoice,
} from "./project-form";

afterEach(cleanup);

const initialValues = createEmptyProjectForm();

function renderDialog({
  isSaving = false,
  templates = [],
  values = initialValues,
  canCopyAccess = false,
  onSubmit = vi.fn(),
}: {
  isSaving?: boolean;
  templates?: ProjectTemplateChoice[];
  values?: ProjectFormValues;
  canCopyAccess?: boolean;
  onSubmit?: (values: ProjectFormValues) => void;
} = {}) {
  const onOpenChange = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}}>
      <ProjectDialog
        open
        title="Create project"
        description="Add a project"
        mode="create"
        initialValues={values}
        templates={templates}
        canCopyAccess={canCopyAccess}
        isSaving={isSaving}
        onOpenChange={onOpenChange}
        onSubmit={onSubmit}
      />
    </IntlProvider>,
  );
  return onOpenChange;
}

describe("ProjectDialog", () => {
  it("closes at once when nothing was changed", async () => {
    const user = userEvent.setup();
    const onOpenChange = renderDialog();

    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("keeps what was typed when the user goes back to editing", async () => {
    const user = userEvent.setup();
    const onOpenChange = renderDialog();
    await user.type(await screen.findByRole("textbox", { name: "Name" }), "Checkout");

    await user.keyboard("{Escape}");
    const confirm = await screen.findByRole("alertdialog", { name: "Discard your changes?" });
    await user.click(within(confirm).getByRole("button", { name: "Keep editing" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Name" })).toHaveValue("Checkout");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes once the user confirms that a changed language can be lost", async () => {
    const user = userEvent.setup();
    const onOpenChange = renderDialog();
    await user.click(await screen.findByRole("button", { name: /^Target languages:/ }));
    await user.click(await screen.findByRole("option", { name: /de-DE$/ }));
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).not.toHaveBeenCalled();
    const confirm = await screen.findByRole("alertdialog");
    await user.click(within(confirm).getByRole("button", { name: "Discard changes" }));

    expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("stays open while it saves", async () => {
    const user = userEvent.setup();
    const onOpenChange = renderDialog({ isSaving: true });
    await screen.findByRole("dialog");

    await user.keyboard("{Escape}");

    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("names the chosen starting point, not its ID", async () => {
    const user = userEvent.setup();
    renderDialog({
      templates: [
        {
          id: "7c0f3d5e-1b2a-4c3d-8e4f-5a6b7c8d9e0f",
          name: "App UI strings",
          sourceLocale: "en-GB",
          targetLocales: ["it-IT"],
          projectDescription: "",
          translationContext: "",
        } as ProjectTemplateChoice,
      ],
    });
    const picker = await screen.findByRole("button", { name: /^Start from:/ });
    expect(picker).toHaveTextContent("Blank project");

    await user.click(picker);
    await user.click(await screen.findByRole("option", { name: /App UI strings/ }));

    await waitFor(() => expect(picker).toHaveTextContent("App UI strings"));
    // Its languages come with it.
    expect(screen.getByRole("button", { name: /^Target languages:/ })).toHaveAccessibleName(
      "Target languages: Italian (Italy)",
    );
  });

  const copyValues: ProjectFormValues = {
    ...initialValues,
    name: "Checkout (copy)",
    copyFromProjectId: "project_checkout",
    copyAccess: true,
  };

  it("copies a project without offering templates, and shares the copy only if asked", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderDialog({
      values: copyValues,
      canCopyAccess: true,
      onSubmit,
      templates: [{ id: "template", name: "App UI strings" } as ProjectTemplateChoice],
    });
    expect(await screen.findByRole("textbox", { name: "Name" })).toHaveValue("Checkout (copy)");
    expect(screen.queryByRole("button", { name: /^Start from:/ })).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("checkbox", { name: "Share the copy with the same teams and people" }),
    );
    await user.click(screen.getByRole("button", { name: "Create project" }));

    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ ...copyValues, copyAccess: false });
  });

  it("does not offer to copy who has access to someone who can't share projects", async () => {
    renderDialog({ values: { ...copyValues, copyAccess: false } });
    await screen.findByRole("textbox", { name: "Name" });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("asks for a name and a target locale", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderDialog({ values: { ...initialValues, targetLocales: [] }, onSubmit });
    await user.click(await screen.findByRole("button", { name: "Create project" }));
    expect(screen.getByText("Project name is required.")).toBeInTheDocument();
    expect(screen.getByText("Select at least one valid target language.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("sends the end of the day a project is due", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderDialog({ values: { ...initialValues, name: "Launch" }, onSubmit });
    await user.click(await screen.findByRole("button", { name: "Due date" }));
    await user.type(await screen.findByRole("textbox", { name: "Due date" }), "2031-03-15{Enter}");
    expect(screen.getByRole("button", { name: /^Due date/ })).toHaveTextContent("Mar 15, 2031");
    await user.click(screen.getByRole("button", { name: "Create project" }));

    expect(onSubmit).toHaveBeenCalledOnce();
    const { dueAt } = onSubmit.mock.calls[0]![0] as ProjectFormValues;
    const day = new Date(dueAt!);
    expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2031, 2, 15]);
    expect([day.getHours(), day.getMinutes()]).toEqual([23, 59]);
  });

  it("warns about a due date in the past only when it was picked here", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const dueAt = "2020-03-15T12:00:00.000Z";
    renderDialog({ values: { ...initialValues, name: "Launch", dueAt }, onSubmit });
    const due = await screen.findByRole("button", { name: /^Due date/ });
    expect(screen.queryByText(/has already passed/)).not.toBeInTheDocument();

    await user.click(due);
    const field = await screen.findByRole("textbox", { name: "Due date" });
    await user.clear(field);
    await user.type(field, "2020-04-20{Enter}");
    expect(screen.getByText("The due date, Apr 20, 2020, has already passed.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Create project" }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});
