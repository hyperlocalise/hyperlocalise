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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { WorkspaceCreateMemoryDialog } from "./workspace-create-memory-dialog";

const { createMock, listProjectsMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  listProjectsMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { memory: { create: createMock }, project: { list: listProjectsMock } },
    loading: false,
  }),
}));

function renderDialog() {
  const handlers = { onClose: vi.fn(), onCreated: vi.fn(), onImportFile: vi.fn() };
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <WorkspaceCreateMemoryDialog organizationSlug="acme" open {...handlers} />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return { ...handlers, user: userEvent.setup() };
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });

async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByRole("textbox", { name: /^Name/ }), " Onboarding emails ");
  await user.click(button(/^Source language:/));
  await user.click(await screen.findByRole("option", { name: /en-US$/ }));
  await user.click(button(/^Target languages:/));
  // The list stays open for more.
  await user.click(await screen.findByRole("option", { name: /fr-FR$/ }));
  await user.click(await screen.findByRole("option", { name: /de-DE$/ }));
  await user.keyboard("{Escape}");
}

describe("WorkspaceCreateMemoryDialog", () => {
  beforeEach(() => {
    createMock.mockReset().mockResolvedValue({ memory: { id: "memory-1" } });
    listProjectsMock.mockReset().mockResolvedValue({
      projects: [
        { id: "project-1", name: "Website" },
        { id: "project-2", name: "Help center" },
      ],
    });
  });

  it("creates the memory with its languages and projects in one request", async () => {
    const { onClose, onCreated, user } = renderDialog();
    await fillIn(user);
    expect(screen.getByText(/can't change once the TM has entries/)).toBeInTheDocument();
    await user.click(button(/^Use in projects:/));
    await user.click(await screen.findByRole("option", { name: /Help center/ }));
    await user.keyboard("{Escape}");
    expect(screen.getByText(/Projects use it as Reference, read-only/)).toBeInTheDocument();
    await user.click(button("Create translation memory"));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith("memory-1"));
    expect(onClose).toHaveBeenCalled();
    expect(createMock).toHaveBeenCalledExactlyOnceWith("acme", {
      name: "Onboarding emails",
      description: "",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
      projectIds: ["project-2"],
    });
  });

  it("asks for a name and both languages before it creates anything", async () => {
    const { user } = renderDialog();
    await screen.findByRole("dialog");
    await user.click(button("Create translation memory"));
    for (const error of [
      "Enter a name.",
      "Choose a source language.",
      "Choose at least one target language.",
    ]) {
      expect(screen.getByText(error)).toBeInTheDocument();
    }
    expect(createMock).not.toHaveBeenCalled();
  });

  it("keeps the form when creating fails", async () => {
    createMock.mockRejectedValue(new Error("offline"));
    const { onClose, user } = renderDialog();
    await fillIn(user);
    await user.click(button("Create translation memory"));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /^Name/ })).toHaveValue(" Onboarding emails ");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("doesn't offer the source locale as a target, and takes it out", async () => {
    const { user } = renderDialog();
    await fillIn(user);
    expect(button(/^Target languages:/)).toHaveAccessibleName(/French.*German/);
    await user.click(button(/^Source language:/));
    await user.click(await screen.findByRole("option", { name: /fr-FR$/ }));
    expect(button(/^Target languages:/)).toHaveAccessibleName("Target languages: German (Germany)");
    await user.click(button(/^Target languages:/));
    await screen.findByRole("option", { name: /de-DE$/ });
    expect(screen.queryByRole("option", { name: /fr-FR$/ })).not.toBeInTheDocument();
  });

  it("says that the projects didn't load, and tries again", async () => {
    listProjectsMock.mockRejectedValueOnce(new Error("offline"));
    const { user } = renderDialog();
    await user.click(await screen.findByRole("button", { name: /^Use in projects:/ }));
    await user.click(await screen.findByRole("option", { name: /Couldn't load projects/ }));
    expect(await screen.findByRole("option", { name: /Website/ })).toBeInTheDocument();
  });

  it("can switch to a file import", async () => {
    const { onImportFile, user } = renderDialog();
    await user.click(await screen.findByRole("button", { name: "Import from a file instead" }));
    expect(onImportFile).toHaveBeenCalledOnce();
  });
});
