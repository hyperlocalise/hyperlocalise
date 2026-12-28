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

import { useState, type ComponentProps } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { WorkspaceDeleteMemoryDialog } from "./workspace-delete-memory-dialog";

const { deleteMock, listProjectsMock } = vi.hoisted(() => ({
  deleteMock: vi.fn(),
  listProjectsMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { memory: { delete: deleteMock, projects: { list: listProjectsMock } } },
    loading: false,
  }),
}));
vi.mock("@/components/app-shell/org-nav-link", () => ({
  OrgNavLink: (props: ComponentProps<"a">) => <a {...props}>{props.children}</a>,
}));

const project = (projectName: string) => ({ projectId: projectName, projectName });

function renderDialog() {
  const onDeleted = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Page() {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open again
        </button>
        <WorkspaceDeleteMemoryDialog
          organizationSlug="acme"
          memory={open ? { id: "memory-1", name: "Product UI", entryCount: 3480 } : null}
          onClose={() => setOpen(false)}
          onDeleted={onDeleted}
        />
      </>
    );
  }
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <Page />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { onDeleted, user: userEvent.setup() };
}

const nameField = () => screen.findByRole("textbox", { name: "Type Product UI to confirm" });
const confirmButton = () => screen.getByRole("button", { name: "Delete translation memory" });
const closed = () => waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

describe("WorkspaceDeleteMemoryDialog", () => {
  beforeEach(() => {
    deleteMock.mockReset().mockResolvedValue(undefined);
    listProjectsMock
      .mockReset()
      .mockResolvedValue({ projects: [project("Website"), project("Help Center")] });
  });

  it("shows what is lost, and deletes once the memory's name is typed", async () => {
    const { onDeleted, user } = renderDialog();
    expect(
      await screen.findByText("2 projects will stop getting matches from it"),
    ).toBeInTheDocument();
    expect(screen.getByText("Website")).toBeInTheDocument();
    expect(screen.getByText("Help Center")).toBeInTheDocument();
    expect(screen.getByText(/Its 3,480 entries are deleted too/)).toBeInTheDocument();

    await user.type(await nameField(), "product ui{Enter}");
    expect(confirmButton()).toBeDisabled();
    expect(deleteMock).not.toHaveBeenCalled();

    await user.clear(await nameField());
    await user.type(await nameField(), "Product UI");
    await user.click(confirmButton());
    await closed();
    expect(deleteMock).toHaveBeenCalledExactlyOnceWith("acme", "memory-1");
    expect(onDeleted).toHaveBeenCalledOnce();
  });

  it("does not delete before the affected projects are known", async () => {
    listProjectsMock.mockRejectedValueOnce(new Error("offline"));
    const { user } = renderDialog();
    await user.type(await nameField(), "Product UI");
    const retry = await screen.findByRole("button", { name: /try again|retry/i });
    expect(confirmButton()).toBeDisabled();
    await user.click(retry);
    await waitFor(() => expect(confirmButton()).toBeEnabled());
  });

  it("deletes nothing on Cancel or Export first, and forgets the typed name", async () => {
    const { user } = renderDialog();
    await user.type(await nameField(), "Product UI");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await closed();

    await user.click(screen.getByRole("button", { name: "Open again" }));
    expect(await nameField()).toHaveValue("");
    const exportFirst = screen.getByText("Export first");
    expect(exportFirst).toHaveAttribute(
      "href",
      "/org/acme/translation-memories/memory-1?open=export",
    );
    await user.click(exportFirst);
    await closed();
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it("stays open with the reason when the deletion fails, and can be tried again", async () => {
    deleteMock.mockRejectedValueOnce(new Error("offline"));
    const { onDeleted, user } = renderDialog();
    await user.type(await nameField(), "Product UI");
    await waitFor(() => expect(confirmButton()).toBeEnabled());
    await user.click(confirmButton());
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
    await user.click(confirmButton());
    await closed();
    expect(onDeleted).toHaveBeenCalledOnce();
  });
});
