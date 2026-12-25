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
import { PaperPlaneRightIcon } from "@phosphor-icons/react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";

import { ContentEditorPushFilesDialog } from "./push-dialog";
import {
  ContentEditorPushLocaleProgressRows,
  ContentEditorPushProgressLegend,
  ContentEditorPushProgressPercents,
  ContentEditorPushRefreshButton,
} from "./push-progress";
import type { ContentEditorPushCandidate, ContentEditorPushItem } from "./push-tool";

const message = (id: string, defaultMessage: string) => ({ id, defaultMessage });

const locales = [
  { locale: "de-DE", translationProgress: 100, approvalProgress: 100 },
  { locale: "ja-JP", translationProgress: 80, approvalProgress: 45 },
  { locale: "ar-SA", translationProgress: 12, approvalProgress: 0 },
];

const items: ContentEditorPushItem[] = [
  {
    sourcePath: "emails/welcome.json",
    status: "ready",
    eligibleLocaleCount: 3,
    targetLocaleCount: 3,
    eligibleLocales: ["de-DE", "ja-JP", "ar-SA"],
    locales: locales.map((row) => ({ ...row, translationProgress: 100, approvalProgress: 100 })),
    lastError: null,
  },
  {
    sourcePath: "emails/campaigns/2026/winter/a-very-long-folder-name/abandoned-basket.json",
    status: "push_failed",
    eligibleLocaleCount: 2,
    targetLocaleCount: 3,
    eligibleLocales: ["de-DE", "ja-JP"],
    locales,
    lastError: "The template was deleted.",
  },
  {
    sourcePath: "emails/receipt.json",
    status: "ready",
    eligibleLocaleCount: 0,
    targetLocaleCount: 3,
    eligibleLocales: [],
    locales: [],
    lastError: null,
  },
];

const candidates: ContentEditorPushCandidate[] = [
  {
    automationId: "automation_1",
    name: "Marketing emails",
    eligibleLocaleCount: 3,
    pushRunInProgress: false,
  },
  {
    automationId: "automation_2",
    name: "Product emails",
    eligibleLocaleCount: 1,
    pushRunInProgress: false,
  },
];

const meta = {
  title: "Packages/Content editor/Pushing to tools",
  component: ContentEditorPushFilesDialog,
  args: {
    tool: {
      messages: {
        title: message("story.push.title", "Push templates"),
        description: message("story.push.description", "Nothing is sent to your customers."),
        search: message("story.push.search", "Search templates"),
        loading: message("story.push.loading", "Loading templates"),
        loadFailed: message("story.push.loadFailed", "Couldn't load the templates"),
        empty: message("story.push.empty", "This automation has no templates yet."),
        noMatches: message("story.push.noMatches", "No templates match."),
        submit: message(
          "story.push.submit",
          "Push {count, plural, one {# template} other {# templates}}",
        ),
      },
      itemTitle: (item) => item.sourcePath.split("/").at(-1) ?? item.sourcePath,
      newerCopies: {
        overwrites: (candidate) => candidate.automationId === "automation_2",
        overwrite: message("story.push.overwrite", "Replaces newer copies"),
        keep: message("story.push.keep", "Keeps newer copies"),
      },
    },
    open: true,
    sourcePath: "emails/welcome.json",
    candidates,
    automation: candidates[0],
    onAutomationChange: fn(),
    items,
    isLoading: false,
    failed: false,
    onRetry: fn(),
    isRefreshing: false,
    onRefresh: fn(),
    pending: false,
    failure: null,
    logo: <PaperPlaneRightIcon aria-hidden />,
    onOpenChange: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof ContentEditorPushFilesDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The file that is open in the editor starts selected. */
export const PickingFiles: Story = {
  play: async ({ args }) => {
    const push = await screen.findByRole("button", { name: "Push 1 template" });
    await waitFor(() => expect(push).toBeVisible());
    await userEvent.click(push);
    await expect(args.onConfirm).toHaveBeenCalledWith({
      automationId: "automation_1",
      sourcePaths: ["emails/welcome.json"],
    });
  },
};

export const NothingApproved: Story = { args: { items: items.slice(2) } };

export const Loading: Story = { args: { items: undefined, isLoading: true } };

export const CouldNotLoad: Story = { args: { items: undefined, failed: true } };

export const Progress: Story = {
  render: () => (
    <Rows spacing="2u">
      <Row spacing="2u" alignY="center" width="auto">
        <ContentEditorPushProgressLegend />
        <ContentEditorPushProgressPercents translationProgress={80} approvalProgress={45} />
        <ContentEditorPushRefreshButton fetching={false} disabled={false} onRefresh={fn()} />
      </Row>
      <ContentEditorPushLocaleProgressRows locales={locales} />
    </Rows>
  ),
};
