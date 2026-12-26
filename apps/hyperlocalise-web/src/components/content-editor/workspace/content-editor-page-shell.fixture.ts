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
import { createProjectFileRecord } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files.fixture";
import {
  createCatDocumentFileWorkspaceState,
  createCatDocumentMdxFileWorkspaceState,
  createCatImageFileWorkspaceState,
  createCatOfficeDocxFileWorkspaceState,
  createCatOfficeFileWorkspaceState,
  createCatOfficeXlsxFileWorkspaceState,
  createCatVideoFileWorkspaceState,
} from "@/components/content-editor/file-view/content-editor-file-view.fixture";
import {
  contentEditorIntelligenceFixture,
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
} from "@/components/content-editor/shared/content-editor.fixture";
import {
  STORY_TEAM_GLOSSARY,
  STORY_TEAM_ID,
} from "@/components/content-editor/intelligence/content-editor-glossary-concepts-msw-handlers";
import type { ContentEditorWorkspaceState } from "@/packages/strings/describing-strings/string-types";

/** A fixture file's workspace. String files open on the grid; the rest on their preview. */
export type ContentEditorPageShellWorkspaceEntry = {
  state: ContentEditorWorkspaceState;
};

export const contentEditorPageShellProductJsonPath = "product/messages.json";
export const contentEditorPageShellGuideMdxPath = "content/guide.mdx";
export const contentEditorPageShellDocxPath = "docs/product-brief.docx";
export const contentEditorPageShellXlsxPath = "sheets/localization-metrics.xlsx";

const contentEditorPageShellStringFileEntries = [
  { sourcePath: contentEditorPageShellProductJsonPath, filename: "messages.json" },
  { sourcePath: "locales/messages.po", filename: "messages.po" },
  { sourcePath: "locales/ui.yaml", filename: "ui.yaml" },
  { sourcePath: "locales/app.arb", filename: "app.arb" },
  { sourcePath: "locales/copy.xlf", filename: "copy.xlf" },
  { sourcePath: "config/messages.jsonc", filename: "messages.jsonc" },
  { sourcePath: "content/page.html", filename: "page.html" },
  { sourcePath: "ios/Localizable.strings", filename: "Localizable.strings" },
  { sourcePath: "ios/Localizable.stringsdict", filename: "Localizable.stringsdict" },
  { sourcePath: "ios/Localizable.xcstrings", filename: "Localizable.xcstrings" },
  { sourcePath: "data/export.csv", filename: "export.csv" },
  { sourcePath: "subtitles/intro.srt", filename: "intro.srt" },
  { sourcePath: "subtitles/intro.vtt", filename: "intro.vtt" },
] as const;

function createProjectFileRecordForPath(sourcePath: string, filename: string) {
  const slug = sourcePath.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
  return createProjectFileRecord({
    sourcePath,
    sourceHash: `sha256:${slug}-source`,
    filename,
    byteSize: 3_072,
    latestJob: sourcePath === contentEditorPageShellProductJsonPath ? undefined : null,
  });
}

/** Mixed project files for the CAT editor shell story file tree. */
export const contentEditorPageShellFilesFixture = [
  ...contentEditorPageShellStringFileEntries.map(({ sourcePath, filename }) =>
    createProjectFileRecordForPath(sourcePath, filename),
  ),
  createProjectFileRecord({
    sourcePath: "marketing/hero.png",
    sourceHash: "sha256:hero-source",
    filename: "hero.png",
    byteSize: 245_760,
    latestJob: null,
  }),
  createProjectFileRecord({
    sourcePath: "marketing/badge.jpeg",
    sourceHash: "sha256:badge-source",
    filename: "badge.jpeg",
    byteSize: 128_000,
    latestJob: null,
  }),
  createProjectFileRecord({
    sourcePath: "marketing/logo.webp",
    sourceHash: "sha256:logo-source",
    filename: "logo.webp",
    byteSize: 96_000,
    latestJob: null,
  }),
  createProjectFileRecord({
    sourcePath: "content/intro.md",
    sourceHash: "sha256:intro-source",
    filename: "intro.md",
    byteSize: 4_892,
    latestJob: null,
  }),
  createProjectFileRecord({
    sourcePath: contentEditorPageShellGuideMdxPath,
    sourceHash: "sha256:guide-source",
    filename: "guide.mdx",
    byteSize: 5_120,
    latestJob: null,
  }),
  createProjectFileRecord({
    sourcePath: contentEditorPageShellDocxPath,
    sourceHash: "sha256:brief-source",
    filename: "product-brief.docx",
    byteSize: 98_304,
    latestJob: null,
  }),
  createProjectFileRecord({
    sourcePath: contentEditorPageShellXlsxPath,
    sourceHash: "sha256:metrics-source",
    filename: "localization-metrics.xlsx",
    byteSize: 65_536,
    latestJob: null,
  }),
  createProjectFileRecord({
    sourcePath: "decks/quarterly-review.pptx",
    sourceHash: "sha256:deck-source",
    filename: "quarterly-review.pptx",
    byteSize: 1_048_576,
    latestJob: null,
  }),
  createProjectFileRecord({
    sourcePath: "onboarding/walkthrough.mp4",
    sourceHash: "sha256:walkthrough-source",
    filename: "walkthrough.mp4",
    byteSize: 8_388_608,
    latestJob: null,
  }),
];

export const contentEditorPageShellInitialSourcePath = contentEditorPageShellProductJsonPath;

