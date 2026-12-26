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
import { create } from "@bufbuild/protobuf";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";

import {
  contentEditorIntelligenceFixture,
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import { Box } from "@/components/ui/layout/box";
import { ScopeSchema } from "@/lib/harmonia/gen/harmonia/v1/subscribe_pb";
import { pendingEdit } from "@/lib/harmonia/replica";
import type { ContentEditorCellNotice } from "@/packages/content-editor/working-together/conflicts-store";
import { ContentEditorPresenceStore } from "@/packages/content-editor/working-together/presence-store";

import { ContentEditorEditsStore } from "../project-file/live-sync/content-editor-edits-store";
import type { ContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync";
import { ContentEditorLiveSyncProvider } from "../project-file/live-sync/content-editor-live-sync-context";
import { writeContentEditorDensity } from "./content-editor-density";
import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";

const MINE = "Thẻ bảng điều khiển hiển thị số đánh giá còn cần duyệt.";
const THEIRS = "Thẻ trên bảng điều khiển hiển thị số lượng đánh giá còn cần phê duyệt.";
const NEW_SOURCE = "Dashboard card showing how many translations still need approval.";
const cell = {
  sourcePath: "app/dashboard/index.tsx",
  targetLocale: "vi",
  segmentId: "seg-02",
} as const;
const linh = { userId: "linh", userName: "Linh Tran" };

/** The Compact editor, with Linh in the same file and unsaved text in the second string. */
function scene({
  notice,
  isWriting = false,
  hasNewSource = false,
  copies,
  selected = cell.segmentId,
  keptHere = [],
}: {
  notice?: ContentEditorCellNotice;
  isWriting?: boolean;
  hasNewSource?: boolean;
  copies?: number;
  selected?: string;
  /** Strings that were saved while nothing gets through. */
  keptHere?: readonly string[];
}): Pick<Story, "args" | "decorators"> {
  const old = contentEditorSegmentsFixture.find((segment) => segment.id === cell.segmentId)!;
  let sourceText = old.sourceText;
  const presence = new ContentEditorPresenceStore();
  presence.setPeers("file", cell.targetLocale, [
    { ...linh, keyId: isWriting ? cell.segmentId : "seg-05", editing: isWriting },
  ]);
  const edits = new ContentEditorEditsStore(() => Promise.resolve());
  if (keptHere.length > 0) {
    edits.update({
      connection: "offline",
      rejected: [],
      pending: keptHere.map((keyId) =>
        pendingEdit(create(ScopeSchema), {
          case: "saveTranslation",
          value: { keyId, locale: cell.targetLocale, text: MINE },
        }),
      ),
    });
  }
  const { conflicts } = edits;
  conflicts.setDrafts({
    isDirty: () => true,
    subscribe: () => () => undefined,
    unsavedText: () => MINE,
    sourceText: () => sourceText,
  });
  conflicts.typedOver.follow([cell]);
  if (hasNewSource) sourceText = NEW_SOURCE;
  if (notice) conflicts.show(notice);
  const nothing = () => undefined;
  const live = {
    presence,
    edits,
    newStrings: { isWaiting: false },
    focusString: nothing,
    leaveString: nothing,
    showLocales: nothing,
    attachDrafts: () => nothing,
    attachSaveCheck: () => nothing,
    configure: nothing,
    keepMine: fn(() => Promise.resolve(true)),
    takeTheirs: fn(),
    keepOverSource: fn(() => Promise.resolve(true)),
  } as unknown as ContentEditorLiveSync;
  const segments = contentEditorSegmentsFixture.map((segment) =>
    segment.id === cell.segmentId
      ? { ...segment, targetText: MINE, sourceText, occurrenceCount: copies }
      : segment,
  );
  return {
    args: {
      layoutPreset: "sidebars",
      initialState: createContentEditorWorkspaceState({
        segments,
        selectedSegmentId: selected,
        segmentIntelligence: { [selected]: contentEditorIntelligenceFixture },
      }),
      review: { onApprove: fn(), onSaveDraft: fn() },
      services: { validateFormat: mockValidateFormat },
    },
    decorators: [
      (Story) => (
        <ContentEditorLiveSyncProvider value={live}>
          <Story />
        </ContentEditorLiveSyncProvider>
      ),
    ],
  };
}

const meta = {
  title: "CAT/Two People On One String",
  component: ContentEditorWorkspaceContainer,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <Box display="flex" flexDirection="column" height="full" minHeight="screen">
        <Story />
      </Box>
    ),
  ],
  beforeEach: () => {
    markContentEditorFirstRunSeen();
    writeContentEditorDensity("compact");
  },
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;
type Story = StoryObj<typeof ContentEditorWorkspaceContainer>;

const refused = {
  ...cell,
  kind: "conflict",
  theirs: THEIRS,
  changedBy: linh.userName,
  approve: false,
} as const;

/** Someone else is typing in the string this person has open. */
export const BothWriting: Story = {
  ...scene({ isWriting: true }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Linh Tran is writing here too/)).toBeVisible();
  },
};

/** Someone else saved while this person was typing. Nothing is lost yet. */
export const SavedWhileTyping: Story = {
  ...scene({ notice: { ...cell, kind: "changed", theirs: THEIRS } }),
};

/** The save was refused, because someone else saved first. */
export const SaveRefused: Story = {
  ...scene({ notice: refused }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Keep mine" })).toBeVisible();
    await expect(canvas.getByText(/Linh Tran saved this string first/)).toBeVisible();
  },
};

/** The source changed under unsaved text. What changed is marked in the source cell. */
export const SourceChanged: Story = {
  ...scene({ hasNewSource: true }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "My text still fits" })).toBeVisible();
  },
};

/** One row stands for three strings, and someone else approved two of them. */
export const IdenticalStrings: Story = {
  ...scene({
    copies: 3,
    notice: {
      ...refused,
      isApproved: true,
      copies: { changed: 2, total: 3 },
      seenTexts: [THEIRS],
    },
  }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Keep mine for all 3" })).toBeVisible();
  },
};

/** A row that was left with a choice open says so. */
export const ClosedRow: Story = {
  ...scene({ notice: refused, selected: "seg-04" }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Choose a text")).toBeVisible();
  },
};

/** The same for a source that changed. */
export const ClosedRowSourceChanged: Story = {
  ...scene({ hasNewSource: true, selected: "seg-04" }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Source changed")).toBeVisible();
  },
};

/** Without a connection, a cloud marks the strings whose edits wait in this browser. */
export const KeptInThisBrowser: Story = {
  ...scene({ keptHere: ["seg-01", "seg-04"], selected: "seg-03" }),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findAllByText("Kept in this browser until the connection is back"),
    ).toHaveLength(2);
  },
};
