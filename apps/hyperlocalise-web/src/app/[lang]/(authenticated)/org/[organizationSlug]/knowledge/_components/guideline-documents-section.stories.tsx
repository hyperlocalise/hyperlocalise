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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";

import { expect, screen, waitFor, within } from "storybook/test";
import { guidelineListWidthDecorator } from "./guideline-story-decorators";
import { GuidelineDocumentsSection } from "./guideline-documents-section";
import {
  createGuidelineAssignmentMswHandlers,
  createGuidelineDocumentsMswHandlers,
  storyGuidelineDocument,
  storyNotionSource,
} from "./guideline-story-fixtures";

const organizationSlug = "acme";

function populatedDocuments() {
  return [
    storyGuidelineDocument({
      id: "doc-brand",
      title: "Brand voice",
      filename: "brand-voice.md",
      mandatory: true,
      isGlobal: true,
      characterCount: 1204,
    }),
    storyGuidelineDocument({
      id: "doc-notion",
      title: "Tone of voice",
      isGlobal: true,
      characterCount: 3120,
      source: storyNotionSource(),
    }),
    storyGuidelineDocument({
      id: "doc-notion-lost",
      title: "Words we avoid",
      isGlobal: true,
      characterCount: 940,
      source: storyNotionSource({ title: "Words we avoid", errorCode: "source_not_found" }),
    }),
    storyGuidelineDocument({
      id: "doc-tone",
      title: "Tone for French",
      filename: "tone-fr.md",
      locales: ["fr-FR"],
      locale: "fr-FR",
      characterCount: 860,
    }),
    storyGuidelineDocument({
      id: "doc-multi",
      title: "Multilingual release notes",
      filename: "release.md",
      locales: ["fr-FR", "de-DE"],
      isGlobal: true,
      characterCount: 2140,
    }),
    storyGuidelineDocument({
      id: "doc-long",
      title: "Legal glossary (truncated excerpt)",
      filename: "legal.pdf",
      contentType: "application/pdf",
      characterCount: 48_000,
      truncated: true,
    }),
    storyGuidelineDocument({
      id: "doc-indexing",
      title: "Just uploaded",
      filename: "new.md",
      indexed: false,
    }),
  ];
}

const meta = {
  title: "Guidelines/Documents section",
  component: GuidelineDocumentsSection,
  parameters: { layout: "centered" },
  decorators: [guidelineListWidthDecorator],
} satisfies Meta<typeof GuidelineDocumentsSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Ready: Story = {
  args: { organizationSlug, canUpdate: true },
  parameters: {
    msw: {
      handlers: [
        ...createGuidelineDocumentsMswHandlers({ documents: populatedDocuments() }),
        ...createGuidelineAssignmentMswHandlers({
          assignedDocuments: [{ documentId: "doc-tone", projectIds: ["project_1"] }],
        }),
      ],
    },
  },
};

/** The question names the projects that stop using the guideline. */
export const DeleteUsedGuideline: Story = {
  args: { organizationSlug, canUpdate: true },
  parameters: {
    msw: {
      handlers: [
        ...createGuidelineAssignmentMswHandlers({
          assignedDocuments: [{ documentId: "doc-tone", projectIds: ["project_1", "project_2"] }],
        }),
        ...createGuidelineDocumentsMswHandlers({ documents: populatedDocuments() }),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText("Tone for French");
    const row = canvas.getByText("Tone for French").closest("tr")!;
    await userEvent.click(within(row).getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Tone for French?" });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(await within(dialog).findByText("2 projects stop using it")).toBeInTheDocument();
  },
};

/** What failed shows under the row of the guideline it is about. */
export const UpdateFailed: Story = {
  args: { organizationSlug, canUpdate: true },
  parameters: {
    msw: {
      handlers: [
        http.put("*/guidelines/documents/:documentId", () =>
          HttpResponse.json(
            { error: "forbidden", message: "Only admins can change guidelines." },
            { status: 403 },
          ),
        ),
        ...createGuidelineAssignmentMswHandlers({
          assignedDocuments: [{ documentId: "doc-tone", projectIds: ["project_1"] }],
        }),
        ...createGuidelineDocumentsMswHandlers({ documents: populatedDocuments() }),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    const row = (await canvas.findByText("Tone for French")).closest("tr")!;
    await userEvent.click(within(row).getByRole("switch"));
    await waitFor(() => expect(row.nextElementSibling).toHaveTextContent("Couldn't update"));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Only admins can change guidelines.");
  },
};

export const ReadOnly: Story = {
  args: { organizationSlug, canUpdate: false },
  parameters: {
    msw: { handlers: createGuidelineDocumentsMswHandlers({ documents: populatedDocuments() }) },
  },
};

export const ProjectScoped: Story = {
  args: { organizationSlug, projectId: "project_1", canUpdate: false },
  parameters: {
    msw: {
      handlers: [
        ...createGuidelineDocumentsMswHandlers({
          documents: [
            storyGuidelineDocument({
              id: "doc-mobile",
              title: "Mobile app copy rules",
              filename: "mobile.md",
            }),
            storyGuidelineDocument({
              id: "doc-other",
              title: "Marketing only",
              filename: "marketing.md",
            }),
          ],
        }),
        ...createGuidelineAssignmentMswHandlers({
          assignedDocuments: [{ documentId: "doc-mobile", projectIds: ["project_1"] }],
        }),
      ],
    },
  },
};

export const Processing: Story = {
  args: { organizationSlug, canUpdate: true },
  parameters: {
    msw: {
      handlers: createGuidelineDocumentsMswHandlers({
        documents: [
          storyGuidelineDocument({
            id: "doc-processing",
            title: "Annual report",
            filename: "annual-report.pdf",
            contentType: "application/pdf",
            status: "processing",
            indexed: false,
            characterCount: 0,
          }),
        ],
      }),
    },
  },
};

export const Failed: Story = {
  args: { organizationSlug, canUpdate: true },
  parameters: {
    msw: {
      handlers: createGuidelineDocumentsMswHandlers({
        documents: [
          storyGuidelineDocument({
            id: "doc-broken",
            title: "Scanned menu",
            filename: "menu.pdf",
            contentType: "application/pdf",
            status: "failed",
            errorCode: "no_text",
            indexed: false,
            characterCount: 0,
          }),
          storyGuidelineDocument({
            id: "doc-retrying",
            title: "Enqueue retry",
            filename: "retry.md",
            status: "failed",
            errorCode: "guideline_ingest_enqueue_failed",
            indexed: false,
            characterCount: 0,
          }),
        ],
      }),
    },
  },
};

export const LoadError: Story = {
  args: { organizationSlug, canUpdate: true },
  parameters: {
    msw: { handlers: createGuidelineDocumentsMswHandlers({ failList: true }) },
  },
};

export const EmptyOrgList: Story = {
  args: {
    organizationSlug,
    canUpdate: true,
    createGuidelineHref: "/org/acme/knowledge/upload",
  },
  parameters: {
    msw: { handlers: createGuidelineDocumentsMswHandlers({ documents: [] }) },
  },
};
