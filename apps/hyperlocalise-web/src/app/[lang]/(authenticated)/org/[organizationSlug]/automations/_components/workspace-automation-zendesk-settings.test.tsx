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
  zendeskConnectionFixture,
  zendeskHelpCenterFixture,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms.fixture";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { useZendeskDefaults } from "./use-zendesk-tool";
import { WorkspaceAutomationZendeskSettings } from "./workspace-automation-zendesk-settings";

const mocks = vi.hoisted(() => ({ helpCenter: vi.fn(), onForm: vi.fn() }));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "zendesk-connections": {
            ":connectionId": { "help-center": { $get: mocks.helpCenter } },
          },
        },
      },
    },
  },
}));

type Options = { connected?: boolean; sourceLocale?: string };

const CONNECTIONS = [zendeskConnectionFixture];

function Harness({ connected = true, sourceLocale = "en-US" }: Options) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    zendeskEnabled: true,
  }));
  const connections = connected ? CONNECTIONS : [];
  const onChange = (next: WorkspaceAutomationFormState) => {
    mocks.onForm(next);
    setForm(next);
  };
  useZendeskDefaults({
    form,
    connections,
    onChange,
  });
  return (
    <WorkspaceAutomationZendeskSettings
      organizationSlug="acme"
      form={form}
      errors={connected ? {} : { zendeskConnectionId: "Choose a connection." }}
      zendeskConnected={connected}
      connections={connections}
      projectSourceLocale={sourceLocale}
      projectTargetLocales={["fr-FR", "fr-CA", "ja-JP"]}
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

describe("WorkspaceAutomationZendeskSettings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.helpCenter.mockImplementation(async () =>
      Response.json({ zendeskHelpCenter: zendeskHelpCenterFixture }),
    );
  });

  it("picks the first connection and shows its sections and languages", async () => {
    renderSettings();
    expect(await screen.findByRole("button", { name: /^Sections:/ })).toHaveTextContent(
      "All sections",
    );
    expectForm({ zendeskConnectionId: zendeskConnectionFixture.id });
    expect(mocks.helpCenter).toHaveBeenCalledWith({
      param: { organizationSlug: "acme", connectionId: zendeskConnectionFixture.id },
    });
    expect(
      screen.getAllByRole("listitem").find((item) => item.textContent?.includes("fr")),
    ).toHaveTextContent("fr-FRfr");
    expect(screen.getAllByText(/skipped/)).not.toHaveLength(0);
  });

  it("saves what people choose", async () => {
    const user = renderSettings();
    await user.click(await screen.findByRole("button", { name: /^Sections:/ }));
    await user.click(await screen.findByRole("option", { name: /Refunds/ }));
    expectForm({ zendeskSectionIds: ["12"] });
    await user.click(screen.getByRole("option", { name: /Refunds/ }));
    expectForm({ zendeskSectionIds: [] });
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("checkbox", { name: /draft articles/i }));
    expectForm({ zendeskIncludeDrafts: true });
    await user.click(screen.getByRole("checkbox", { name: /Publish/ }));
    expectForm({ zendeskPublishTranslations: true });
    await user.click(
      screen.getByRole("checkbox", { name: "Replace translations that were changed in Zendesk" }),
    );
    expectForm({ zendeskOverwriteRemoteChanges: true });
    await user.click(screen.getByRole("combobox", { name: "Existing translations" }));
    await user.click(await screen.findByRole("option", { name: "Refresh imported languages" }));
    expectForm({ zendeskExistingTranslationPolicy: "refresh_imported" });
  });

  it("says when the help center lacks the project's source language", async () => {
    renderSettings({ sourceLocale: "de-DE" });
    expect(await screen.findByText(/source language/, { selector: "p" })).toBeInTheDocument();
  });

  it("shows an error when the help center does not load", async () => {
    mocks.helpCenter.mockImplementation(async () => Response.json({}, { status: 400 }));
    renderSettings();
    expect(await screen.findByText(/Couldn't load the Zendesk help center/)).toBeInTheDocument();
  });

  it("asks for a connection first", () => {
    renderSettings({ connected: false });
    expect(screen.getByText(/Connect Zendesk in Integrations first/)).toBeInTheDocument();
    expect(screen.getByText("Choose a connection.")).toBeInTheDocument();
    expect(mocks.helpCenter).not.toHaveBeenCalled();
  });
});
