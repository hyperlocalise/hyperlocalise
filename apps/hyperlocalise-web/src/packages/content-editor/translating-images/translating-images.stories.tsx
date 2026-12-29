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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { sampleAiCost } from "@/components/ui/ai-cost.fixture";
import { expect, fn } from "storybook/test";

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorMultilingualImageGallery } from "./image-gallery";
import { ContentEditorImageGenerationController } from "./image-generation-controller";
import { ContentEditorImageGenerationStore } from "./image-generation-store";
import { ContentEditorLocaleImageCard, type ContentEditorSavedImage } from "./locale-image-card";

function banner(text: string, color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="${color}"/><text x="320" y="215" font-family="sans-serif" font-size="48" fill="white" text-anchor="middle">${text}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const segment: ContentEditorSegment = {
  id: "hero",
  key: "hero.png",
  index: 1,
  sourceText: "",
  sourceAssetUrl: banner("Summer sale", "#0f766e"),
  targetText: "",
  sourceLocale: "en",
  targetLocale: "fr",
  status: "pending",
  contentKind: "image_file",
  sourcePath: "images/hero.png",
};

const images: Record<string, ContentEditorSavedImage> = {
  fr: { text: "", isApproved: true, targetAssetUrl: banner("Soldes d’été", "#1d4ed8") },
  de: { text: "", sourceOutdated: true, targetAssetUrl: banner("Sommerschluss", "#7c3aed") },
};

const generations = new ContentEditorImageGenerationStore();

const meta = {
  title: "CAT/Images in all languages",
  component: ContentEditorMultilingualImageGallery,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="h-dvh bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    config: {
      sourceLocale: "en",
      targetLocales: ["fr", "de", "ja"],
      onRegenerateImage: fn().mockResolvedValue(undefined),
      onEditImage: fn().mockResolvedValue(undefined),
    },
    segments: [segment],
    generations,
    generationController: new ContentEditorImageGenerationController(generations, () => false),
    loadImage: async () => new Blob(),
    onOpenTranslation: fn(),
    renderImage: (image) => (
      <ContentEditorLocaleImageCard
        {...image}
        saved={{
          data: images[image.locale] ?? null,
          isPending: false,
          isError: false,
          refetch: fn(),
        }}
        aiCreditExhaustedText="Your workspace has used all of its AI credit."
      />
    ),
  },
} satisfies Meta<typeof ContentEditorMultilingualImageGallery>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("img", { name: "French image" })).toBeVisible();
    await expect(canvas.getByText("Not localised yet")).toBeVisible();
  },
};

/** The French image is approved, and only a reviewer may replace it. The others can still change. */
export const ApprovedNeedsReviewer: Story = {
  args: { config: { ...meta.args.config, canReplaceApproved: false } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Ask a reviewer to change it/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /Regenerate the French image/ })).toBeNull();
    await expect(canvas.getAllByRole("button", { name: /Remove BG/ })).toHaveLength(1);
  },
};

/** A language's image couldn't be made, and the card says why. */
export const OutOfAiCredit: Story = {
  render: (args) => {
    const failed = new ContentEditorImageGenerationStore();
    const generation = failed.start("hero", "ja");
    if (generation) failed.fail(generation, { aiCreditExhausted: true });
    return <ContentEditorMultilingualImageGallery {...args} generations={failed} />;
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent("used all of its AI credit");
  },
};

export const NoImages: Story = { args: { segments: [] } };

/** Every card has its own button, so what one image costs is said once, above them. */
export const WithCost: Story = { args: { aiCost: sampleAiCost(0.21) } };
