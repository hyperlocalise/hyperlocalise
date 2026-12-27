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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { WorkspaceAutomationIterableSettings } from "./workspace-automation-iterable-settings";

const mocks = vi.hoisted(() => ({ load: vi.fn(), tokenLoading: false }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { marketing: { iterableLibrary: mocks.load } },
    loading: mocks.tokenLoading,
  }),
}));

const onChange = vi.fn();

function Harness({
  connected,
  form: initialForm,
}: {
  connected: boolean;
  form: Partial<WorkspaceAutomationFormState>;
}) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>({
    ...createDefaultWorkspaceAutomationFormState(),
    iterableEnabled: true,
    projectId: "project-1",
    ...initialForm,
  });
  return (
    <WorkspaceAutomationIterableSettings
      organizationSlug="acme"
      form={form}
      errors={{}}
      iterableConnected={connected}
      projectSourceLocale="en"
      projectTargetLocales={["fr-FR"]}
      onChange={(next) => {
        onChange(next);
        setForm(next);
      }}
    />
  );
}

function renderSettings({
  connected = true,
  form = {},
}: { connected?: boolean; form?: Partial<WorkspaceAutomationFormState> } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <IntlProvider locale="en">
      <QueryClientProvider client={queryClient}>
        <Harness connected={connected} form={form} />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("WorkspaceAutomationIterableSettings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tokenLoading = false;
    mocks.load.mockResolvedValue({
      templates: [
        { id: "a-1", name: "Welcome" },
        { id: "a-2", name: "Goodbye" },
      ],
      snippets: [{ id: "b-1", name: "Footer" }],
    });
  });

  it("lists the content and selects an item", async () => {
    renderSettings();
    const picker = await screen.findByRole("button", { name: /^Templates:/ });
    expect(mocks.load).toHaveBeenCalledWith(
      "acme",
      { projectId: "project-1" },
      { signal: expect.any(AbortSignal) },
    );
    expect(picker).toHaveTextContent("All templates");
    expect(screen.getByRole("button", { name: /^Snippets:/ })).toHaveTextContent("All Snippets");

    fireEvent.click(picker);
    fireEvent.click(await screen.findByRole("option", { name: "Goodbye" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ iterableTemplateIds: ["a-2"] }),
    );
    await waitFor(() => {
      expect(picker).toHaveTextContent("Goodbye");
    });

    // Picking it again clears it.
    fireEvent.click(screen.getByRole("option", { name: "Goodbye" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ iterableTemplateIds: [] }));
  });

  it("keeps selected items the list no longer has", async () => {
    renderSettings({ form: { iterableTemplateIds: ["a-1", "gone"], iterableSnippetIds: ["b-1"] } });
    expect(await screen.findByRole("button", { name: /^Templates:/ })).toHaveTextContent(
      "Welcome, gone",
    );
    expect(screen.getByRole("button", { name: /^Snippets:/ })).toHaveTextContent("Footer");
  });

  it("shows loading until the list arrives", () => {
    mocks.load.mockReturnValue(new Promise(() => {}));
    renderSettings();
    expect(screen.getAllByText("Loading…")).toHaveLength(2);
  });

  it("shows loading while the access token loads", () => {
    mocks.tokenLoading = true;
    renderSettings();
    expect(screen.getAllByText("Loading…")).toHaveLength(2);
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it("disables the pickers when there is nothing to choose", async () => {
    mocks.load.mockResolvedValue({ templates: [], snippets: [] });
    renderSettings();
    expect(await screen.findByRole("button", { name: /^Templates:/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Snippets:/ })).toBeDisabled();
  });

  it("says when the list cannot be loaded", async () => {
    mocks.load.mockRejectedValue(new Error("down"));
    renderSettings();
    expect(await screen.findAllByText("Couldn't load the Iterable library.")).toHaveLength(2);
  });

  it("does not load without a connection", () => {
    renderSettings({ connected: false });
    expect(screen.getByRole("button", { name: /^Templates:/ })).toBeDisabled();
    expect(mocks.load).not.toHaveBeenCalled();
  });
});