/** A screenshot of where the open string shows, drawn inline so the story needs no server. */
export const contentEditorPageShellScreenshotUrl = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#f4f4f5"/><rect x="48" y="48" width="704" height="120" rx="16" fill="#fff" stroke="#e4e4e7"/><text x="80" y="104" font-family="sans-serif" font-size="28" fill="#18181b">Dashboard</text><text x="80" y="140" font-family="sans-serif" font-size="18" fill="#71717a">3 translations need review</text></svg>',
)}`;

/** Screenshots of the open string, as the screenshot lookup returns them. */
export const contentEditorPageShellVisualContext = {
  screenshots: [
    {
      id: "shot-dashboard",
      name: "Dashboard",
      imageUrl: contentEditorPageShellScreenshotUrl,
      width: 800,
      height: 450,
      markers: [{ left: 6, top: 10.7, width: 88, height: 26.7 }],
    },
  ],
};

function createPageShellStringWorkspaceState(
  sourcePath: string,
  filename: string,
): ContentEditorWorkspaceState {
  // The open string fills every panel: tags and a design link for Key details, a screenshot,
  // a comment and a character limit.
  return createContentEditorWorkspaceState({
    segments: contentEditorSegmentsFixture.map((segment) =>
      segment.id === "seg-02"
        ? {
            ...segment,
            maxLength: 80,
            comments: [
              {
                id: "story-comment-1",
                type: "comment" as const,
                status: null,
                text: "Keep “duyệt” here: the dashboard uses it for approvals everywhere.",
                createdAt: "2026-12-10T09:30:00.000Z",
                locale: segment.targetLocale,
                author: "Linh Tran",
                authorUserId: "user-linh",
              },
              {
                id: "story-comment-2",
                type: "comment" as const,
                status: null,
                text: "Agreed. I'll add it to the glossary so the others match.",
                createdAt: "2026-12-10T10:05:00.000Z",
                locale: segment.targetLocale,
                author: "Sam Nguyen",
                authorUserId: "user-sam",
                parentId: "story-comment-1",
              },
            ],
          }
        : segment,
    ),
    segmentIntelligence: {
      "seg-02": {
        ...contentEditorIntelligenceFixture,
        agentContext:
          "Cached repository context: this card is rendered in the dashboard overview after a project sync.",
        maxLength: 80,
        keyTags: ["dashboard", "high-impact"],
        designUrl: "https://www.figma.com/design/story/dashboard?node-id=12-34",
        visualContext: contentEditorPageShellVisualContext,
        glossaryConcepts: [
          {
            id: "concept-review",
            glossaryId: "glossary-product",
            glossaryName: "Product UI",
            glossaryUrl: "#",
            conceptUrl: "#",
            primaryTerm: "Review",
            translatable: true,
            sourceTerms: [{ id: "review-en", locale: "en", text: "Review", preferred: true }],
            targetTerms: [{ id: "review-vi", locale: "vi", text: "Duyệt", preferred: true }],
          },
        ],
      },
    },
    fileContext: {
      ...createContentEditorWorkspaceState().fileContext,
      sourcePath,
      filename,
      // The project's team keeps a glossary people here may add concepts to.
      canContributeTeamGlossary: true,
      projectTeamId: STORY_TEAM_ID,
      contributorTeams: [{ id: STORY_TEAM_ID, name: "Product", slug: "product" }],
      teamGlossaries: [STORY_TEAM_GLOSSARY],
    },
  });
}

export function createContentEditorPageShellWorkspaceBySourcePath(): Record<
  string,
  ContentEditorPageShellWorkspaceEntry
> {
  const stringWorkspaces = Object.fromEntries(
    contentEditorPageShellStringFileEntries.map(({ sourcePath, filename }) => [
      sourcePath,
      {
        state: createPageShellStringWorkspaceState(sourcePath, filename),
      },
    ]),
  );

  return {
    ...stringWorkspaces,
    "marketing/hero.png": {
      state: createCatImageFileWorkspaceState(),
    },
    "marketing/badge.jpeg": {
      state: createCatImageFileWorkspaceState({
        key: "marketing/badge.jpeg",
        sourceText: "marketing/badge.jpeg",
        sourcePath: "marketing/badge.jpeg",
      }),
    },
    "marketing/logo.webp": {
      state: createCatImageFileWorkspaceState({
        key: "marketing/logo.webp",
        sourceText: "marketing/logo.webp",
        sourcePath: "marketing/logo.webp",
      }),
    },
    "content/intro.md": {
      state: createCatDocumentFileWorkspaceState(),
    },
    [contentEditorPageShellGuideMdxPath]: {
      state: createCatDocumentMdxFileWorkspaceState(),
    },
    [contentEditorPageShellDocxPath]: {
      state: createCatOfficeDocxFileWorkspaceState(),
    },
    [contentEditorPageShellXlsxPath]: {
      state: createCatOfficeXlsxFileWorkspaceState(),
    },
    "decks/quarterly-review.pptx": {
      state: createCatOfficeFileWorkspaceState(),
    },
    "onboarding/walkthrough.mp4": {
      state: createCatVideoFileWorkspaceState(),
    },
  };
}

export const contentEditorPageShellTreeSamplePaths = [
  ...contentEditorPageShellStringFileEntries.map(({ sourcePath }) => sourcePath),
  "marketing/hero.png",
  "marketing/badge.jpeg",
  "marketing/logo.webp",
  "content/intro.md",
  contentEditorPageShellGuideMdxPath,
  contentEditorPageShellDocxPath,
  contentEditorPageShellXlsxPath,
  "decks/quarterly-review.pptx",
  "onboarding/walkthrough.mp4",
] as const;
