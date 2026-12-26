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
import { TestAppI18nProvider } from "@canva/app-i18n-kit";
import { TestAppUiProvider } from "@canva/app-ui-kit";
import { getDesignToken } from "@canva/design";
import {
  cleanup,
  fireEvent,
  render,
  type RenderResult,
  waitFor,
  within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { App } from "./app";
import * as designContent from "./design-content";
import { FEATURE_FLAGS } from "./features";
import { loadSettings } from "./settings";
import type {
  AppSettings,
  ApplyResult,
  CanvaLocaleStatus,
  CanvaPullPage,
  CanvaSession,
} from "./types";

function renderInTestProvider(node: ReactNode) {
  return render(
    <TestAppI18nProvider>
      <TestAppUiProvider>{node}</TestAppUiProvider>
    </TestAppI18nProvider>,
  );
}

/** Checks what a dropdown shows. Its accessible name is its label, not the selection. */
function expectDropdownShows(result: RenderResult, label: string, text: string) {
  expect(within(result.getByRole("combobox", { name: label })).getByText(text)).toBeTruthy();
}

function emptySettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    organizationSlug: "",
    organizationName: "",
    projectId: "",
    projectName: "",
    sourceLocale: "",
    targetLocales: "",
    preserveFormatting: true,
    selectedPageIndices: [],
    selectedLocale: "",
    designId: "",
    appliedLocaleByPage: {},
    lastJobId: "",
    ...overrides,
  };
}

function connectedSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return emptySettings({
    organizationSlug: "acme",
    organizationName: "Acme",
    projectId: "project_1",
    projectName: "Marketing",
    sourceLocale: "en-US",
    targetLocales: "fr-FR",
    selectedPageIndices: [0],
    selectedLocale: "fr-FR",
    ...overrides,
  });
}

function session(overrides: Partial<CanvaSession> = {}): CanvaSession {
  return {
    organization: { id: "org_1", name: "Acme", slug: "acme" },
    project: {
      id: "project_1",
      name: "Marketing",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    },
    projects: [
      {
        id: "project_1",
        name: "Marketing",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
      {
        id: "project_2",
        name: "Onboarding",
        sourceLocale: "en-US",
        targetLocales: ["de-DE"],
      },
    ],
    connection: {
      id: "conn_1",
      displayName: "Canva",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    },
    ...overrides,
  };
}

function readySourceStatus(): CanvaLocaleStatus {
  return {
    locale: "en-US",
    isSource: true,
    status: "succeeded",
    translated: 1,
    total: 1,
    translatedWords: 1,
    wordCount: 1,
    percent: 100,
    approved: 1,
    approvedPercent: 100,
    canAdd: true,
    pages: [
      {
        pageIndex: 0,
        sourcePath: "canva/designs/mic/page-1.json",
        jobId: null,
        status: "succeeded",
        translated: 1,
        total: 1,
        translatedWords: 1,
        wordCount: 1,
        approved: 1,
        needsReupload: false,
      },
    ],
  };
}

function readyFrenchStatus(): CanvaLocaleStatus {
  return {
    locale: "fr-FR",
    status: "succeeded",
    translated: 1,
    total: 1,
    translatedWords: 1,
    wordCount: 1,
    percent: 100,
    approved: 1,
    approvedPercent: 100,
    canAdd: true,
    pages: [
      {
        pageIndex: 0,
        sourcePath: "canva/designs/mic/page-1.json",
        jobId: "job_1",
        status: "succeeded",
        translated: 1,
        total: 1,
        translatedWords: 1,
        wordCount: 1,
        approved: 1,
        needsReupload: false,
      },
    ],
  };
}

function pullPage(overrides: Partial<CanvaPullPage> = {}): CanvaPullPage {
  return {
    pageIndex: 0,
    needsReupload: false,
    entries: [
      {
        key: "canva.t.hello",
        source: "Hello",
        target: "Bonjour",
        knownTexts: ["Hello", "Bonjour"],
      },
    ],
    ...overrides,
  };
}

function applied(overrides: Partial<ApplyResult> = {}): ApplyResult {
  return {
    replaced: 1,
    alreadyApplied: 0,
    skipped: 0,
    untranslated: 0,
    resetToSource: 0,
    pagesNeedingUpload: [],
    appliedPageIndices: [0],
    ...overrides,
  };
}

vi.mock("@canva/platform", () => ({
  notification: {
    addToast: vi.fn(async () => ({ status: "completed" })),
  },
  requestOpenExternalUrl: vi.fn(),
}));

vi.mock("@canva/design", () => ({
  getDesignToken: vi.fn(),
  getDesignMetadata: vi.fn(async () => ({ title: "Marketing flyer" })),
}));

vi.mock("./design-content", () => ({
  listDesignPages: vi.fn(),
  extractDesignContent: vi.fn(),
  applyTranslationsToDesign: vi.fn(),
}));

vi.mock("./settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./settings")>();
  return {
    ...actual,
    loadSettings: vi.fn(() => actual.loadSettings()),
  };
});

