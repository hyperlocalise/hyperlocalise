// @vitest-environment happy-dom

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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { stubUploadRequests } from "@/test/mocks/stub-upload-requests";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { GlossaryRunReport as Report } from "@/packages/glossaries/exchanging-terms/glossary-exchange.fixture";

import { GlossaryImportPage } from "./glossary-import-page";
import {
  blockedReplaceReportFixture,
  previewReportFixture,
  unchangedPreviewReportFixture,
  wideInspectionFixture,
} from "@/packages/glossaries/exchanging-terms/glossary-exchange.fixture";
import { GlossaryInterchangeReport } from "./glossary-interchange-report";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  importUpload: vi.fn(),
  importInspect: vi.fn(),
  importFinalize: vi.fn(),
  importFromTms: vi.fn(),
  importCommit: vi.fn(),
  tmsGlossaries: vi.fn(),
  report: vi.fn(),
  connectedTms: { providerKind: "phrase" } as { providerKind: string } | null,
}));

vi.mock("../../../_hooks/use-active-tms-provider", () => ({
  useActiveTmsProvider: () => ({ data: mocks.connectedTms }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/glossaries/glossary-1/imports/new",
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: {
      glossary: {
        ...mocks,
        get: async () => ({
          glossary: {
            id: "glossary-1",
            name: "Brand terms",
            source: "native",
            sourceLocale: "en-US",
            languages: [{ locale: "en-US", name: "English", isSource: true }],
          },
          canContribute: true,
        }),
        concepts: { page: async () => ({ concepts: [], total: 3 }) },
      },
    },
  }),
}));

function renderPage(node: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>{node}</QueryClientProvider>
    </IntlProvider>,
  );
}

function renderImport(canManageGlossaries = true) {
  renderPage(
    <GlossaryImportPage
      organizationSlug="acme"
      glossaryId="glossary-1"
      canManageGlossaries={canManageGlossaries}
    />,
  );
}

function renderReview(report: Report) {
  mocks.report.mockResolvedValue(report);
  renderPage(
    <GlossaryInterchangeReport
      organizationSlug="acme"
      glossaryId="glossary-1"
      runId="run-preview"
    />,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.connectedTms = { providerKind: "phrase" };
  stubUploadRequests();
  mocks.importUpload.mockResolvedValue({
    reportId: "run-upload",
    upload: { url: "https://storage.example.test/put", method: "PUT", headers: {} },
  });
});

async function uploadFile(file: File) {
  await screen.findByRole("button", { name: "Choose file" });
  const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
  // The file input is hidden behind its button.
  await userEvent.upload(input, file, { pointerEventsCheck: 0 });
}

