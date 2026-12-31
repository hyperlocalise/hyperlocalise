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
import { http, HttpResponse } from "msw";
import { ALL_WORKSPACE_FEATURE_FLAGS } from "@/components/app-shell/app-shell.stories.fixture";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import type { GlossaryRecord } from "@/lib/glossary/glossary-api.schema";

import { createGlossaryDetailMswHandlers } from "./glossary-detail-page-content-msw-handlers";
import { createGlossaryImportMswHandlers } from "./glossary-import-msw-handlers";
import { GlossaryImportPage } from "./glossary-import-page";
import {
  blockedReplaceReportFixture,
  previewReportFixture,
  unchangedPreviewReportFixture,
  wideInspectionFixture,
} from "@/packages/glossaries/exchanging-terms/glossary-exchange.fixture";
import { GlossaryInterchangeReport } from "./glossary-interchange-report";

const glossaryId = "glossary-1";
const importsPath = `/org/acme/glossaries/${glossaryId}/imports`;

const glossary: GlossaryRecord = {
  id: glossaryId,
  organizationId: "org-1",
  createdByUserId: "user-1",
  name: "Product terminology",
  description: "",
  sourceLocale: "en-US",
  targetLocale: null,
  status: "active",
  source: "native",
  controlLevel: "org",
  teamId: null,
  externalProviderKind: null,
  externalProjectId: null,
  externalResourceType: null,
  externalGlossaryId: null,
  localeCoverage: ["en-US", "vi-VN"],
  languages: [
    { locale: "en-US", name: "English (US)", isSource: true },
    { locale: "vi-VN", name: "Vietnamese (Vietnam)", isSource: false },
  ],
  termCount: 12,
  syncState: null,
  termCapabilities: { preferredTerms: true, forbiddenTerms: true },
  externalUrl: null,
  lastSyncedAt: null,
  lastSyncErrorAt: null,
  lastSyncErrorMessage: null,
  createdAt: "2026-08-19T12:00:00.000Z",
  updatedAt: "2026-08-19T12:00:00.000Z",
};

const glossaryHandlers = createGlossaryDetailMswHandlers({ glossary, concepts: [] });
const onPreview = fn();
const onCommit = fn();

const meta = {
  title: "App/Glossaries/Import",
  component: GlossaryImportPage,
  args: { organizationSlug: "acme", glossaryId, canManageGlossaries: true },
  decorators: [
    (Story) => (
      <AppShellStoreProvider
        defaultNavigationGroups={[]}
        workspaceFeatureFlags={ALL_WORKSPACE_FEATURE_FLAGS}
      >
        <Story />
      </AppShellStoreProvider>
    ),
  ],
  parameters: {
    layout: "padded",
    nextjs: { appDirectory: true, navigation: { pathname: `${importsPath}/new` } },
  },
} satisfies Meta<typeof GlossaryImportPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MatchColumns: Story = {
  parameters: {
    msw: {
      handlers: [
        ...createGlossaryImportMswHandlers({ inspection: wideInspectionFixture, onPreview }),
        ...glossaryHandlers,
      ],
    },
  },
  play: async ({ canvas, canvasElement }) => {
    onPreview.mockClear();
    await canvas.findByRole("button", { name: "Choose file" });
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    await expect(canvas.getByRole("button", { name: "Preview import" })).toBeDisabled();
    await userEvent.upload(
      input,
      new File(["en,vi_VN\nCheckout,Thanh toán\n"], "terms.csv", { type: "text/csv" }),
      // The file input is hidden behind its button.
      { pointerEventsCheck: 0 },
    );
    const french = await canvas.findByRole("button", {
      name: "What the column Français holds: Choose a language · no exact match",
    });
    await expect(canvas.getByText(/^2 columns have no match/)).toBeInTheDocument();

    await userEvent.click(french);
    const picker = within(document.body);
    await userEvent.click(await picker.findByRole("option", { name: /fr-FR/ }));
    await expect(await canvas.findByText(/^1 column has no match/)).toBeInTheDocument();
  },
};

export const CopyFromTms: Story = {
  parameters: {
    msw: {
      handlers: [
        ...createGlossaryImportMswHandlers({
          tmsGlossaries: {
            connection: {
              credentialId: "credential-1",
              providerKind: "crowdin",
              displayName: "Crowdin",
            },
            glossaries: [
              {
                externalId: "11",
                name: "Storefront terms",
                sourceLocale: "en",
                targetLocales: ["vi", "fr"],
                termCount: 240,
              },
              { externalId: "12", name: "Legal", sourceLocale: "en", targetLocales: [] },
            ],
          },
        }),
        http.get("*/api/orgs/:organizationSlug/tms-provider/connection", () =>
          HttpResponse.json({ connection: { providerKind: "crowdin" } }),
        ),
        ...glossaryHandlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("radio", { name: /^A connected TMS/ }));
    await userEvent.click(await canvas.findByRole("radio", { name: /^Storefront terms/ }));
    await expect(canvas.getByRole("button", { name: "Preview import" })).toBeEnabled();
  },
};

function reviewStory(report: typeof previewReportFixture): Story {
  return {
    render: (args) => (
      <GlossaryInterchangeReport
        organizationSlug={args.organizationSlug}
        glossaryId={args.glossaryId}
        runId="run-preview"
      />
    ),
    parameters: {
      msw: {
        handlers: [...createGlossaryImportMswHandlers({ report, onCommit }), ...glossaryHandlers],
      },
      nextjs: { appDirectory: true, navigation: { pathname: `${importsPath}/run-preview` } },
    },
  };
}

export const ReviewChanges: Story = {
  ...reviewStory(previewReportFixture),
  play: async ({ canvas }) => {
    onCommit.mockClear();
    await expect(await canvas.findByRole("heading", { name: "Review import" })).toBeInTheDocument();
    await expect(canvas.getByRole("rowheader", { name: "Wishlist" })).toBeInTheDocument();
    await expect(
      canvas.getByText("The concept has no term in the glossary's source language."),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Import 2 concepts" }));
    await waitFor(() => expect(onCommit).toHaveBeenCalledTimes(1));
  },
};

export const ReviewWithoutChanges: Story = {
  ...reviewStory(unchangedPreviewReportFixture),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("This import changes nothing in the glossary."),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Import 0 concepts" })).toBeDisabled();
  },
};

export const ReviewBlockedReplace: Story = {
  ...reviewStory(blockedReplaceReportFixture),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Replace all needs a file without errors.",
    );
    await expect(canvas.getByRole("button", { name: "Import 2 concepts" })).toBeDisabled();
  },
};
