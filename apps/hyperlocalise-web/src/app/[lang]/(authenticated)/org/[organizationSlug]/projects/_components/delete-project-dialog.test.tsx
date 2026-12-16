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

// @vitest-environment happy-dom

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { DeleteProjectDialog, projectDeleteConfirmationMatches } from "./delete-project-dialog";
import type { ProjectListRow } from "./project-list";

afterEach(() => {
  cleanup();
});

const project = { id: "project_1", name: "Marketing Site" } as ProjectListRow;

function renderDialog(onDelete = vi.fn()) {
  render(
    <IntlProvider locale="en" messages={{}}>
      <DeleteProjectDialog
        project={project}
        isDeleting={false}
        onOpenChange={() => {}}
        onDelete={onDelete}
      />
    </IntlProvider>,
  );
  return onDelete;
}

describe("projectDeleteConfirmationMatches", () => {
  it("matches the exact name and ignores surrounding whitespace", () => {
    expect(projectDeleteConfirmationMatches("  Marketing Site ", "Marketing Site")).toBe(true);
    expect(projectDeleteConfirmationMatches("marketing site", "Marketing Site")).toBe(false);
    expect(projectDeleteConfirmationMatches("   ", "")).toBe(false);
  });
});

describe("DeleteProjectDialog", () => {
  it("keeps Delete disabled until the project name is typed exactly", async () => {
    const user = userEvent.setup();
    const onDelete = renderDialog();

    const deleteButton = await screen.findByRole("button", { name: "Delete" });
    expect(deleteButton).toBeDisabled();

    const input = screen.getByRole("textbox", { name: "Project name" });
    await user.type(input, "Marketing");
    expect(deleteButton).toBeDisabled();

    await user.type(input, " Site");
    expect(deleteButton).toBeEnabled();

    await user.click(deleteButton);
    expect(onDelete).toHaveBeenCalledWith({
      projectId: "project_1",
      confirmName: "Marketing Site",
    });
  });

  it("keeps one dialog element while it closes, and forgets the typed name", async () => {
    const user = userEvent.setup();
    function Page() {
      const [chosen, setChosen] = useState<ProjectListRow | null>(null);
      return (
        <IntlProvider locale="en" messages={{}}>
          <button type="button" onClick={() => setChosen(project)}>
            Choose project
          </button>
          <DeleteProjectDialog
            project={chosen}
            isDeleting={false}
            onOpenChange={(open) => {
              if (!open) setChosen(null);
            }}
            onDelete={vi.fn()}
          />
        </IntlProvider>
      );
    }
    render(<Page />);

    await user.click(screen.getByRole("button", { name: "Choose project" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.type(screen.getByRole("textbox", { name: "Project name" }), project.name);

    // Replacing the element during its exit animation leaves an invisible overlay on the page.
    const added: Node[] = [];
    const observer = new MutationObserver((records) => {
      added.push(...records.flatMap((record) => [...record.addedNodes]));
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(dialog.isConnected).toBe(false));
    observer.disconnect();
    const replacements = added.filter(
      (node) =>
        node instanceof HTMLElement &&
        (node.matches('[role="alertdialog"]') || node.querySelector('[role="alertdialog"]')),
    );
    expect(replacements).toEqual([]);
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Choose project" }));
    expect(await screen.findByRole("textbox", { name: "Project name" })).toHaveValue("");
  });
});