describe("GlossaryImportPage", () => {
  it("previews a file with the columns the person matched", async () => {
    mocks.importInspect.mockResolvedValue(wideInspectionFixture);
    mocks.importFinalize.mockResolvedValue({ reportId: "run-upload" });
    renderImport();

    await uploadFile(new File(["en\nCart\n"], "terms.csv", { type: "text/csv" }));
    await userEvent.click(await screen.findByRole("button", { name: /Français.*no exact match/ }));
    await userEvent.click(await screen.findByRole("option", { name: /fr-FR/ }));
    await userEvent.click(screen.getByRole("radio", { name: /^Update existing/ }));
    await userEvent.click(screen.getByRole("button", { name: "Preview import" }));

    await vi.waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/org/acme/glossaries/glossary-1/imports/run-upload"),
    );
    expect(mocks.importFinalize).toHaveBeenCalledWith("acme", "glossary-1", {
      reportId: "run-upload",
      mode: "preview",
      previewForMode: "update",
      strictLocale: true,
      localeMapping: {},
      deduplicate: true,
      columnMapping: {
        en: { kind: "locale", value: "en-US" },
        vi_VN: { kind: "locale", value: "vi-VN" },
        Français: { kind: "locale", value: "fr-FR" },
        Notes: { kind: "field", value: "note" },
        Owner: { kind: "ignore" },
      },
    });
  });

  it("says why a file cannot be read, and takes another one", async () => {
    mocks.importInspect.mockRejectedValueOnce(
      new GoSvcClientError({
        code: "glossary_import_file_empty",
        message: "The file has no rows",
        status: 422,
      }),
    );
    mocks.importInspect.mockResolvedValueOnce({
      ...wideInspectionFixture,
      layout: "tbx",
      columns: [],
    });
    renderImport();
    await uploadFile(new File([" "], "empty.csv", { type: "text/csv" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The file has no rows");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Preview import" }).disabled).toBe(
      true,
    );

    await uploadFile(new File(["<tbx/>"], "terms.tbx", { type: "application/xml" }));
    expect(await screen.findByText(/^TBX files name their own languages/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Preview import" }).disabled).toBe(
      false,
    );
  });

  it("asks for a file right away when no TMS is connected", async () => {
    mocks.connectedTms = null;
    renderPage(
      <GlossaryImportPage organizationSlug="acme" glossaryId="glossary-1" canManageGlossaries />,
    );

    expect(await screen.findByRole("heading", { name: "Import glossary" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /TMS/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Import from")).not.toBeInTheDocument();
  });

  it("previews a glossary of the connected TMS", async () => {
    mocks.tmsGlossaries.mockResolvedValue({
      connection: { credentialId: "cred-1", providerKind: "crowdin", displayName: "Crowdin" },
      glossaries: [{ externalId: "11", name: "Storefront", sourceLocale: "en", targetLocales: [] }],
    });
    mocks.importFromTms.mockResolvedValue({ reportId: "run-tms" });
    renderImport();

    await userEvent.click(await screen.findByRole("radio", { name: /^A connected TMS/ }));
    await userEvent.click(await screen.findByRole("radio", { name: "Storefront" }));
    await userEvent.click(screen.getByRole("button", { name: "Preview import" }));

    await vi.waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/org/acme/glossaries/glossary-1/imports/run-tms"),
    );
    expect(mocks.importFromTms).toHaveBeenCalledWith("acme", "glossary-1", {
      credentialId: "cred-1",
      externalId: "11",
      mode: "preview",
      previewForMode: "merge",
      deduplicate: true,
    });
  });

  it("offers no import to people who may not manage the glossary", async () => {
    renderImport(false);
    expect(await screen.findByText("You can't import into this glossary.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Preview import" })).toBeNull();
  });
});

describe("Review import", () => {
  it("shows the changes and skipped rows, and imports by the preview's ID", async () => {
    mocks.importCommit.mockResolvedValue({ reportId: "run-import" });
    renderReview(previewReportFixture);

    const updated = (await screen.findByRole("rowheader", { name: "Checkout" })).closest("tr")!;
    expect(within(updated).getByText("Payment page").tagName).toBe("DEL");
    expect(within(updated).getByText("Button on the cart page").tagName).toBe("INS");
    expect(screen.getByText("The row has no term in any matched language.")).toBeTruthy();
    expect(screen.getByText("Before you import")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Choose another file" }).getAttribute("href")).toMatch(
      /\/glossaries\/glossary-1\/imports\/new$/,
    );

    await userEvent.click(screen.getByRole("button", { name: "Import 2 concepts" }));
    await vi.waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith("/org/acme/glossaries/glossary-1/imports/run-import"),
    );
    expect(mocks.importCommit).toHaveBeenCalledWith("acme", "glossary-1", "run-preview");
  });

  it("cannot import a preview without changes, or a Replace all with errors", async () => {
    renderReview(unchangedPreviewReportFixture);
    const none = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Import 0 concepts",
    });
    expect(none.disabled).toBe(true);

    renderReview(blockedReplaceReportFixture);
    const blocked = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Import 2 concepts",
    });
    expect(blocked.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("Replace all needs a file");
  });

  it("links to the import instead of offering a second one", async () => {
    renderReview({
      ...previewReportFixture,
      report: { ...previewReportFixture.report, committedRunId: "run-import" },
    });
    const link = await screen.findByRole("link", { name: "View import" });
    expect(link.getAttribute("href")).toMatch(/\/imports\/run-import$/);
    expect(screen.queryByRole("button", { name: /^Import \d/ })).toBeNull();
  });
});
