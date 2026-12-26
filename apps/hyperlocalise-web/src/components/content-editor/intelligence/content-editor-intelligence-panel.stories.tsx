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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { ContentEditorGroupingProvider } from "@/components/content-editor/groups/content-editor-grouping-context";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";

import {
  contentEditorSegmentsFixture,
  contentEditorIntelligenceFixture,
} from "@/components/content-editor/shared/content-editor.fixture";

import { ContentEditorIntelligencePanel } from "./content-editor-intelligence-panel";

const defaultTargetText = contentEditorSegmentsFixture[1]?.targetText ?? "";

const STORY_SCREENSHOT_URL = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="#f4f4f5"/><rect x="48" y="48" width="704" height="120" rx="16" fill="#fff" stroke="#e4e4e7"/><text x="80" y="104" font-family="sans-serif" font-size="28" fill="#18181b">Dashboard</text><text x="80" y="140" font-family="sans-serif" font-size="18" fill="#71717a">3 translations need review</text></svg>',
)}`;

const meta = {
  title: "CAT/Translation Intelligence",
  component: ContentEditorIntelligencePanel,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div className="mx-auto h-[42rem] max-w-xl border-x border-border bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    intelligence: contentEditorIntelligenceFixture,
    targetText: defaultTargetText,
    isLookingUpContext: false,
    isConcordanceLoading: false,
    isVisualContextLoading: false,
    showAgentContext: false,
    showVisualContext: false,
    canEditTranslations: true,
    canLookupFreshContext: true,
    showMaxLengthEditor: true,
    onSetMaxLength: fn(),
  },
} satisfies Meta<typeof ContentEditorIntelligencePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UnicodeTable: Story = {
  args: {
    intelligence: {
      ...contentEditorIntelligenceFixture,
      glossaryConcepts: undefined,
      translationMemoryMatches: [],
    },
    onInsertCharacter: fn(),
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole("heading", { name: "Unicode table" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /^Unicode/ }));
    await expect(canvas.getByLabelText("Search unicode symbols")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Insert EURO SIGN, €, U+20AC" }));
    await expect(args.onInsertCharacter).toHaveBeenCalledWith("€");
  },
};

export const Results: Story = {
  args: {
    showVisualContext: true,
    intelligence: {
      ...contentEditorIntelligenceFixture,
      visualContext: {
        screenshots: [
          {
            id: "shot-dashboard",
            name: "Dashboard",
            imageUrl: STORY_SCREENSHOT_URL,
            width: 800,
            height: 450,
            markers: [],
          },
        ],
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Translation Intelligence" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Dashboard card", { exact: true })).toBeInTheDocument();
    await expect(
      canvas.queryByRole("region", { name: "Glossary guidance" }),
    ).not.toBeInTheDocument();
  },
};

export const NoScreenshotYet: Story = {
  args: {
    showVisualContext: true,
    canUploadVisualContext: true,
    onUploadVisualContext: fn(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /Add screenshot/ })).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    isConcordanceLoading: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Translation memory")).toBeInTheDocument();
    await expect(canvas.queryByText("Dashboard card", { exact: true })).not.toBeInTheDocument();
  },
};

export const ReadOnly: Story = {
  args: {
    canEditTranslations: false,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Dashboard card", { exact: true })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Use" })).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Set character limit" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("spinbutton", { name: "Character limit" }),
    ).not.toBeInTheDocument();
    await expect(canvas.getByText("No limit")).toBeInTheDocument();
  },
};

export const CharacterLimit: Story = {
  args: {
    intelligence: {
      ...contentEditorIntelligenceFixture,
      maxLength: 32,
    },
    targetText: "Short label",
    onSetMaxLength: fn(),
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Set character limit" }));
    const input = canvas.getByRole("textbox", { name: "Character limit" });
    await expect(input).toHaveValue("32");
    await expect(canvas.getByText("11 /")).toBeInTheDocument();

    await userEvent.clear(input);
    await userEvent.type(input, "24");
    await userEvent.tab();
    await expect(args.onSetMaxLength).toHaveBeenCalledWith(24);
  },
};

/** A match with the string's own number and tags put in, and entries that translate parts of it. */
export const MemoryPartsAndAdaptedMatch: Story = {
  args: {
    intelligence: {
      ...contentEditorIntelligenceFixture,
      translationMemoryMatches: [
        {
          id: "tm-adapted",
          sourceText: "Order <b>1027</b> has shipped to your home address",
          targetText: "La commande <b>5512</b> est partie vers votre domicile",
          originalTargetText: "La commande <b>1027</b> est partie vers votre domicile",
          matchPercent: 92,
          matchKind: "fuzzy",
          contextLabel: "Product TM",
        },
      ],
      translationMemoryFragments: [
        { id: "part-1", sourceText: "has shipped", targetText: "est partie" },
        {
          id: "part-2",
          sourceText: "your home address",
          targetText: "l’adresse de votre domicile",
          needsReview: true,
        },
      ],
    },
    onUseTmMatch: fn(),
    onInsertCharacter: fn(),
  },
  play: async ({ canvas, args }) => {
    await expect(await canvas.findByText("Numbers and tags updated")).toBeInTheDocument();
    const parts = within(canvas.getByRole("region", { name: "Parts of this string" }));
    await expect(parts.getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(
      parts.getByRole("button", { name: "Insert the translation of “has shipped”" }),
    );
    await expect(args.onInsertCharacter).toHaveBeenCalledWith("est partie");
  },
};

export const LowMatchConfirmation: Story = {
  args: {
    intelligence: {
      ...contentEditorIntelligenceFixture,
      translationMemoryMatches: [
        {
          id: "tm-low-match",
          sourceText: "Review the pending dashboard changes.",
          targetText: "Xem các thay đổi đang chờ duyệt trên bảng điều khiển.",
          matchPercent: 62,
          contextLabel: "Review queue",
        },
      ],
    },
    onUseTmMatch: fn(),
  },
  play: async ({ canvas, canvasElement, args }) => {
    // The confirmation opens in a portal, outside the story's canvas.
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Use" }));
    const dialog = await body.findByRole("alertdialog");
    await expect(within(dialog).getByText("Apply low-quality TM match?")).toBeInTheDocument();
    await expect(within(dialog).getByText(/only 62% similar/)).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Apply anyway" }));
    await expect(args.onUseTmMatch).toHaveBeenCalledWith(
      expect.objectContaining({ id: "tm-low-match", matchPercent: 62 }),
    );
  },
};

export const LockedString: Story = {
  args: {
    isTranslationLocked: true,
    onUseTmMatch: fn(),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Dashboard card", { exact: true })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Use" })).not.toBeInTheDocument();
  },
};

const mergedRowVariants: CatGroupVariant[] = [
  {
    text: "",
    isApproved: false,
    occurrences: [
      {
        id: "merged-1",
        key: "header.cta.start",
        sourcePath: "locales/en/common.json",
        isLocked: false,
        context: "Header button. Keep it short.",
        maxLength: 12,
      },
      {
        id: "merged-2",
        key: "footer.links.start",
        sourcePath: "locales/en/footer.json",
        isLocked: false,
        context: "Footer link to the onboarding guide.",
      },
    ],
  },
];

function MergedRowGrouping({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const client = {
    cat: { groupVariants: fn().mockResolvedValue({ variants: mergedRowVariants }) },
  } as unknown as GoSvcClient;
  return (
    <QueryClientProvider client={queryClient}>
      <ContentEditorGroupingProvider
        value={{
          view: "grouped",
          preference: null,
          changeView: fn(),
          client,
          organizationSlug: "acme",
          projectId: "p1",
          sourcePath: "*",
          canEdit: true,
          saveVariant: fn().mockResolvedValue(undefined),
        }}
      >
        {children}
      </ContentEditorGroupingProvider>
    </QueryClientProvider>
  );
}

export const MergedRowWithDifferentNotes: Story = {
  decorators: [
    (Story) => (
      <MergedRowGrouping>
        <Story />
      </MergedRowGrouping>
    ),
  ],
  args: {
    intelligence: {
      ...contentEditorIntelligenceFixture,
      productMeaning: "Header button. Keep it short.",
    },
    segmentId: "merged-1",
    occurrenceCount: 2,
    targetLocale: "fr-FR",
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("The 2 copies merged into this row have different context notes."),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Footer link to the onboarding guide.")).toBeInTheDocument();
    await expect(canvas.getByText("header.cta.start")).toBeInTheDocument();
    await expect(canvas.getByText("12 chars max")).toBeInTheDocument();
  },
};
