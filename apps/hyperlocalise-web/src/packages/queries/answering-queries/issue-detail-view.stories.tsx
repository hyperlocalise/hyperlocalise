"use client";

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
import { HereToo } from "@/components/ui/here-too";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";

import { useDoneMark } from "@/components/ui/done-mark";
import { assignableMembersFixture } from "@/packages/queries/tracking-queries/listed-issues.fixture";

import {
  answeredIssueFixture,
  duplicateRelationshipFixture,
  issueColumnsFixture,
  issueCommentActionsFixture,
  issueFeedFixture,
} from "./answered-query.fixture";
import { IssueCommentThread } from "./issue-comment-thread";
import { IssueDetailDraftStore } from "./issue-detail-draft-store";
import { IssueDuplicateBanner } from "./issue-duplicate-banner";
import { IssueStatusPanel } from "./issue-status-panel";
import { IssueDetailView } from "./issue-detail-view";

const meta = {
  title: "Packages/Queries/Answering queries/Issue Detail View",
  component: IssueDetailView,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    issue: answeredIssueFixture,
    draftStore: new IssueDetailDraftStore(),
    done: { show: fn(), clear: fn(), markAt: () => null } as never,
    canEdit: true,
    canDelete: true,
    isSaving: false,
    showOwnerNote: true,
    columns: Object.values(issueColumnsFixture),
    members: assignableMembersFixture,
    images: issueCommentActionsFixture().images,
    sidebarOpen: true,
    onSidebarOpenChange: fn(),
    onSave: fn(),
    onSaveValue: fn(),
    deletion: { isPending: false, error: null, onConfirm: fn(), onReset: fn() },
    discussion: (
      <IssueCommentThread
        issueId="issue_1"
        items={issueFeedFixture}
        actions={issueCommentActionsFixture()}
      />
    ),
    statusPanel: (
      <IssueStatusPanel
        issue={answeredIssueFixture}
        files={{ items: [], isLoading: false, isError: false, onRetry: fn() }}
        contentEditorHref="/editor"
        priority="P1"
        agentReply={null}
        members={assignableMembersFixture}
        membersLoading={false}
        canEdit
        disabled={false}
        onChange={fn()}
      />
    ),
  },
  render: function Render({ sidebarOpen: initial, ...args }) {
    const [sidebarOpen, setSidebarOpen] = useState(initial);
    const [draftStore] = useState(() => {
      const store = new IssueDetailDraftStore();
      store.syncIssue(args.issue);
      store.syncCustomColumns(args.issue, args.columns);
      return store;
    });
    const done = useDoneMark();
    return (
      <IssueDetailView
        {...args}
        draftStore={draftStore}
        done={done}
        sidebarOpen={sidebarOpen}
        onSidebarOpenChange={setSidebarOpen}
      />
    );
  },
} satisfies Meta<typeof IssueDetailView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    const title = canvas.getByRole("textbox", { name: "Title" });
    await userEvent.clear(title);
    await userEvent.type(title, "Is this a button?");
    await userEvent.tab();
    await expect(args.onSave).toHaveBeenCalledWith({
      title: "Is this a button?",
      baseTitle: answeredIssueFixture.title,
    });
  },
};

export const Duplicate: Story = {
  args: {
    banner: (
      <IssueDuplicateBanner
        relationships={[duplicateRelationshipFixture]}
        getIssueHref={({ issueId }) => `/queries/${issueId}`}
      />
    ),
  },
};

export const ReadOnly: Story = { args: { canEdit: false, canDelete: false } };

/** A colleague is changing the title or the description. */
export const SomeoneElseWriting: Story = {
  args: {
    people: <HereToo people={[{ userId: "user_mia", name: "Mia Chen", editing: true }]} />,
  },
};

export const PanelClosed: Story = { args: { sidebarOpen: false } };

export const FieldsNotLoaded: Story = {
  args: { columns: [], columnsError: { onRetry: fn(), isRetrying: false } },
};

const STARTED_FROM = "Is this the button or the title of the page?";
const MINE = "Is this the button or the title of the page? German needs two different words.";
const THEIRS = "Is this the button or the title of the checkout page? See the screenshot.";

/** Someone else saved another description while this person was writing theirs. */
export const ChangedMeanwhile: Story = {
  args: { issue: { ...answeredIssueFixture, description: THEIRS } },
  render: function Render(args) {
    const [draftStore] = useState(() => {
      const store = new IssueDetailDraftStore();
      store.syncIssue({ ...args.issue, description: STARTED_FROM });
      store.syncCustomColumns(args.issue, args.columns);
      store.setDescriptionDraft(MINE);
      store.syncIssue(args.issue);
      return store;
    });
    const done = useDoneMark();
    return <IssueDetailView {...args} draftStore={draftStore} done={done} />;
  },
  play: async ({ canvas, userEvent, args }) => {
    await expect(
      await canvas.findByText("Someone else changed the description while you were writing"),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Keep mine" }));
    await expect(args.onSave).toHaveBeenCalledWith({ description: MINE, baseDescription: THEIRS });
  },
};

/** What they gave up comes back with Undo, and so does the choice. */
export const TookTheirs: Story = {
  ...ChangedMeanwhile,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Take theirs" }));
    const undo = await canvas.findByRole("button", { name: "Undo" });
    await expect(undo).toHaveFocus();
    await expect(canvas.queryByRole("button", { name: "Keep mine" })).toBeNull();
    await userEvent.click(undo);
    await expect(await canvas.findByRole("button", { name: "Keep mine" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Take theirs" }));
  },
};
