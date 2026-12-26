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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import {
  intercomCollectionSummariesFixture,
  intercomHelpCenterSummariesFixture,
} from "./intercom-api.fixture";
import { useIntercomDefaults } from "./use-intercom-tool";
import { WorkspaceAutomationIntercomSettings } from "./workspace-automation-intercom-settings";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  helpCenters: vi.fn(),
  collections: vi.fn(),
  onForm: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    cms: {
      listIntercomHelpCenters: mocks.helpCenters,
      listIntercomCollections: mocks.collections,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

type Options = {
  form?: Partial<WorkspaceAutomationFormState>;
  errors?: WorkspaceAutomationFieldErrors;
  connected?: boolean;
};

function Harness({ form: overrides, errors = {}, connected = true }: Options) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    intercomEnabled: true,
    ...overrides,
  }));
  const onChange = (next: WorkspaceAutomationFormState) => {
    mocks.onForm(next);
    setForm(next);
  };
  useIntercomDefaults({
    organizationSlug: "acme",
    form,
    intercomConnected: connected,
    onChange,
  });
  return (
    <WorkspaceAutomationIntercomSettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      intercomConnected={connected}
      projectSourceLocale="en-US"
      projectTargetLocales={["fr-FR", "ja-JP"]}
      onChange={onChange}
    />
  );
}

function renderSettings(options: Options = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <Harness {...options} />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

function expectForm(fields: Partial<WorkspaceAutomationFormState>) {
  expect(mocks.onForm).toHaveBeenLastCalledWith(expect.objectContaining(fields));
}

describe("WorkspaceAutomationIntercomSettings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.loading = false;
    mocks.helpCenters.mockResolvedValue({
      restEndpoint: "eu",
      helpCenters: intercomHelpCenterSummariesFixture,
    });
    mocks.collections.mockResolvedValue({ collections: intercomCollectionSummariesFixture });
  });

  it("shows loading while the session starts", () => {
    mocks.session.loading = true;
    renderSettings({ form: { intercomHelpCenterId: "123" } });
    expect(screen.getByText("Loading help centers…")).toBeInTheDocument();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(mocks.helpCenters).not.toHaveBeenCalled();
    expect(mocks.collections).not.toHaveBeenCalled();
  });

  it("picks the first Help Center and the account's region", async () => {
    renderSettings();
    expect(await screen.findByText("Connected region: Europe")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Help Center" })).toHaveTextContent(
      "Customer Support",
    );
    await waitFor(() =>
      expect(mocks.collections).toHaveBeenCalledWith("acme", "123", {
        signal: expect.any(AbortSignal),
      }),
    );
    expectForm({
      intercomRestEndpoint: "eu",
      intercomHelpCenterId: "123",
      intercomHelpCenterLocales: ["en", "de", "fr"],
    });
    expect(
      screen.getAllByRole("listitem").find((item) => item.textContent?.includes("ja")),
    ).toHaveTextContent("Unmapped, skipped");
  });

  it("switches Help Center", async () => {
    const user = renderSettings({ form: { intercomHelpCenterId: "123" } });
    await user.click(await screen.findByRole("combobox", { name: "Help Center" }));
    await user.click(await screen.findByRole("option", { name: "Developer Docs" }));
    expectForm({ intercomHelpCenterId: "456", intercomHelpCenterLocales: ["en", "ja"] });
    await waitFor(() =>
      expect(mocks.collections).toHaveBeenLastCalledWith("acme", "456", expect.anything()),
    );
  });

  it("selects collections", async () => {
    const user = renderSettings();
    await user.click(await screen.findByRole("button", { name: /All collections|Collections/ }));
    await user.click(await screen.findByRole("option", { name: "Billing" }));
    expectForm({ intercomCollectionIds: ["52"] });
  });

  it("leaves the Help Center empty when the workspace has none", async () => {
    mocks.helpCenters.mockResolvedValue({ restEndpoint: "us", helpCenters: [] });
    renderSettings();
    expect(await screen.findByRole("combobox", { name: "Help Center" })).toBeDisabled();
    expect(screen.getByText("Select a help center first.")).toBeInTheDocument();
    expect(mocks.collections).not.toHaveBeenCalled();
  });

  it("shows an error when Help Centers or collections do not load", async () => {
    mocks.helpCenters.mockRejectedValue(new Error("boom"));
    mocks.collections.mockRejectedValue(new Error("boom"));
    renderSettings({ form: { intercomHelpCenterId: "123" } });
    expect(await screen.findByText("Couldn't load Intercom help centers.")).toBeInTheDocument();
    expect(await screen.findByText("Couldn't load Intercom collections.")).toBeInTheDocument();
  });

  it("loads nothing without a connection, and shows field errors", () => {
    renderSettings({ connected: false, errors: { intercomHelpCenterId: "Choose one." } });
    expect(screen.getByText("Choose one.")).toBeInTheDocument();
    expect(mocks.helpCenters).not.toHaveBeenCalled();
  });
});
