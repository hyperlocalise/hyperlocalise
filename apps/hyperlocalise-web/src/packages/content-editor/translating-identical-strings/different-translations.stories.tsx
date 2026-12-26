/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import type {
  ContentEditorSegment,
  ContentEditorSegmentIntelligence,
} from "@/packages/strings/describing-strings/string-types";

import {
  ContentEditorDifferentTranslationsBadge,
  ContentEditorDifferentTranslationsCell,
  ContentEditorGroupVariantList,
  ContentEditorGroupVariantsLoadFailed,
  ContentEditorGroupVariantsSkeleton,
} from "./different-translations";
import type { CopiesTranslation } from "./string-copies";

const segment = {
  id: "k1",
  key: "nav.join",
  sourceText: "Join the club",
  targetLocale: "fr-FR",
  occurrenceCount: 3,
  divergentLocales: ["fr-FR"],
} as ContentEditorSegment;

const occurrence = (id: string, key: string, isLocked = false) => ({
  id,
  key,
  sourcePath: "locales/en/common.json",
  isLocked,
});

const variants: CopiesTranslation[] = [
  {
    text: "Rejoignez le club",
    isApproved: true,
    occurrences: [occurrence("k1", "nav.join")],
  },
  {
    text: "",
    isApproved: false,
    occurrences: [occurrence("k2", "footer.join"), occurrence("k3", "pricing.cta.join")],
  },
];

const suggesting = (aiSuggestion: string) => ({
  intelligence: { aiSuggestion } as ContentEditorSegmentIntelligence,
  isLoading: false,
  onGenerateAiRecommendation: fn(),
});

const meta = {
  title: "CAT/Group variants",
  component: ContentEditorGroupVariantList,
  args: {
    segment,
    locale: "fr-FR",
    projectId: "p1",
    variants,
    canEdit: true,
    saveVariant: fn(async () => {}),
    attempt: fn(),
    ai: suggesting(""),
  },
  decorators: [
    (Story, { args }) => (
      <Box maxWidth="step" padding="2u" data-density={args.compact ? "compact" : undefined}>
        <Story />
      </Box>
    ),
  ],
  parameters: { controls: { exclude: ["segment", "variants", "ai"] } },
} satisfies Meta<typeof ContentEditorGroupVariantList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("2 different translations")).toBeInTheDocument();
    await expect(canvas.queryByRole("complementary")).toBeNull();
  },
};

export const WithAiSuggestion: Story = {
  args: { ai: suggesting("Rejoignez le club") },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const recommendation = await canvas.findByRole("complementary", { name: "AI recommendation" });
    await userEvent.click(within(recommendation).getByRole("button", { name: "Apply to all" }));
    await expect(args.saveVariant).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Rejoignez le club", approve: false }),
    );
  },
};

export const Compact: Story = {
  args: { compact: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("2 different translations")).toBeInTheDocument();
    await expect(canvas.getByText("footer.join, pricing.cta.join")).toBeInTheDocument();
  },
};

export const LockedCopies: Story = {
  args: {
    variants: [
      { ...variants[0]!, occurrences: [occurrence("k1", "nav.join", true)] },
      variants[1]!,
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Locked")).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Apply to all" })).toHaveLength(1);
  },
};

export const SaveFails: Story = {
  args: {
    saveVariant: fn(async () => {
      throw new Error("Couldn't save the translation.");
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click((await canvas.findAllByRole("button", { name: "Apply to all" }))[0]!);
    await expect(await canvas.findByText("Couldn't save the translation.")).toBeInTheDocument();
  },
};

export const LoadingTranslations: Story = {
  render: () => <ContentEditorGroupVariantsSkeleton />,
};

export const LoadFailed: Story = {
  render: () => <ContentEditorGroupVariantsLoadFailed onRetry={fn()} />,
};

export const Badge: Story = {
  render: () => <ContentEditorDifferentTranslationsBadge />,
};

export const CellOfAllLanguages: Story = {
  render: (args) => (
    <ContentEditorDifferentTranslationsCell active onActivate={fn()} onClose={fn()}>
      <ContentEditorGroupVariantList {...args} ai={undefined} />
    </ContentEditorDifferentTranslationsCell>
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const heading = await page.findByText("2 different translations");
    await waitFor(() => expect(heading).toBeVisible());
  },
};
