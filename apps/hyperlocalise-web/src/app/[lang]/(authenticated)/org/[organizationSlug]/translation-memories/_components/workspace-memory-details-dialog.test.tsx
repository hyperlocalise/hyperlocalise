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

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { MemoryDetails } from "@/packages/memories/editing-memories/memory-details";

import { WorkspaceMemoryDetailsDialog } from "./workspace-memory-details-dialog";

const { updateMock } = vi.hoisted(() => ({ updateMock: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { memory: { update: updateMock } }, loading: false }),
}));

const LIST_KEY = ["translation-memories", "acme", "native", "all"];
const MEMORY_KEY = ["translation-memory", "acme", "memory-1"];

function renderDialog(overrides: Partial<MemoryDetails> = {}) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(LIST_KEY, {});
  queryClient.setQueryData(MEMORY_KEY, {});
  const memory: MemoryDetails = {
    id: "memory-1",
    name: "Product UI",
    description: "Web app",
    sourceLocales: ["en-US"],
    sourceLocale: null,
    targetLocales: [],
    ...overrides,
  };
  let refresh: (changes: Partial<MemoryDetails>) => void = () => undefined;
  function Page() {
    const [open, setOpen] = useState(true);
    const [refreshed, setRefreshed] = useState<Partial<MemoryDetails>>({});
    refresh = (changes) => act(() => setRefreshed(changes));
    return (
      <WorkspaceMemoryDetailsDialog
        organizationSlug="acme"
        memory={open ? { ...memory, ...refreshed } : null}
        onSaved={vi.fn()}
        onClose={() => setOpen(false)}
      />
    );
  }
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <Page />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return {
    queryClient,
    user: userEvent.setup(),
    refresh: (changes: Partial<MemoryDetails>) => refresh(changes),
  };
}

const field = (name: RegExp) => screen.findByRole("textbox", { name });
const save = () => screen.getByRole("button", { name: "Save changes" });

describe("WorkspaceMemoryDetailsDialog", () => {
  beforeEach(() => {
    updateMock.mockReset().mockResolvedValue({ memory: {} });
  });

  it("saves only what changed, then refreshes the library and the memory", async () => {
    const { queryClient, user } = renderDialog();
    const name = await field(/^Name/);
    await user.clear(name);
    await user.type(name, " Product UI strings ");
    await user.click(save());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(updateMock).toHaveBeenCalledWith("acme", "memory-1", { name: "Product UI strings" });
    expect(queryClient.getQueryState(LIST_KEY)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(MEMORY_KEY)?.isInvalidated).toBe(true);
  });

  it("leaves a name that someone else changed while the dialog was open", async () => {
    const { user, refresh } = renderDialog();
    refresh({ name: "Renamed by a colleague" });
    await user.type(await field(/^Description/), " and mobile app");
    await user.click(save());
    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("acme", "memory-1", {
        description: "Web app and mobile app",
      }),
    );
  });

  it("counts the description, refuses one that is too long, and refuses an empty name", async () => {
    const { user } = renderDialog();
    expect(screen.getByText("Description: 7 / 280")).toBeInTheDocument();
    const description = await field(/^Description/);
    await user.clear(description);
    await user.click(description);
    await user.paste("x".repeat(281));
    expect(screen.getByText("Description: 281 / 280")).toBeInTheDocument();
    await user.click(save());
    expect(screen.getByText("Use 280 characters or fewer.")).toBeInTheDocument();

    await user.clear(description);
    await user.clear(await field(/^Name/));
    await user.click(save());
    expect(screen.getByText("Enter a name.")).toBeInTheDocument();
    expect(updateMock).not.toHaveBeenCalled();
  });

  it("lets a memory with a long description from before the limit be renamed", async () => {
    const { user } = renderDialog({ description: "x".repeat(400) });
    await user.type(await field(/^Name/), " 2");
    await user.click(save());
    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("acme", "memory-1", { name: "Product UI 2" }),
    );
  });

  it("keeps the dialog and what was typed when saving fails", async () => {
    updateMock.mockRejectedValue(new Error("offline"));
    const { user } = renderDialog();
    await user.type(await field(/^Name/), " 2");
    await user.click(save());
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(await field(/^Name/)).toHaveValue("Product UI 2");
  });

  it("locks the source locale and explains why", async () => {
    renderDialog();
    const row = within(await screen.findByRole("group", { name: "Source language" }));
    expect(row.getByText("English (United States)")).toBeInTheDocument();
    expect(row.getByText(/can't change after entries are added/)).toBeInTheDocument();
    expect(row.queryByRole("button")).toBeNull();
  });

  it("lets the source locale change while there are no entries, and the targets at any time", async () => {
    const { user } = renderDialog({
      sourceLocales: [],
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    const source = await screen.findByRole("button", { name: /^Source language/ });
    expect(source).toHaveTextContent("English (United States)");
    await user.click(source);
    await user.click(await screen.findByRole("option", { name: /ja-JP$/ }));
    await user.click(screen.getByRole("button", { name: /^Target languages/ }));
    await user.click(await screen.findByRole("option", { name: /de-DE$/ }));
    await user.click(save());
    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith("acme", "memory-1", {
        sourceLocale: "ja-JP",
        targetLocales: ["fr-FR", "de-DE"],
      }),
    );
  });
});
