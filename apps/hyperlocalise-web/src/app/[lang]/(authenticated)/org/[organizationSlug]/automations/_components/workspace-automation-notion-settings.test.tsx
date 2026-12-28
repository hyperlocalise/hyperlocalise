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
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import type { NotionSource } from "@/lib/agents/workspace-automation-types";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { WorkspaceAutomationNotionSettings } from "./workspace-automation-notion-settings";

const mocks = vi.hoisted(() => ({ listPages: vi.fn(), onForm: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { notion: { listPages: mocks.listPages } }, loading: false }),
}));

const help: NotionSource = { kind: "page", id: "help", title: "Help center" };

function Harness({ sources, connected }: { sources: NotionSource[]; connected: boolean }) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    notionEnabled: true,
    notionSources: sources,
  }));
  return (
    <WorkspaceAutomationNotionSettings
      organizationSlug="acme"
      form={form}
      errors={{}}
      notionConnected={connected}
      onChange={(next) => {
        mocks.onForm(next);
        setForm(next);
      }}
    />
  );
}

function renderSettings(sources: NotionSource[] = [], connected = true) {
  render(
    <IntlProvider locale="en" onError={() => {}}>
      <QueryClientProvider client={new QueryClient()}>
        <Harness sources={sources} connected={connected} />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

const savedSources = () => mocks.onForm.mock.lastCall?.[0].notionSources;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listPages.mockImplementation(async (_slug: string, { kind }: { kind: string }) => ({
    pages:
      kind === "database"
        ? [{ id: "shop", title: "Products" }]
        : [help, { id: "blank", title: "" }].map(({ id, title }) => ({ id, title })),
    nextCursor: null,
  }));
});

it("keeps chosen pages while databases are chosen, and saves both together", async () => {
  const user = userEvent.setup();
  renderSettings([help]);
  await user.click(screen.getByRole("button", { name: "Choose pages or databases" }));
  expect(await screen.findByRole("checkbox", { name: "Help center" })).toBeChecked();
  await user.click(screen.getByRole("checkbox", { name: "Untitled" }));
  await user.click(screen.getByRole("radio", { name: "Databases" }));
  await user.click(await screen.findByRole("checkbox", { name: "Products" }));
  expect(mocks.onForm).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Save selection" }));
  expect(savedSources()).toEqual([
    help,
    { kind: "page", id: "blank", title: "" },
    { kind: "database", id: "shop", title: "Products" },
  ]);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("takes a page off the list", async () => {
  renderSettings([help]);
  await userEvent.click(screen.getByRole("button", { name: "Remove Help center" }));
  expect(savedSources()).toEqual([]);
  expect(screen.getByText("Nothing chosen yet.")).toBeInTheDocument();
});

it("can't choose before Notion is connected", () => {
  renderSettings([], false);
  expect(screen.getByRole("button", { name: "Choose pages or databases" })).toBeDisabled();
});
