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
  sanityDatasetsFixture,
  sanityDocumentTypesFixture,
  sanityLocalesFixture,
  sanityProjectsFixture,
  sanityTypeNamesFixture,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/cms.fixture";
import {
  createDefaultWorkspaceAutomationFormState,
  type WorkspaceAutomationFieldErrors,
  type WorkspaceAutomationFormState,
} from "@/lib/agents/workspace-automation-view-model";

import { useSanityDefaults } from "./use-sanity-tool";
import { WorkspaceAutomationSanitySettings } from "./workspace-automation-sanity-settings";

const mocks = vi.hoisted(() => ({
  session: { loading: false },
  projects: vi.fn(),
  datasets: vi.fn(),
  typeNames: vi.fn(),
  locales: vi.fn(),
  documentTypes: vi.fn(),
  onForm: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    cms: {
      listSanityProjects: mocks.projects,
      listSanityDatasets: mocks.datasets,
      listSanityTypeNames: mocks.typeNames,
      listSanityLocales: mocks.locales,
      listSanityDocumentTypes: mocks.documentTypes,
    },
  };
  return { useGoSvcClient: () => ({ client, loading: mocks.session.loading }) };
});

type Options = {
  form?: Partial<WorkspaceAutomationFormState>;
  errors?: WorkspaceAutomationFieldErrors;
  connected?: boolean;
};

const DATASET = { sanityProjectId: "abc123", sanityDataset: "production" };

function Harness({ form: overrides, errors = {}, connected = true }: Options) {
  const [form, setForm] = useState<WorkspaceAutomationFormState>(() => ({
    ...createDefaultWorkspaceAutomationFormState(),
    sanityEnabled: true,
    ...overrides,
  }));
  const onChange = (next: WorkspaceAutomationFormState) => {
    mocks.onForm(next);
    setForm(next);
  };
  useSanityDefaults({
    organizationSlug: "acme",
    form,
    sanityConnected: connected,
    projectSourceLocale: "en-US",
    onChange,
  });
  return (
    <WorkspaceAutomationSanitySettings
      organizationSlug="acme"
      form={form}
      errors={errors}
      sanityConnected={connected}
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

describe("WorkspaceAutomationSanitySettings", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.loading = false;
    mocks.projects.mockResolvedValue({ projects: sanityProjectsFixture });
    mocks.datasets.mockResolvedValue({ datasets: sanityDatasetsFixture });
    mocks.typeNames.mockResolvedValue({ typeNames: sanityTypeNamesFixture });
    mocks.locales.mockResolvedValue({
      locales: sanityLocalesFixture,
      languages: ["en", "fr"],
      source: "catalog",
    });
    mocks.documentTypes.mockResolvedValue({
      types: sanityDocumentTypesFixture,
      languages: ["en", "fr"],
      localeSource: "catalog",
    });
  });

  it("shows loading while the session starts", () => {
    mocks.session.loading = true;
    renderSettings({ form: DATASET });
    expect(screen.getByText("Loading projects…")).toBeInTheDocument();
    expect(screen.getByText("Loading datasets…")).toBeInTheDocument();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    expect(mocks.projects).not.toHaveBeenCalled();
    expect(mocks.typeNames).not.toHaveBeenCalled();
  });

  it("picks the first project, then a dataset", async () => {
    const user = renderSettings();
    await waitFor(() => expectForm({ sanityProjectId: "abc123", sanityDataset: "" }));
    expect(screen.getByText("Select a dataset first.")).toBeInTheDocument();
    await user.click(await screen.findByRole("combobox", { name: "Dataset" }));
    await user.click(await screen.findByRole("option", { name: "production" }));
    expect(mocks.datasets).toHaveBeenCalledWith("acme", "abc123", expect.anything());
    expectForm({ sanityDataset: "production" });
    await waitFor(() =>
      expect(mocks.documentTypes).toHaveBeenCalledWith(
        "acme",
        "abc123",
        "production",
        { typeNames: sanityTypeNamesFixture },
        expect.anything(),
      ),
    );
  });

  it("reads locales from the Studio's locale documents", async () => {
    renderSettings({ form: DATASET });
    expect(await screen.findByText("2 locales from locale")).toBeInTheDocument();
    expect(mocks.locales).toHaveBeenCalledWith(
      "acme",
      "abc123",
      "production",
      { localeType: "locale", tagField: "tag", titleField: "name" },
      expect.anything(),
    );
    expect(await screen.findByText(/From Locales collection \(2 locales\)\./)).toBeInTheDocument();
    expect(
      screen.getAllByRole("listitem").find((item) => item.textContent?.includes("ja")),
    ).toHaveTextContent("Unmapped, skipped");
  });

  it("selects document types and inspects them", async () => {
    const user = renderSettings({ form: DATASET });
    await user.click(await screen.findByRole("button", { name: /^Document types:/ }));
    await user.click(await screen.findByRole("option", { name: /Post/ }));
    await waitFor(() =>
      expect(mocks.documentTypes).toHaveBeenCalledWith(
        "acme",
        "abc123",
        "production",
        {
          typeNames: ["post"],
          sourceLocale: "en",
          localeType: "locale",
          tagField: "tag",
          titleField: "name",
        },
        expect.anything(),
      ),
    );
    await waitFor(() =>
      expectForm({
        sanityDocumentTypes: ["post"],
        sanityDocumentTypeModes: { post: "document" },
      }),
    );
  });

  it("skips inspection when the dataset has no types", async () => {
    mocks.typeNames.mockResolvedValue({ typeNames: [] });
    renderSettings({ form: DATASET });
    expect(await screen.findByText(/No translatable document types found/)).toBeInTheDocument();
    expect(mocks.documentTypes).not.toHaveBeenCalled();
  });

  it("shows an error when document types do not load", async () => {
    mocks.documentTypes.mockRejectedValue(new Error("boom"));
    renderSettings({ form: DATASET });
    expect(await screen.findByText("Couldn't load document types.")).toBeInTheDocument();
  });

  it("loads nothing without a connection, and shows field errors", () => {
    renderSettings({ connected: false, errors: { sanityProjectId: "Choose a project." } });
    expect(screen.getByText("Choose a project.")).toBeInTheDocument();
    expect(mocks.projects).not.toHaveBeenCalled();
  });
});
