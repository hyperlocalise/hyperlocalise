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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor } from "storybook/test";

import type { ContentEditorGlossaryConcept } from "@/components/content-editor/shared/types";

import { ContentEditorGlossaryConceptCard } from "./content-editor-glossary-concept-card";
import {
  matchedGlossaryConceptFixture,
  primaryTermFallbackGlossaryConceptFixture,
  sourceOnlyGlossaryConceptFixture,
  untranslatableGlossaryConceptFixture,
} from "./content-editor-glossary-concept-card.fixture";

function ConceptCardStoryHost({
  concept,
  teamName,
}: {
  concept: ContentEditorGlossaryConcept;
  teamName?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <ContentEditorGlossaryConceptCard
      concept={concept}
      teamName={teamName}
      expanded={expanded}
      onToggle={() => setExpanded((current) => !current)}
    />
  );
}

const meta = {
  title: "CAT/Glossary Concept Card",
  component: ConceptCardStoryHost,
  parameters: {
    layout: "centered",
  },
  decorators: [
    (Story) => (
      <div className="w-full max-w-md rounded-xl border border-border bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    concept: matchedGlossaryConceptFixture,
    teamName: "Product",
  },
} satisfies Meta<typeof ConceptCardStoryHost>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MatchedConcept: Story = {
  args: {
    concept: matchedGlossaryConceptFixture,
  },
  play: async ({ canvas }) => {
    await expect((await canvas.findAllByText("Reseller")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Partner Program")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Product")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Đại lý")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Preferred")).length).toBeGreaterThan(0);
    await expect(canvas.queryByText("Untranslatable")).not.toBeInTheDocument();

    await userEvent.click(await canvas.findByRole("button", { expanded: false }));
    await expect((await canvas.findAllByText("Nhà bán lại")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Not recommended")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("en-US")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("vi-VN")).length).toBeGreaterThan(0);
    await expect(canvas.queryByText("VI-VN")).not.toBeInTheDocument();
  },
};

export const UntranslatableConcept: Story = {
  args: {
    concept: untranslatableGlossaryConceptFixture,
  },
  play: async ({ canvas }) => {
    await expect((await canvas.findAllByText("Hyperlocalise")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Untranslatable")).length).toBeGreaterThan(0);
    await expect(canvas.queryByText("Hyperlocalise FR")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Preferred")).not.toBeInTheDocument();

    await userEvent.click(await canvas.findByRole("button", { expanded: false }));
    await expect(
      await canvas.findByText("Brand name that must stay in English."),
    ).toBeInTheDocument();
    await expect(canvas.queryByText("Hyperlocalise FR")).not.toBeInTheDocument();
  },
};

export const SourceOnlyConcept: Story = {
  args: {
    concept: sourceOnlyGlossaryConceptFixture,
  },
  play: async ({ canvas }) => {
    await expect((await canvas.findAllByText("Dashboard")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Draft")).length).toBeGreaterThan(0);
    await expect(canvas.queryByText("Untranslatable")).not.toBeInTheDocument();

    await userEvent.click(await canvas.findByRole("button", { expanded: false }));
    await waitFor(async () => expect(await canvas.findAllByText("Dashboard")).toHaveLength(2));
    await expect(canvas.queryByText("Untranslatable")).not.toBeInTheDocument();
  },
};

export const PrimaryTermFallback: Story = {
  args: {
    concept: primaryTermFallbackGlossaryConceptFixture,
  },
  play: async ({ canvas }) => {
    await expect((await canvas.findAllByText("API")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Draft")).length).toBeGreaterThan(0);
  },
};
