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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  storyblokConnectionFixture,
  storyblokDiscoveryFixture,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms.fixture";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { useStoryblokDefaults } from "./use-storyblok-tool";
import { WorkspaceAutomationStoryblokSettings } from "./workspace-automation-storyblok-settings";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  discover: vi.fn(),
  onForm: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    cms: {
      discoverStoryblok: mocks.discover,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

type Options = {
  form?: Partial<WorkspaceAutomationFormState>;
  errors?: WorkspaceAutomationFieldErrors;
  connected?: boolean;
};

const CONNECTIONS = [storyblokConnectionFixture];

function Harness({ form: overrides, errors = {}, connected = true }: Options) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    storyblokEnabled: true,
    ...overrides,
  }));
  const connections = connected ? CONNECTIONS : [];
  const onChange = (next: WorkspaceAutomationFormState) => {
    mocks.onForm(next);
    setForm(next);
  };
  useStoryblokDefaults({
    form,
    storyblokConnected: connected,
    connections,
    onChange,
  });
  return (
    <WorkspaceAutomationStoryblokSettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      storyblokConnected={connected}
      connections={connections}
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

describe("WorkspaceAutomationStoryblokSettings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.loading = false;
    mocks.discover.mockResolvedValue({ storyblokDiscovery: storyblokDiscoveryFixture });
  });

  it("shows loading, not an empty space, while the session starts", async () => {
    mocks.session.loading = true;
    renderSettings();
    expect(await screen.findByText("Loading…")).toBeInTheDocument();
    expect(screen.getByText("Loading languages…")).toBeInTheDocument();
    expect(mocks.discover).not.toHaveBeenCalled();
  });

  it("picks the first connection and loads its space", async () => {
    renderSettings();
    expect(await screen.findByRole("button", { name: /^Folders:/ })).toHaveTextContent(
      "All folders",
    );
    expect(mocks.discover).toHaveBeenCalledWith(
      "acme",
      { connectionId: storyblokConnectionFixture.id, spaceId: "101" },
      { signal: expect.any(AbortSignal) },
    );
    expect(
      screen.getAllByRole("listitem").find((item) => item.textContent?.includes("fr")),
    ).toHaveTextContent("French");
    expect(screen.getByText(/No matching Storyblok language, skipped/)).toBeInTheDocument();
  });

  it("saves the folders and existing translation choice", async () => {
    const user = renderSettings();
    await user.click(await screen.findByRole("button", { name: /^Folders:/ }));
    await user.click(await screen.findByRole("option", { name: /News/ }));
    expectForm({ storyblokFolderSlugs: ["news"] });
    await user.click(screen.getByRole("option", { name: /News/ }));
    expectForm({ storyblokFolderSlugs: [] });
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("combobox", { name: "Existing translations" }));
    await user.click(await screen.findByRole("option", { name: "Refresh imported languages" }));
    expectForm({ storyblokExistingTranslationPolicy: "refresh_imported" });
  });

  it("says when the space has no folders or languages", async () => {
    mocks.discover.mockResolvedValue({
      storyblokDiscovery: {
        ...storyblokDiscoveryFixture,
        folders: [],
        space: { ...storyblokDiscoveryFixture.space!, languages: [] },
      },
    });
    renderSettings();
    expect(await screen.findByText(/This space has no folders/)).toBeInTheDocument();
    expect(screen.getByText(/This space has no translation languages/)).toBeInTheDocument();
  });

  it("shows an error when the space does not load", async () => {
    mocks.discover.mockRejectedValue(new Error("boom"));
    renderSettings();
    expect(await screen.findByText("Couldn't load the Storyblok space.")).toBeInTheDocument();
  });

  it("asks for a connection first, and shows field errors", () => {
    renderSettings({ connected: false, errors: { storyblokConnectionId: "Choose a connection." } });
    expect(screen.getByText(/Connect Storyblok in Integrations first/)).toBeInTheDocument();
    expect(screen.getByText("Choose a connection.")).toBeInTheDocument();
    expect(mocks.discover).not.toHaveBeenCalled();
  });
});
