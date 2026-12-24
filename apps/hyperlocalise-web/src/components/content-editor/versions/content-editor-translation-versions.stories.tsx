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
import { expect, userEvent, within } from "storybook/test";

import {
  contentEditorIntelligenceFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import {
  writeContentEditorChangesBaseline,
  writeContentEditorDensity,
  writeContentEditorTrackChanges,
  type ContentEditorDensity,
} from "@/components/content-editor/workspace/content-editor-density";
import { ContentEditorWorkspaceContainer } from "@/components/content-editor/workspace/content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "@/components/content-editor/workspace/store/content-editor-guidance-store.fixture";
import type { CatAlternative } from "@/lib/go-svc/go-svc-cat-alternatives.types";
import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";

import {
  ContentEditorTranslationVersionsContext,
  type ContentEditorTranslationVersions,
} from "./content-editor-translation-versions-context";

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

const ALTERNATIVES: CatAlternative[] = [
  {
    id: "alternative-1",
    text: "Faites relire les traductions par votre équipe avant leur publication.",
    createdAt: "2026-12-24T08:10:00.000Z",
    author: { displayName: "Camille Laurent", userId: "camille" },
    canDelete: true,
  },
  {
    id: "alternative-2",
    text: "Votre équipe peut relire les traductions avant leur mise en ligne.",
    createdAt: "2026-12-24T08:20:00.000Z",
    author: { displayName: "Noah Petit", userId: "noah" },
    canDelete: false,
  },
];

/** Versions and alternatives of the first string, kept in memory like the server does. */
function sampleVersions(): ContentEditorTranslationVersions {
  let kept = ALTERNATIVES;
  const cat = {
    segmentRevisions: async (_org: string, _project: string, segmentId: string) => ({
      revisions: segmentId === "invite" ? REVISIONS : [],
      nextCursor: null,
    }),
    alternatives: async (_org: string, _project: string, segmentId: string) => ({
      alternatives: segmentId === "invite" ? kept : [],
    }),
    addAlternative: async (
      _org: string,
      _project: string,
      _segmentId: string,
      { text }: { text: string },
    ) => {
      const alternative: CatAlternative = {
        id: `alternative-${kept.length + 1}`,
        text,
        createdAt: "2026-12-24T09:00:00.000Z",
        author: { displayName: "You", userId: "you" },
        canDelete: true,
      };
      kept = [...kept, alternative];
      return { alternative };
    },
    deleteAlternative: async (_org: string, _project: string, _segmentId: string, id: string) => {
      kept = kept.filter((alternative) => alternative.id !== id);
      return { deleted: true as const };
    },
  };
  return {
    client: { cat } as unknown as ContentEditorTranslationVersions["client"],
    organizationSlug: "acme",
    projectId: "project-1",
    sourcePath: "app/members.json",
    canEdit: true,
  };
}

const ARABIC_VERSIONS: ContentEditorTranslationVersions = {
  ...sampleVersions(),
  client: {
    cat: {
      segmentRevisions: async () => ({
        revisions: [{ ...REVISIONS[1]!, text: "ادعُ فريقك لتقييم الترجمات قبل إطلاقها." }],
        nextCursor: null,
      }),
      alternatives: async () => ({ alternatives: [] }),
    },
  } as unknown as ContentEditorTranslationVersions["client"],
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
  title: "CAT/Translation Versions",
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
      <ContentEditorTranslationVersionsContext.Provider key={id} value={sampleVersions()}>
        <div className="h-svh bg-background text-foreground">
          <Story />
        </div>
      </ContentEditorTranslationVersionsContext.Provider>
    ),
  ],
} satisfies Meta<typeof ContentEditorWorkspaceContainer>;

export default meta;

type Story = StoryObj<typeof meta>;

/** What the last person changed, and two other translations to pick from. */
export const SideBySide: Story = {
  play: async ({ canvas }) => {
    const changes = await canvas.findByRole("group", { name: "Changes in this translation" });
    await expect(await within(changes).findByText("réviser")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Use alternative 1" }));
    // The text it replaced is kept, so nothing is lost by trying another one.
    await expect(await canvas.findByRole("button", { name: "Use alternative 3" })).toBeEnabled();
    await expect(canvas.getByText("In use")).toBeInTheDocument();
  },
};

export const Compact: Story = { beforeEach: () => openWith("compact") };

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
      <ContentEditorTranslationVersionsContext.Provider value={ARABIC_VERSIONS}>
        <Story />
      </ContentEditorTranslationVersionsContext.Provider>
    ),
  ],
};
