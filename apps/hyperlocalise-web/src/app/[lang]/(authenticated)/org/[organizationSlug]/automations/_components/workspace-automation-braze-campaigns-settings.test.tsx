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

import { WorkspaceAutomationBrazeCampaignsSettings } from "./workspace-automation-braze-campaigns-settings";

const mocks = vi.hoisted(() => ({ load: vi.fn(), tokenLoading: false }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { marketing: { brazeCampaigns: mocks.load } },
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
    brazeCampaignsEnabled: true,
    projectId: "project-1",
    ...initialForm,
  });
  return (
    <WorkspaceAutomationBrazeCampaignsSettings
      organizationSlug="acme"
      form={form}
      errors={{}}
      brazeConnected={connected}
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

describe("WorkspaceAutomationBrazeCampaignsSettings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tokenLoading = false;
    mocks.load.mockResolvedValue({
      campaigns: [
        { id: "a-1", name: "Welcome" },
        { id: "a-2", name: "Goodbye" },
      ],
      canvases: [{ id: "b-1", name: "Footer" }],
    });
  });

  it("lists the content and selects an item", async () => {
    renderSettings();
    const picker = await screen.findByRole("button", { name: /^Campaigns:/ });
    expect(mocks.load).toHaveBeenCalledWith("acme", { signal: expect.any(AbortSignal) });
    expect(picker).toHaveTextContent("All draft campaigns");
    expect(screen.getByRole("button", { name: /^Canvases:/ })).toHaveTextContent(
      "All draft Canvases",
    );

    fireEvent.click(picker);
    fireEvent.click(await screen.findByRole("option", { name: "Goodbye" }));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ brazeCampaignIds: ["a-2"] }),
    );
    await waitFor(() => {
      expect(picker).toHaveTextContent("Goodbye");
    });

    // Picking it again clears it.
    fireEvent.click(screen.getByRole("option", { name: "Goodbye" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ brazeCampaignIds: [] }));
  });

  it("keeps selected items the list no longer has", async () => {
    renderSettings({ form: { brazeCampaignIds: ["a-1", "gone"], brazeCanvasIds: ["b-1"] } });
    expect(await screen.findByRole("button", { name: /^Campaigns:/ })).toHaveTextContent(
      "Welcome, gone",
    );
    expect(screen.getByRole("button", { name: /^Canvases:/ })).toHaveTextContent("Footer");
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
    mocks.load.mockResolvedValue({ campaigns: [], canvases: [] });
    renderSettings();
    expect(await screen.findByRole("button", { name: /^Campaigns:/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Canvases:/ })).toBeDisabled();
  });

  it("says when the list cannot be loaded", async () => {
    mocks.load.mockRejectedValue(new Error("down"));
    renderSettings();
    expect(await screen.findAllByText("Couldn't load Braze campaigns.")).toHaveLength(2);
  });

  it("does not load without a connection", () => {
    renderSettings({ connected: false });
    expect(screen.getByRole("button", { name: /^Campaigns:/ })).toBeDisabled();
    expect(mocks.load).not.toHaveBeenCalled();
  });
});
