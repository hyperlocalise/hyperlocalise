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
import { fn } from "storybook/test";

import { Row } from "@/components/ui/layout/row";

import { ContentEditorHiddenStringBadge } from "./hidden-string-badge";
import { ContentEditorLockedStringBadge } from "./locked-string-badge";
import { ContentEditorOccurrenceBadge } from "./occurrence-badge";
import { ContentEditorOutsideTaskBadge } from "./outside-task-badge";
import { ContentEditorSourceChangedBadge } from "./source-changed-badge";
import {
  ContentEditorApproveSourceButton,
  ContentEditorSourceReviewBadge,
  ContentEditorSourceReviewContext,
  ContentEditorSourceReviewNotice,
} from "./source-review";

const meta = {
  title: "Packages/Strings/Describing strings/String Badges",
  component: ContentEditorLockedStringBadge,
} satisfies Meta<typeof ContentEditorLockedStringBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Why someone can't translate a string, or should look at it again. */
export const AllBadges: Story = {
  render: () => (
    <Row spacing="1u" wrap="wrap">
      <ContentEditorLockedStringBadge />
      <ContentEditorHiddenStringBadge />
      <ContentEditorOutsideTaskBadge />
      <ContentEditorSourceChangedBadge />
      <ContentEditorSourceReviewBadge />
    </Row>
  ),
};

const waiting = { id: "1", sourceReviewPending: true };

/** Someone who may approve the source text. */
export const SourceReview: Story = {
  render: () => (
    <ContentEditorSourceReviewContext value={{ isPending: false, approve: fn() }}>
      <ContentEditorSourceReviewNotice segment={waiting} />
    </ContentEditorSourceReviewContext>
  ),
};

export const ApprovingSource: Story = {
  render: () => (
    <ContentEditorSourceReviewContext value={{ isPending: true, approve: fn() }}>
      <ContentEditorApproveSourceButton segment={waiting} />
    </ContentEditorSourceReviewContext>
  ),
};

/** Everyone else sees why they have to wait. */
export const SourceReviewByOthers: Story = {
  render: () => <ContentEditorSourceReviewNotice segment={waiting} />,
};

/** A row that stands for several strings with the same source text. */
export const Occurrences: Story = {
  render: () => (
    <Row spacing="1u">
      <ContentEditorOccurrenceBadge count={3} />
      <ContentEditorOccurrenceBadge count={3} divergent />
    </Row>
  ),
};
