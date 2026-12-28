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
  webflowConnectionFixture,
  webflowDiscoveryFixture,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms.fixture";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { useWebflowDefaults } from "./use-webflow-tool";
import { WorkspaceAutomationWebflowSettings } from "./workspace-automation-webflow-settings";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  discover: vi.fn(),
  onForm: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    cms: {
      discoverWebflow: mocks.discover,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

type Options = {
  form?: Partial<WorkspaceAutomationFormState>;
  errors?: WorkspaceAutomationFieldErrors;
  connected?: boolean;
};

const CONNECTIONS = [webflowConnectionFixture];

function Harness({ form: overrides, errors = {}, connected = true }: Options) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    webflowEnabled: true,
    ...overrides,
  }));
  const connections = connected ? CONNECTIONS : [];
  const onChange = (next: WorkspaceAutomationFormState) => {
    mocks.onForm(next);
    setForm(next);
  };
  useWebflowDefaults({
    organizationSlug: "acme",
    form,
    webflowConnected: connected,
    connections,
    onChange,
  });
  return (
    <WorkspaceAutomationWebflowSettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      webflowConnected={connected}
      connections={connections}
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

describe("WorkspaceAutomationWebflowSettings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.loading = false;
    mocks.discover.mockResolvedValue({ webflowDiscovery: webflowDiscoveryFixture });
  });

  it("shows loading, not an empty site, while the session starts", () => {
    mocks.session.loading = true;
    renderSettings({ form: { webflowConnectionId: webflowConnectionFixture.id } });
    expect(mocks.discover).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(screen.getByText("Loading site locales…")).toBeInTheDocument();
  });

  it("picks the first connection and all its collections", async () => {
    renderSettings();
    expect(await screen.findByRole("button", { name: /^Collections:/ })).toHaveTextContent(
      "Blog posts, Help articles",
    );
    expect(mocks.discover).toHaveBeenCalledWith(
      "acme",
      { connectionId: webflowConnectionFixture.id },
      { signal: expect.any(AbortSignal) },
    );
    expectForm({
      webflowConnectionId: webflowConnectionFixture.id,
      webflowSiteId: "site_acme",
      webflowCollectionIds: ["collection_blog", "collection_help"],
    });
  });

  it("ticks the collections of a site whose primary language is not the form's", async () => {
    renderSettings({ form: { webflowSourceLocale: "de" } });
    expect(await screen.findByRole("button", { name: /^Collections:/ })).toHaveTextContent(
      "Blog posts",
    );
    expectForm({
      webflowCollectionIds: ["collection_blog", "collection_help"],
      webflowSourceLocale: webflowDiscoveryFixture.locales!.primary.tag,
    });
  });

  it("maps project locales to the site's locales", async () => {
    renderSettings();
    await screen.findByRole("list", { name: "Translations" });
    expect(
      screen.getAllByRole("listitem").find((item) => item.textContent?.includes("fr")),
    ).toHaveTextContent("French");
    expect(
      screen.getAllByRole("listitem").find((item) => item.textContent?.includes("ja")),
    ).toHaveTextContent("skipped");
  });

  it("saves the collections and publishing choice", async () => {
    const user = renderSettings();
    await user.click(await screen.findByRole("button", { name: /^Collections:/ }));
    await user.click(await screen.findByRole("option", { name: /Help articles/ }));
    expectForm({ webflowCollectionIds: ["collection_blog"] });
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("checkbox", { name: "Publish pushed locales live" }));
    expectForm({ webflowPublishOnPush: true });
    await user.click(screen.getByRole("combobox", { name: "Existing translations" }));
    await user.click(await screen.findByRole("option", { name: "Overwrite all languages" }));
    expectForm({ webflowExistingTranslationPolicy: "overwrite_all" });
  });

  it("says when the site has no collections", async () => {
    mocks.discover.mockResolvedValue({
      webflowDiscovery: { ...webflowDiscoveryFixture, collections: [] },
    });
    renderSettings();
    expect(await screen.findByText("No CMS collections on this site.")).toBeInTheDocument();
  });

  it("shows an error when the site does not load", async () => {
    mocks.discover.mockRejectedValue(new Error("boom"));
    renderSettings();
    expect(await screen.findByText("Couldn't load Webflow collections.")).toBeInTheDocument();
    expect(screen.getByText("Couldn't load the site primary locale.")).toBeInTheDocument();
  });

  it("asks for a connection first, and shows field errors", () => {
    renderSettings({ connected: false, errors: { webflowConnectionId: "Choose a connection." } });
    expect(screen.getByText(/Connect Webflow in Integrations first/)).toBeInTheDocument();
    expect(screen.getByText("Choose a connection.")).toBeInTheDocument();
    expect(mocks.discover).not.toHaveBeenCalled();
  });
});
