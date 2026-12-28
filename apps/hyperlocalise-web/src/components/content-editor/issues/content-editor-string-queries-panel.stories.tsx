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
import { expect, fn, within } from "storybook/test";

import {
  issueSheetEmptyMswHandlers,
  issueSheetMswHandlers,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-msw-handlers";
import {
  contentEditorLinkedIssuesOrganizationSlug,
  contentEditorLinkedIssuesProjectId,
  contentEditorLinkedIssuesTranslationKeyId,
} from "@/components/content-editor/issues/content-editor-linked-issues-dialog.fixture";

import { ContentEditorStringQueriesPanel } from "./content-editor-string-queries-panel";

const meta = {
  title: "CAT/Queries Panel",
  component: ContentEditorStringQueriesPanel,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: "/org/acme/projects/project/issues",
      },
    },
    msw: {
      handlers: issueSheetMswHandlers,
    },
  },
  args: {
    organizationSlug: contentEditorLinkedIssuesOrganizationSlug,
    projectId: contentEditorLinkedIssuesProjectId,
    translationKeyId: contentEditorLinkedIssuesTranslationKeyId,
    targetLocale: "ja-JP",
    sourceText: "Social:",
    onCreate: fn(),
  },
  decorators: [
    (Story) => (
      <div className="h-[40rem] w-[22rem] border border-border bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ContentEditorStringQueriesPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithLinkedIssues: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("region", { name: "Queries" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /New query/i })).toBeInTheDocument();
  },
};

export const Empty: Story = {
  parameters: {
    msw: {
      handlers: issueSheetEmptyMswHandlers,
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('No queries for "Social:"')).toBeInTheDocument();
    await expect(
      await canvas.findByText('Create a query to track work on "Social:".'),
    ).toBeInTheDocument();
  },
};

export const UnavailableWithoutKey: Story = {
  args: {
    translationKeyId: null,
    onCreate: undefined,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Queries is unavailable for this string.")).toBeInTheDocument();
  },
};
