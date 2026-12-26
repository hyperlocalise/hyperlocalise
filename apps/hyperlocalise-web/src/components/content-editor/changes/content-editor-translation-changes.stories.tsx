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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import {
  contentEditorIntelligenceFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import {
  writeContentEditorChangesBaseline,
  writeContentEditorDensity,
  writeContentEditorTrackChanges,
} from "@/components/content-editor/workspace/content-editor-density";
import { type ContentEditorDensity } from "@/packages/content-editor/browsing-strings/row-density";
import { ContentEditorWorkspaceContainer } from "@/components/content-editor/workspace/content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "@/components/content-editor/workspace/store/content-editor-guidance-store.fixture";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";

import {
  ContentEditorSavedVersionsContext,
  type ContentEditorSavedVersions,
} from "./content-editor-saved-versions-context";

const SEGMENTS: ContentEditorSegment[] = [
  {
    id: "invite",
    index: 1,
    key: "members.invite.body",
    sourceText: "Invite your team to review translations before they go live.",
    targetText: "Invitez votre équipe à relire les traductions avant leur mise en ligne.",
    sourceLocale: "en",
    targetLocale: "fr",
    status: "needs_review",
  },
  {
    id: "empty",
    index: 2,
    key: "members.empty.title",
    sourceText: "No members yet",
    targetText: "Aucun membre pour le moment",
    sourceLocale: "en",
    targetLocale: "fr",
    status: "reviewed",
  },
];

const REVISIONS: CatSegmentRevision[] = [
  {
    id: "revision-2",
    text: "Invitez votre équipe à relire les traductions avant leur mise en ligne.",
    status: "needs_review",
    provenance: "manual",
    origin: "human",
    sourceJobId: null,
    operationId: null,
    restoredFromRevisionId: null,
    isCurrent: true,
    createdAt: "2026-12-24T08:30:00.000Z",
    actor: { kind: "user", displayName: "Camille Laurent", userId: "camille" },
  },
  {
    id: "revision-1",
    text: "Invitez votre équipe à réviser les traductions avant qu'elles soient publiées.",
    status: "needs_review",
    provenance: "translation_job",
    origin: "machine",
    sourceJobId: "job-1",
    operationId: null,
    restoredFromRevisionId: null,
    isCurrent: false,
    createdAt: "2026-12-23T14:10:00.000Z",
    actor: { kind: "agent", displayName: "Hyperlocalise AI", userId: null },
  },
];

const VERSIONS: ContentEditorSavedVersions = {
  client: {
    cat: {
      segmentRevisions: async (_org: string, _project: string, segmentId: string) => ({
        revisions: segmentId === "invite" ? REVISIONS : [],
        nextCursor: null,
      }),
    },
  } as unknown as ContentEditorSavedVersions["client"],
  organizationSlug: "acme",
  projectId: "project-1",
  sourcePath: "app/members.json",
};

const ARABIC_VERSIONS: ContentEditorSavedVersions = {
  ...VERSIONS,
  client: {
    cat: {
      segmentRevisions: async () => ({
        revisions: [{ ...REVISIONS[1]!, text: "ادعُ فريقك لتقييم الترجمات قبل إطلاقها." }],
        nextCursor: null,
      }),
    },
  } as unknown as ContentEditorSavedVersions["client"],
};

function openWith(density: ContentEditorDensity) {
  markContentEditorFirstRunSeen();
  writeContentEditorDensity(density);
  writeContentEditorTrackChanges(true);
  writeContentEditorChangesBaseline("before_edits");
  return () => {
    writeContentEditorTrackChanges(false);
  };
}

const meta = {
  title: "CAT/Translation Changes",
  component: ContentEditorWorkspaceContainer,
  parameters: { layout: "fullscreen" },
  args: {
    layoutPreset: "sidebars",
    initialState: createContentEditorWorkspaceState({
      segments: SEGMENTS,
      selectedSegmentId: "invite",
      formatChecks: [],
      segmentFormatChecks: {},
      intelligence: { ...contentEditorIntelligenceFixture, translationMemoryMatches: [] },
      fileContext: {
        sourcePath: "app/members.json",
        filename: "members.json",
        targetLocale: "fr",
      },
    }),
    services: { validateFormat: mockValidateFormat },
  },
  beforeEach: () => openWith("comfortable"),
  decorators: [
    (Story, { id }) => (
      <ContentEditorSavedVersionsContext.Provider key={id} value={VERSIONS}>
        <div className="h-svh bg-background text-foreground">
          <Story />
        </div>
      </ContentEditorSavedVersionsContext.Provider>
    ),
  ],
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;

type Story = StoryObj<typeof meta>;

/** What the last person changed in a machine translation. */
export const SideBySide: Story = {
  play: async ({ canvas }) => {
    const changes = await canvas.findByRole("group", { name: "Changes in this translation" });
    await expect(await within(changes).findByText("réviser")).toBeInTheDocument();
  },
};

/** Rows keep their height in Compact: the changes open in the Activity panel. */
export const Compact: Story = {
  beforeEach: () => openWith("compact"),
  play: async ({ canvas, canvasElement }) => {
    const row = await waitFor(() => {
      const open = canvasElement.querySelector<HTMLElement>("[data-segment-row]");
      if (!open) throw new Error("The strings have not loaded.");
      return open;
    });
    const height = row.getBoundingClientRect().height;
    await userEvent.click(within(row).getByRole("button", { name: "String actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Show changes" }));
    const changes = await canvas.findByRole("group", { name: "Changes in this translation" });
    await expect(await within(changes).findByText("réviser")).toBeInTheDocument();
    await expect(row).not.toContainElement(changes);
    await expect(row.getBoundingClientRect().height).toBe(height);
  },
};

export const OneStringAtATime: Story = { args: { layoutPreset: "review" } };

/** Arabic reads from the right, and so do the marks. */
export const RightToLeft: Story = {
  args: {
    initialState: createContentEditorWorkspaceState({
      segments: [
        {
          ...SEGMENTS[0]!,
          targetLocale: "ar",
          targetText: "ادعُ فريقك لمراجعة الترجمات قبل النشر.",
        },
      ],
      selectedSegmentId: "invite",
      formatChecks: [],
      segmentFormatChecks: {},
      intelligence: { ...contentEditorIntelligenceFixture, translationMemoryMatches: [] },
      fileContext: {
        sourcePath: "app/members.json",
        filename: "members.json",
        targetLocale: "ar",
      },
    }),
  },
  decorators: [
    (Story) => (
      <ContentEditorSavedVersionsContext.Provider value={ARABIC_VERSIONS}>
        <Story />
      </ContentEditorSavedVersionsContext.Provider>
    ),
  ],
};
