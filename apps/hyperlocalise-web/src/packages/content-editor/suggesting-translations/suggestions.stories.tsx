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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { sampleAiCost } from "@/components/ui/ai-cost.fixture";
import { Box } from "@/components/ui/layout/box";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { SmallAiCostsContext } from "@/packages/ai/pricing-small-actions/small-ai-costs";
import type { ContentEditorSegmentIntelligence } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorEditorAiRecommendation } from "./ai-recommendation";
import { GenerateAiSuggestionButton } from "./row-ai-suggestion";
import { ContentEditorSideBySideTmSuggestion } from "./row-memory-suggestion";
import { StringSuggestionButton, StringSuggestionCard } from "./string-suggestion";
import type { StringSuggestion } from "./use-string-suggestion";

const EMPTY: ContentEditorSegmentIntelligence = { glossaryTerms: [] };
const SUGGESTED: ContentEditorSegmentIntelligence = {
  glossaryTerms: [],
  aiSuggestion: "Möchten Sie diesen Arbeitsbereich dauerhaft löschen?",
  aiReasoning: "Uses the approved term for workspace and the formal address.",
};
const UPGRADE = (
  <Button size="xs" variant="outline">
    Upgrade
  </Button>
);

const meta = {
  title: "CAT/Translation Suggestions",
  decorators: [
    (Story) => (
      <Box padding="3u">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Panel: Story = {
  render: () => (
    <ContentEditorEditorAiRecommendation
      intelligence={SUGGESTED}
      onUseAiSuggestion={fn()}
      isLoading={false}
      onGenerateAiRecommendation={fn()}
    />
  ),
};

export const PanelBeforeAsking: Story = {
  render: () => (
    <ContentEditorEditorAiRecommendation
      intelligence={EMPTY}
      isLoading={false}
      onGenerateAiRecommendation={fn()}
    />
  ),
};

export const PanelFailed: Story = {
  render: () => (
    <ContentEditorEditorAiRecommendation
      intelligence={EMPTY}
      error="The model did not answer in time."
      isLoading={false}
      onGenerateAiRecommendation={fn()}
    />
  ),
};

export const PlanWithoutAi: Story = {
  render: () => (
    <Rows spacing="2u">
      <ContentEditorEditorAiRecommendation
        intelligence={EMPTY}
        isLoading={false}
        onGenerateAiRecommendation={fn()}
        upgradeButton={UPGRADE}
      />
    </Rows>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("button", { name: "Upgrade" })).toHaveLength(1);
    await expect(canvas.getAllByRole("button")).toHaveLength(1);
  },
};

const ASKED: StringSuggestion = {
  text: "",
  reason: "",
  matchCount: 3,
  termCount: 1,
  segment: {
    targetText: "Diesen Arbeitsbereich für immer löschen?",
    targetLocale: "de-DE",
    maxLength: 80,
  },
  isUsed: false,
  isOpen: true,
  cost: sampleAiCost(0.004),
  ask: fn(),
  use: fn(),
  close: fn(),
  show: fn(),
};
const READY: StringSuggestion = {
  ...ASKED,
  text: "Diesen Arbeitsbereich dauerhaft löschen?",
  reason: "“Dauerhaft” is the approved term for “permanently”.",
};

/** What one string shows from asking to using, as it stands in a Comfortable row. */
export const StringSteps: Story = {
  render: () => (
    <Rows spacing="2u">
      {[
        {
          ...ASKED,
          wait: { step: "lookingUp" as const, hasLookedUp: false, startedAt: Date.now() },
        },
        {
          ...ASKED,
          wait: { step: "writing" as const, hasLookedUp: true, startedAt: Date.now() - 12_000 },
        },
        READY,
        { ...READY, segment: { ...READY.segment, targetText: READY.text }, isUsed: true },
        { ...ASKED, failure: { message: "The model did not answer in time." } },
        { ...ASKED, cost: sampleAiCost(0.004, 0) },
      ].map((suggestion, index) => (
        <Row key={index} spacing="1u" alignY="start">
          <StringSuggestionButton suggestion={suggestion} size="icon-sm" />
          <Box width="full" maxWidth="form">
            <StringSuggestionCard suggestion={suggestion} placement="inline" />
          </Box>
        </Row>
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    const [lookingUp, writing, ready, same, failed, noCredit] = canvas.getAllByRole("group", {
      name: "AI suggestion",
    }) as HTMLElement[];
    await expect(lookingUp).toHaveTextContent("Checking TM and glossary");
    await expect(writing).toHaveTextContent("Checked TM and glossary: 3 matches, 1 term");
    await expect(writing).toHaveTextContent("Writing the German (Germany) translation");
    await expect(writing).toHaveTextContent("Taking longer than usual");
    await expect(ready).toHaveTextContent("compared with yours");
    await expect(within(ready!).getByRole("button", { name: /^Replace mine/ })).toBeVisible();
    await expect(same).toHaveTextContent("same as your translation");
    await expect(within(same!).queryByRole("button", { name: /^Replace/ })).toBeNull();
    await expect(within(failed!).getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(noCredit).toHaveTextContent("No AI credit left until Jan 1");
    await expect(within(noCredit!).queryByRole("button", { name: "Regenerate" })).toBeNull();
  },
};

export const RowStates: Story = {
  render: () => (
    <Rows spacing="2u">
      <GenerateAiSuggestionButton onClick={fn()} />
      <ContentEditorSideBySideTmSuggestion
        match={{
          id: "tm-1",
          sourceText: "Delete this workspace permanently?",
          targetText: "Diesen Arbeitsbereich endgültig löschen?",
          matchPercent: 100,
          needsReview: true,
        }}
        onUse={fn()}
      />
    </Rows>
  ),
};

/** The exact match says something else than the translation. */
export const RowMatchDiffers: Story = {
  render: () => (
    <ContentEditorSideBySideTmSuggestion
      locale="de-DE"
      match={{
        id: "tm-1",
        sourceText: "Delete this workspace permanently?",
        targetText: "Diesen Arbeitsbereich endgültig löschen?",
        matchPercent: 100,
      }}
      differentTranslation="Diesen Arbeitsbereich dauerhaft löschen?"
      onUse={fn()}
    />
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByText("Differs")).toBeVisible();
    await expect(canvasElement.querySelector("mark")).toHaveTextContent("endgültig");
  },
};

/** What one suggestion costs is in the tooltip: a price beside every button would be noise. */
export const CostOfASuggestion: Story = {
  render: () => (
    <SmallAiCostsContext value={{ suggestion: sampleAiCost(0.004) }}>
      <GenerateAiSuggestionButton onClick={fn()} />
    </SmallAiCostsContext>
  ),
  play: async ({ canvas }) => {
    await userEvent.hover(canvas.getByRole("button", { name: "Generate AI suggestion" }));
    await waitFor(() =>
      expect(screen.getByRole("tooltip")).toHaveTextContent("Uses under $0.01 of AI credit"),
    );
  },
};

/** The workspace has used its AI credit, so the buttons are off and say until when. */
export const NoAiCreditLeft: Story = {
  render: () => (
    <SmallAiCostsContext value={{ suggestion: sampleAiCost(0.004, 0) }}>
      <Rows spacing="2u">
        <ContentEditorEditorAiRecommendation
          intelligence={EMPTY}
          isLoading={false}
          onGenerateAiRecommendation={fn()}
        />
        <GenerateAiSuggestionButton onClick={fn()} />
      </Rows>
    </SmallAiCostsContext>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Get suggestion" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Generate AI suggestion" })).toBeDisabled();
    await expect(canvas.getAllByText(/No AI credit left until Jan 1/)).toHaveLength(2);
  },
};
