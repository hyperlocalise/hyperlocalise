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
import { expect, fn } from "storybook/test";

import { ContentEditorConflictNotice } from "./conflict-notice";
import type { ContentEditorCellNotice } from "./conflicts-store";
import { ContentEditorLiveEditingContext } from "./live-editing";
import { liveEditingFixture } from "./live-editing.fixture";
import { ContentEditorStaleFileNotice } from "./stale-file-notice";

const cell = { sourcePath: "guide.md", targetLocale: "de", segmentId: "title" };

const withNotice = (notice: ContentEditorCellNotice) => {
  const live = liveEditingFixture(notice);
  return () => (
    <ContentEditorLiveEditingContext value={live}>
      <ContentEditorConflictNotice segmentIds={["title"]} targetLocale="de" />
    </ContentEditorLiveEditingContext>
  );
};

const meta = {
  title: "Packages/Content editor/Working together/Conflicts",
  component: ContentEditorConflictNotice,
  args: { segmentIds: ["title"], targetLocale: "de" },
} satisfies Meta<typeof ContentEditorConflictNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A save was refused, because someone else saved first. */
export const SaveRefused: Story = {
  render: withNotice({
    ...cell,
    kind: "conflict",
    theirs: "Schön, dass du wieder da bist",
    changedBy: "Grace Hopper",
    approve: false,
  }),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("Grace Hopper");
  },
};

/** Someone else saved while the person is still typing. */
export const ChangedMeanwhile: Story = {
  render: withNotice({ ...cell, kind: "changed", theirs: "Schön, dass du wieder da bist" }),
};

/** A save to several identical strings was refused, because of one of them. */
export const IdenticalStrings: Story = {
  render: withNotice({
    ...cell,
    kind: "conflict",
    theirs: "Schön, dass du wieder da bist",
    isApproved: true,
    changedBy: "Grace Hopper",
    approve: false,
    copies: { changed: 2, total: 3 },
  }),
};

/** The string is gone, and with it the text the person typed, unless they copy it. */
export const StringDeleted: Story = { render: withNotice({ ...cell, kind: "deleted" }) };

/** A file edited as a whole. */
export const WholeFile: Story = {
  render: () => (
    <ContentEditorStaleFileNotice
      staleFile={{ theirsSrc: "/guide.de.md" }}
      onKeepMine={fn(() => Promise.resolve())}
      onTakeTheirs={fn()}
    />
  ),
};
