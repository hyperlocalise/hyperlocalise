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

import type { ProjectTemplateRecord } from "@/lib/go-svc/go-svc-client.types";

import { ProjectDialog } from "./project-dialog";
import { createEmptyProjectForm } from "./project-form";

afterEach(cleanup);

const initialValues = createEmptyProjectForm();

function renderDialog({
  isSaving = false,
  templates = [],
}: { isSaving?: boolean; templates?: ProjectTemplateRecord[] } = {}) {
  const onOpenChange = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}}>
      <ProjectDialog
        open
        title="Create project"
        description="Add a project"
        mode="create"
        initialValues={initialValues}
        templates={templates}
        isSaving={isSaving}
        onOpenChange={onOpenChange}
        onSubmit={vi.fn()}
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
    await user.click(await screen.findByRole("button", { name: "German (Germany) (de-DE)" }));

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
        } as ProjectTemplateRecord,
      ],
    });
    const picker = await screen.findByRole("combobox", { name: "Start from" });
    expect(picker).toHaveTextContent("Blank project");

    await user.click(picker);
    await user.click(await screen.findByRole("option", { name: "App UI strings" }));

    await waitFor(() => expect(picker).toHaveTextContent("App UI strings"));
  });
});