vi.mock("./hyperlocalise-client", () => ({
  fetchCanvaSession: vi.fn(),
  bindCanvaProject: vi.fn(),
  collectCanvaDesign: vi.fn(),
  collectAndGenerateCanvaLocaleJobs: vi.fn(),
  generateCanvaLocaleJob: vi.fn(),
  waitForCanvaJobs: vi.fn(),
  getCanvaJob: vi.fn(),
  fetchCanvaLocaleStatuses: vi.fn(async () => ({ locales: [], pages: [] })),
  pullCanvaLocalePages: vi.fn(),
  getHyperlocaliseAccessToken: vi.fn(async () => "hl_test_access"),
  requestHyperlocaliseAuthorization: vi.fn(),
  deauthorizeHyperlocalise: vi.fn(),
  buildCanvaProjectUrl: vi.fn((input: { organizationSlug: string; projectId: string }) =>
    input.organizationSlug && input.projectId
      ? `https://app.example.test/org/${input.organizationSlug}/projects/${input.projectId}`
      : null,
  ),
  openExternalUrl: vi.fn(),
  CANVA_JOB_POLL_INTERVAL_MS: 1_500,
  HyperlocaliseClientError: class HyperlocaliseClientError extends Error {},
}));

describe("Hyperlocalise Canva app", () => {
  beforeEach(async () => {
    const { getHyperlocaliseAccessToken } = await import("./hyperlocalise-client");
    vi.mocked(getHyperlocaliseAccessToken).mockResolvedValue("hl_test_access");
    vi.mocked(designContent.listDesignPages).mockResolvedValue([
      { index: 0, label: "Page 1", locked: false, editable: true },
      { index: 1, label: "Page 2", locked: false, editable: true },
    ]);
    vi.mocked(getDesignToken).mockResolvedValue({ token: "design-token" });
    vi.mocked(loadSettings).mockReturnValue(emptySettings());
    FEATURE_FLAGS.aiTranslation = false;
  });

  afterEach(() => {
    cleanup();
  });

  it("renders the disconnected connect flow", async () => {
    const { getHyperlocaliseAccessToken } = await import("./hyperlocalise-client");
    vi.mocked(getHyperlocaliseAccessToken).mockResolvedValue(null);

    const result = renderInTestProvider(<App />);

    expect(
      result.getByText("Connect your Hyperlocalise account to translate your Canva designs."),
    ).toBeTruthy();
    expect(result.getByRole("button", { name: "Connect Hyperlocalise" })).toBeTruthy();
    expect(result.queryByText("Use a connection token")).toBeNull();
    expect(result.queryByText("Connection token")).toBeNull();
    expect(result.queryByRole("button", { name: "Upload" })).toBeNull();
  });

  it("shows language, pages, and upload after a project is bound", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [
        {
          locale: "fr-FR",
          status: "idle",
          translated: 0,
          total: 0,
          translatedWords: 0,
          wordCount: 0,
          percent: 0,
          approved: 0,
          approvedPercent: 0,
          canAdd: false,
          pages: [],
        },
      ],
      pages: [],
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Upload" })).toBeTruthy();
      expect(result.getByText("Pages")).toBeTruthy();
    });

    expect(result.getByText("Language")).toBeTruthy();
    expect(result.getByText("Original language: English (en-US)")).toBeTruthy();
    expect(result.getByText("Project: Marketing")).toBeTruthy();
    expect(result.getByText("Change")).toBeTruthy();
    expect(result.getByText("Switch Account")).toBeTruthy();
    expect(result.queryByText("Project", { exact: true })).toBeNull();
    expect(result.getByRole("button", { name: "Apply" })).toBeTruthy();
    expect(result.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
    // AI translation is hidden for now.
    expect(result.queryByRole("button", { name: "Translate" })).toBeNull();
    expect(result.getByRole("button", { name: "Reload languages" })).toBeTruthy();
    expect(result.getByRole("button", { name: "Reload pages" })).toBeTruthy();
    expectDropdownShows(result, "Pages", "Page 1");
    expect(result.getByText("Select all")).toBeTruthy();
    expect(result.getByText("Clear all")).toBeTruthy();
  });

  it("shows a multi-page selection in the page dropdown", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings({ selectedPageIndices: [0, 1] }));
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expectDropdownShows(result, "Pages", "Page 1, Page 2");
    });
  });

  it("selects and clears all pages from the page picker", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings({ selectedPageIndices: [0] }));
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expectDropdownShows(result, "Pages", "Page 1");
      expect(result.getByText("Select all")).toBeTruthy();
      expect(result.getByText("Clear all")).toBeTruthy();
    });
    fireEvent.click(result.getByText("Select all"));

    await waitFor(() => {
      expectDropdownShows(result, "Pages", "Page 1, Page 2");
    });
    fireEvent.click(result.getByText("Clear all"));

    await waitFor(() => {
      expectDropdownShows(result, "Pages", "Select pages");
    });
  });

  it("opens the project screen from Change", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByText("Change")).toBeTruthy();
    });
    fireEvent.click(result.getByText("Change"));

    expect(result.getByText("Project", { exact: true })).toBeTruthy();
    expect(result.getByText("Switch Account")).toBeTruthy();
    expect(result.queryByRole("button", { name: "Upload" })).toBeNull();
    expect(result.queryByRole("button", { name: "Translate" })).toBeNull();
  });

  it("opens the project in Hyperlocalise from Edit project", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession, fetchCanvaLocaleStatuses, openExternalUrl } =
      await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByText("Edit project")).toBeTruthy();
    });
    fireEvent.click(result.getByText("Edit project"));

    expect(openExternalUrl).toHaveBeenCalledWith(
      "https://app.example.test/org/acme/projects/project_1",
    );
  });

  it("uploads selected pages after preview confirm", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings({ selectedLocale: "" }));
    const {
      fetchCanvaSession,
      fetchCanvaLocaleStatuses,
      collectCanvaDesign,
      pullCanvaLocalePages,
    } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });
    vi.mocked(pullCanvaLocalePages).mockResolvedValue({
      locale: "en-US",
      projectId: "project_1",
      pages: [],
    });
    vi.mocked(designContent.extractDesignContent).mockResolvedValue({
      segments: [{ pageIndex: 0, text: "Hello" }],
      pageIndices: [0],
    });
    vi.mocked(collectCanvaDesign).mockResolvedValue({
      designSlug: "marketing-flyer",
      projectId: "project_1",
      pages: [
        {
          pageIndex: 0,
          sourcePath: "canva/designs/marketing-flyer/page-1.json",
          sourceFileId: "file_1",
          segmentCount: 1,
          wordCount: 1,
        },
      ],
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Upload" })).toBeTruthy();
    });
    fireEvent.click(result.getByRole("button", { name: "Upload" }));

    await waitFor(() => {
      expect(designContent.extractDesignContent).toHaveBeenCalledWith([0], []);
      expect(result.getByText("Upload to Hyperlocalise")).toBeTruthy();
      expect(result.getByText("1 page · 1 text to Marketing.")).toBeTruthy();
      expect(collectCanvaDesign).not.toHaveBeenCalled();
    });
    fireEvent.click(result.getByRole("button", { name: "Upload pages" }));

    await waitFor(() => {
      expect(collectCanvaDesign).toHaveBeenCalled();
      expect(result.getByText("Uploaded 1 page file.")).toBeTruthy();
    });
  });

  it("enables Apply for source locale when selected pages are collected", async () => {
    vi.mocked(loadSettings).mockReturnValue(
      connectedSettings({ selectedLocale: "en-US", selectedPageIndices: [0] }),
    );
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [
        {
          locale: "en-US",
          isSource: true,
          status: "succeeded",
          translated: 1,
          total: 1,
          translatedWords: 1,
          wordCount: 1,
          percent: 100,
          approved: 1,
          approvedPercent: 100,
          canAdd: true,
          pages: [
            {
              pageIndex: 0,
              sourcePath: "canva/designs/mic/page-1.json",
              jobId: null,
              status: "succeeded",
              translated: 1,
              total: 1,
              translatedWords: 1,
              wordCount: 1,
              approved: 1,
              needsReupload: false,
            },
          ],
        },
      ],
      pages: [],
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled")).not.toBe(
        "true",
      );
    });
  });

  it("enables Apply for a ready page when locale canAdd is false", async () => {
    vi.mocked(designContent.listDesignPages).mockResolvedValue([
      { index: 0, label: "Page 1", locked: false, editable: true },
      { index: 1, label: "Page 2", locked: false, editable: true },
      { index: 2, label: "Page 3", locked: false, editable: true },
    ]);
    vi.mocked(loadSettings).mockReturnValue(
      connectedSettings({ selectedPageIndices: [2], selectedLocale: "fr-FR" }),
    );
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [
        {
          ...readyFrenchStatus(),
          canAdd: false,
          pages: [
            {
              pageIndex: 0,
              sourcePath: "canva/designs/mic/page-1.json",
              jobId: null,
              status: "idle",
              translated: 0,
              total: 1,
              translatedWords: 0,
              wordCount: 1,
              approved: 0,
              needsReupload: false,
            },
            {
              pageIndex: 2,
              sourcePath: "canva/designs/mic/page-3.json",
              jobId: "job_3",
              status: "waiting_for_review",
              translated: 3,
              total: 3,
              translatedWords: 3,
              wordCount: 3,
              approved: 3,
              needsReupload: false,
            },
          ],
        },
      ],
      pages: [],
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled")).not.toBe(
        "true",
      );
    });
  });

  it("applies existing translations to selected pages", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession, fetchCanvaLocaleStatuses, pullCanvaLocalePages } =
      await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readyFrenchStatus()],
      pages: [],
    });
    vi.mocked(pullCanvaLocalePages).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      pages: [pullPage(), pullPage({ pageIndex: 1 })],
    });
    vi.mocked(designContent.applyTranslationsToDesign).mockResolvedValue(applied());

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled")).not.toBe(
        "true",
      );
    });
    fireEvent.click(result.getByRole("button", { name: "Apply" }));

    await waitFor(() => {
      expect(designContent.applyTranslationsToDesign).toHaveBeenCalledWith([pullPage()]);
      expect(result.getByText("Applied French (fr-FR) to 1 page.")).toBeTruthy();
    });
  });

  it("disables Apply and hints when selected pages need a re-upload", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings({ selectedPageIndices: [1, 2] }));
    vi.mocked(designContent.listDesignPages).mockResolvedValue([
      { index: 0, label: "Page 1", locked: false, editable: true },
      { index: 1, label: "Page 2", locked: false, editable: true },
      { index: 2, label: "Page 3", locked: false, editable: true },
    ]);
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [
        {
          ...readyFrenchStatus(),
          pages: [
            {
              pageIndex: 1,
              sourcePath: "canva/designs/mic/page-2.json",
              jobId: "job_2",
              status: "idle",
              translated: 0,
              total: 1,
              translatedWords: 0,
              wordCount: 1,
              approved: 0,
              needsReupload: true,
            },
            {
              pageIndex: 2,
              sourcePath: "canva/designs/mic/page-3.json",
              jobId: "job_3",
              status: "idle",
              translated: 0,
              total: 1,
              translatedWords: 0,
              wordCount: 1,
              approved: 0,
              needsReupload: true,
            },
          ],
        },
      ],
      pages: [],
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(
        result.getAllByText("Upload Page 2, Page 3 again to use Apply.").length,
      ).toBeGreaterThan(0);
      expect(result.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled")).toBe(
        "true",
      );
    });
  });

  it("disables Upload when the design is not on the source locale", async () => {
    vi.mocked(loadSettings).mockReturnValue(
      connectedSettings({ appliedLocaleByPage: { "0": "fr-FR" } }),
    );
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readySourceStatus(), readyFrenchStatus()],
      pages: [],
      designId: "design_1",
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Upload" }).getAttribute("aria-disabled")).toBe(
        "true",
      );
    });
    fireEvent.mouseEnter(result.getByRole("button", { name: "Upload" }));
    await waitFor(() => {
      expect(
        result.getByText("Apply English (en-US) to the design before uploading."),
      ).toBeTruthy();
    });
  });

  it("keeps Upload enabled for a selected page that still has source text", async () => {
    vi.mocked(loadSettings).mockReturnValue(
      connectedSettings({
        selectedPageIndices: [1],
        appliedLocaleByPage: { "0": "fr-FR" },
      }),
    );
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readySourceStatus(), readyFrenchStatus()],
      pages: [],
      designId: "design_1",
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Upload" }).getAttribute("aria-disabled")).not.toBe(
        "true",
      );
    });
  });

  it("clears applied locales when the design id changes", async () => {
    vi.mocked(loadSettings).mockReturnValue(
      connectedSettings({
        designId: "design_a",
        appliedLocaleByPage: { "0": "fr-FR" },
      }),
    );
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readySourceStatus(), readyFrenchStatus()],
      pages: [],
      designId: "design_b",
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Upload" }).getAttribute("aria-disabled")).not.toBe(
        "true",
      );
    });
  });

  it("does not stamp applied locales for pages that needed a re-upload", async () => {
    vi.mocked(loadSettings).mockReturnValue(
      connectedSettings({ designId: "design_1", appliedLocaleByPage: {} }),
    );
    const { fetchCanvaSession, fetchCanvaLocaleStatuses, pullCanvaLocalePages } =
      await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readyFrenchStatus()],
      pages: [],
      designId: "design_1",
    });
    vi.mocked(pullCanvaLocalePages).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      pages: [pullPage()],
    });
    vi.mocked(designContent.applyTranslationsToDesign).mockResolvedValue(
      applied({
        replaced: 0,
        alreadyApplied: 0,
        pagesNeedingUpload: [0],
        appliedPageIndices: [],
      }),
    );

    const result = renderInTestProvider(<App />);
    await waitFor(() => {
      expect(result.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled")).not.toBe(
        "true",
      );
    });
    fireEvent.click(result.getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      expect(result.getByText("Upload Page 1 again to apply translations.")).toBeTruthy();
    });
    expect(result.getByRole("button", { name: "Upload" }).getAttribute("aria-disabled")).not.toBe(
      "true",
    );
  });

  it("disables Translate for unuploaded pages while a target locale is applied", async () => {
    FEATURE_FLAGS.aiTranslation = true;
    vi.mocked(loadSettings).mockReturnValue(
      connectedSettings({ appliedLocaleByPage: { "0": "fr-FR" } }),
    );
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [],
      pages: [],
      designId: "design_1",
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Translate" }).getAttribute("aria-disabled")).toBe(
        "true",
      );
    });
    fireEvent.mouseEnter(result.getByRole("button", { name: "Translate" }));
    await waitFor(() => {
      expect(
        result.getByText("Apply English (en-US) to the design before translating."),
      ).toBeTruthy();
    });
  });

  it("uploads unuploaded pages before translating when the source is applied", async () => {
    FEATURE_FLAGS.aiTranslation = true;
    vi.mocked(loadSettings).mockReturnValue(
      connectedSettings({ appliedLocaleByPage: { "0": "en-US" } }),
    );
    const {
      fetchCanvaSession,
      fetchCanvaLocaleStatuses,
      collectAndGenerateCanvaLocaleJobs,
      generateCanvaLocaleJob,
      waitForCanvaJobs,
      pullCanvaLocalePages,
    } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });
    vi.mocked(pullCanvaLocalePages).mockImplementation(async (input) => ({
      locale: input.locale,
      projectId: "project_1",
      pages: input.locale === "fr-FR" ? [pullPage()] : [],
    }));
    vi.mocked(designContent.extractDesignContent).mockResolvedValue({
      segments: [{ pageIndex: 0, text: "Hello" }],
      pageIndices: [0],
    });
    vi.mocked(collectAndGenerateCanvaLocaleJobs).mockClear();
    vi.mocked(collectAndGenerateCanvaLocaleJobs).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      jobIds: ["job_1"],
    });
    vi.mocked(generateCanvaLocaleJob).mockClear();
    vi.mocked(waitForCanvaJobs).mockResolvedValue();
    vi.mocked(designContent.applyTranslationsToDesign).mockResolvedValue(applied());

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(
        result.getByRole("button", { name: "Translate" }).getAttribute("aria-disabled"),
      ).not.toBe("true");
    });
    fireEvent.click(result.getByRole("button", { name: "Translate" }));

    await waitFor(() => {
      expect(collectAndGenerateCanvaLocaleJobs).toHaveBeenCalledTimes(1);
      expect(collectAndGenerateCanvaLocaleJobs).toHaveBeenCalledWith(
        expect.objectContaining({
          locale: "fr-FR",
          segments: [{ pageIndex: 0, text: "Hello" }],
        }),
      );
      expect(generateCanvaLocaleJob).not.toHaveBeenCalled();
      expect(designContent.applyTranslationsToDesign).toHaveBeenCalled();
      expect(result.getByText("Translated French (fr-FR) and applied to 1 page.")).toBeTruthy();
    });
  });

  it("reports Apply outcomes from text matching", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession, fetchCanvaLocaleStatuses, pullCanvaLocalePages } =
      await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readyFrenchStatus()],
      pages: [],
    });
    vi.mocked(pullCanvaLocalePages).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      pages: [pullPage()],
    });

    const cases: Array<{ result: ApplyResult; message: string }> = [
      {
        result: applied({
          replaced: 0,
          pagesNeedingUpload: [0],
        }),
        message: "Upload Page 1 again to apply translations.",
      },
      {
        result: applied({ replaced: 0, skipped: 2 }),
        message: "Text on the selected pages changed since upload. Upload again, then apply.",
      },
      {
        result: applied({ replaced: 0, untranslated: 1 }),
        message: "No French (fr-FR) translations for the selected pages yet.",
      },
      {
        result: applied({ replaced: 0, alreadyApplied: 1 }),
        message: "French (fr-FR) is already applied to the selected pages.",
      },
      {
        result: applied({ replaced: 2, skipped: 1 }),
        message:
          "Applied French (fr-FR) to 1 page. 1 text box changed since upload — Upload again to include them.",
      },
    ];

    for (const testCase of cases) {
      vi.mocked(designContent.applyTranslationsToDesign).mockResolvedValue(testCase.result);
      const result = renderInTestProvider(<App />);
      await waitFor(() => {
        expect(
          result.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled"),
        ).not.toBe("true");
      });
      fireEvent.click(result.getByRole("button", { name: "Apply" }));
      await waitFor(() => {
        expect(result.getByText(testCase.message)).toBeTruthy();
      });
      result.unmount();
    }
  });

  it("saves the applied locale and blocks Upload until the source is applied", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession, fetchCanvaLocaleStatuses, pullCanvaLocalePages } =
      await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readySourceStatus(), readyFrenchStatus()],
      pages: [],
    });
    vi.mocked(pullCanvaLocalePages).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      pages: [pullPage()],
    });
    vi.mocked(designContent.applyTranslationsToDesign).mockResolvedValue(applied());

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Upload" }).getAttribute("aria-disabled")).not.toBe(
        "true",
      );
      expect(result.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled")).not.toBe(
        "true",
      );
    });
    fireEvent.click(result.getByRole("button", { name: "Apply" }));
    await waitFor(() => {
      expect(result.getByText("Applied French (fr-FR) to 1 page.")).toBeTruthy();
      expect(result.getByRole("button", { name: "Upload" }).getAttribute("aria-disabled")).toBe(
        "true",
      );
    });
    fireEvent.mouseEnter(result.getByRole("button", { name: "Upload" }));
    await waitFor(() => {
      expect(
        result.getByText("Apply English (en-US) to the design before uploading."),
      ).toBeTruthy();
    });
  });

  it("shows progress while translating", async () => {
    FEATURE_FLAGS.aiTranslation = true;
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const {
      fetchCanvaSession,
      fetchCanvaLocaleStatuses,
      generateCanvaLocaleJob,
      waitForCanvaJobs,
      pullCanvaLocalePages,
    } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readySourceStatus()],
      pages: [],
    });
    vi.mocked(generateCanvaLocaleJob).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      jobIds: ["job_1"],
    });

    let finishJobs: (() => void) | undefined;
    vi.mocked(waitForCanvaJobs).mockImplementation(async (input) => {
      input.onProgress?.(0, 1);
      await new Promise<void>((resolve) => {
        finishJobs = resolve;
      });
    });
    vi.mocked(pullCanvaLocalePages).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      pages: [pullPage()],
    });
    vi.mocked(designContent.applyTranslationsToDesign).mockResolvedValue(applied());

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(
        result.getByRole("button", { name: "Translate" }).getAttribute("aria-disabled"),
      ).not.toBe("true");
    });
    fireEvent.click(result.getByRole("button", { name: "Translate" }));

    await waitFor(() => {
      expect(result.getByText("Translating with AI...")).toBeTruthy();
      expect(result.getByRole("progressbar", { name: "Translating with AI..." })).toBeTruthy();
    });

    finishJobs?.();
    await waitFor(() => {
      expect(result.getByText("Translated French (fr-FR) and applied to 1 page.")).toBeTruthy();
    });
  });

  it("translates uploaded pages without collecting again", async () => {
    FEATURE_FLAGS.aiTranslation = true;
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const {
      fetchCanvaSession,
      fetchCanvaLocaleStatuses,
      collectCanvaDesign,
      generateCanvaLocaleJob,
      waitForCanvaJobs,
      pullCanvaLocalePages,
    } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readySourceStatus()],
      pages: [],
    });
    vi.mocked(generateCanvaLocaleJob).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      jobIds: ["job_1"],
    });
    vi.mocked(waitForCanvaJobs).mockResolvedValue();
    vi.mocked(pullCanvaLocalePages).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      pages: [pullPage()],
    });
    vi.mocked(designContent.applyTranslationsToDesign).mockResolvedValue(applied());
    vi.mocked(collectCanvaDesign).mockClear();

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(
        result.getByRole("button", { name: "Translate" }).getAttribute("aria-disabled"),
      ).not.toBe("true");
    });
    fireEvent.click(result.getByRole("button", { name: "Translate" }));

    await waitFor(() => {
      expect(collectCanvaDesign).not.toHaveBeenCalled();
      expect(generateCanvaLocaleJob).toHaveBeenCalledWith(
        expect.objectContaining({
          locale: "fr-FR",
        }),
      );
      expect(waitForCanvaJobs).toHaveBeenCalledWith(
        expect.objectContaining({
          jobIds: ["job_1"],
        }),
      );
      expect(designContent.applyTranslationsToDesign).toHaveBeenCalled();
      expect(result.getByText("Translated French (fr-FR) and applied to 1 page.")).toBeTruthy();
    });
  });

  it("binds a newly selected project", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings({ projectId: "" }));
    const { fetchCanvaSession, bindCanvaProject, fetchCanvaLocaleStatuses } =
      await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(
      session({
        project: null,
      }),
    );
    vi.mocked(bindCanvaProject).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByText("Project")).toBeTruthy();
      expect(result.getByText("Switch Account")).toBeTruthy();
      expect(result.getByRole("button", { name: "Reload projects" })).toBeTruthy();
      expectDropdownShows(result, "Project", "Select a project");
    });

    fireEvent.click(result.getByRole("combobox", { name: "Project" }));
    fireEvent.click(await result.findByRole("option", { name: "Marketing" }));

    await waitFor(() => {
      expect(bindCanvaProject).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: "project_1",
        }),
      );
    });
  });

  it("reloads the project list on the project picker", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings({ projectId: "" }));
    const { fetchCanvaSession } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(
      session({
        project: null,
      }),
    );

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Reload projects" })).toBeTruthy();
    });
    const sessionCallsAfterLoad = vi.mocked(fetchCanvaSession).mock.calls.length;

    fireEvent.click(result.getByRole("button", { name: "Reload projects" }));

    await waitFor(() => {
      expect(vi.mocked(fetchCanvaSession).mock.calls.length).toBeGreaterThan(sessionCallsAfterLoad);
    });
  });

  it("reloads project languages and locale statuses", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(
        result.getByRole("button", { name: "Reload languages" }).getAttribute("aria-disabled"),
      ).not.toBe("true");
    });
    const sessionCallsAfterLoad = vi.mocked(fetchCanvaSession).mock.calls.length;
    const statusCallsAfterLoad = vi.mocked(fetchCanvaLocaleStatuses).mock.calls.length;

    fireEvent.click(result.getByRole("button", { name: "Reload languages" }));

    await waitFor(() => {
      expect(vi.mocked(fetchCanvaSession).mock.calls.length).toBeGreaterThan(sessionCallsAfterLoad);
      expect(vi.mocked(fetchCanvaLocaleStatuses).mock.calls.length).toBeGreaterThan(
        statusCallsAfterLoad,
      );
    });
  });

  it("keeps the default page selection when the session loads after the pages", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings({ selectedPageIndices: [] }));
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    let resolveSession: ((value: CanvaSession) => void) | undefined;
    vi.mocked(fetchCanvaSession).mockImplementation(
      () =>
        new Promise<CanvaSession>((resolve) => {
          resolveSession = resolve;
        }),
    );
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expectDropdownShows(result, "Pages", "Page 1, Page 2");
      expect(resolveSession).toBeDefined();
    });
    resolveSession?.(session());

    await waitFor(() => {
      expect(vi.mocked(fetchCanvaLocaleStatuses)).toHaveBeenCalled();
    });
    expectDropdownShows(result, "Pages", "Page 1, Page 2");
  });

  it("explains when the project fails to load", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockRejectedValue(new Error("Network down"));

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(
        result.getByText(
          "Couldn't load your project from Hyperlocalise. Reload languages to try again. Network down",
        ),
      ).toBeTruthy();
    });
  });

  it("notes untranslated boxes after Apply", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession, fetchCanvaLocaleStatuses, pullCanvaLocalePages } =
      await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readySourceStatus(), readyFrenchStatus()],
      pages: [],
    });
    vi.mocked(pullCanvaLocalePages).mockResolvedValue({
      locale: "fr-FR",
      projectId: "project_1",
      pages: [pullPage()],
    });
    vi.mocked(designContent.applyTranslationsToDesign).mockResolvedValue(
      applied({ untranslated: 2, resetToSource: 1 }),
    );

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByRole("button", { name: "Apply" }).getAttribute("aria-disabled")).not.toBe(
        "true",
      );
    });
    fireEvent.click(result.getByRole("button", { name: "Apply" }));

    await waitFor(() => {
      expect(
        result.getByText(
          "Applied French (fr-FR) to 1 page. 2 text boxes have no French (fr-FR) translation yet and show the original.",
        ),
      ).toBeTruthy();
    });
  });

  it("refreshes translation status when selected pages change", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings({ selectedPageIndices: [0] }));
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({
      locales: [readyFrenchStatus()],
      pages: [],
    });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(result.getByText("Select all")).toBeTruthy();
    });
    const statusCallsAfterLoad = vi.mocked(fetchCanvaLocaleStatuses).mock.calls.length;

    fireEvent.click(result.getByText("Select all"));

    await waitFor(() => {
      expect(vi.mocked(fetchCanvaLocaleStatuses).mock.calls.length).toBeGreaterThan(
        statusCallsAfterLoad,
      );
    });
  });

  it("reloads the design page list", async () => {
    vi.mocked(loadSettings).mockReturnValue(connectedSettings());
    const { fetchCanvaSession, fetchCanvaLocaleStatuses } = await import("./hyperlocalise-client");
    vi.mocked(fetchCanvaSession).mockResolvedValue(session());
    vi.mocked(fetchCanvaLocaleStatuses).mockResolvedValue({ locales: [], pages: [] });

    const result = renderInTestProvider(<App />);

    await waitFor(() => {
      expect(
        result.getByRole("button", { name: "Reload pages" }).getAttribute("aria-disabled"),
      ).not.toBe("true");
    });
    const callsAfterLoad = vi.mocked(designContent.listDesignPages).mock.calls.length;

    fireEvent.click(result.getByRole("button", { name: "Reload pages" }));

    await waitFor(() => {
      expect(vi.mocked(designContent.listDesignPages).mock.calls.length).toBeGreaterThan(
        callsAfterLoad,
      );
    });
  });
});
