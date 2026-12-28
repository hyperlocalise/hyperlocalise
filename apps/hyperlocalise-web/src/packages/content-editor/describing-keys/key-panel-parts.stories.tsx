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
import { TagIcon } from "@phosphor-icons/react";
import { useState, type ComponentProps } from "react";
import { expect, fn, userEvent } from "storybook/test";

import { sampleAiCost } from "@/components/ui/ai-cost.fixture";
import { SmallAiCostsContext } from "@/packages/ai/pricing-small-actions/small-ai-costs";
import { ContentEditorAgentContext } from "./agent-context";
import {
  ContentEditorDetailsCompactRow,
  ContentEditorDetailsJumpChips,
  ContentEditorDetailsSection,
  ContentEditorDetailsSectionsProvider,
} from "./details-sections";
import {
  ContentEditorFindContextButton,
  ContentEditorRepositoryMissingContext,
} from "./find-context-button";
import { ContentEditorKeyContextEditor } from "./key-context-editor";
import { ContentEditorKeyDetailsEditingContext } from "./key-details";
import { splitAgentContext } from "./split-agent-context";
import { ContentEditorStringQuestionsSection, type StringQuestion } from "./string-questions";

const meta = {
  title: "Content Editor/Key panel parts",
  decorators: [
    (Story) => (
      <div className="w-77 bg-canvas p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Sections: Story = {
  render: () => (
    <ContentEditorDetailsSectionsProvider resetKey="key-1">
      <div className="space-y-3">
        <ContentEditorDetailsJumpChips
          chips={[
            { id: "tm", label: "Matches", count: 3 },
            { id: "key", label: "Key details" },
            { id: "visual", label: "Screenshots" },
          ]}
        />
        <ContentEditorDetailsSection sectionId="key" title="Key details" icon={TagIcon}>
          What a translator needs to know
        </ContentEditorDetailsSection>
        <ContentEditorDetailsCompactRow sectionId="visual" title="Screenshots">
          None
        </ContentEditorDetailsCompactRow>
      </div>
    </ContentEditorDetailsSectionsProvider>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Collapse Key details" }));
    await expect(canvas.queryByText("What a translator needs to know")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Key details" }));
    await expect(canvas.getByText("What a translator needs to know")).toBeInTheDocument();
  },
};

const ANSWER = [
  "**What it is:** The label of the main button on the payment step.",
  "**Where/how it shows:** In the footer of the checkout page.",
  "**Translation guidance:** Use a verb. The customer is charged as soon as they press it.",
].join("\n\n");

const findContext = (
  <ContentEditorFindContextButton
    isRefreshMode={false}
    canTriggerFindContext
    onFindContext={fn()}
    size="xs"
  />
);

export const ContextNotSearched: Story = {
  render: () => <ContentEditorAgentContext intelligence={{}} action={findContext} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /Find context/ })).toBeEnabled();
  },
};

/** The project has no code repository, so there is nothing to search. */
export const NoRepository: Story = {
  render: () => (
    <ContentEditorRepositoryMissingContext value>
      <ContentEditorFindContextButton
        isRefreshMode={false}
        canLookupFreshContext={false}
        onFindContext={fn()}
      />
    </ContentEditorRepositoryMissingContext>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /Find context/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

/** The lookup uses AI, and the workspace has no AI credit left. */
export const NoAiCreditForContext: Story = {
  render: () => (
    <SmallAiCostsContext value={{ context: sampleAiCost(0.03, 0) }}>
      {findContext}
    </SmallAiCostsContext>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /Find context/ })).toBeDisabled();
    await expect(canvas.getByText(/No AI credit left until Jan 1(, 2027)?\./)).toBeInTheDocument();
  },
};

export const ContextFound: Story = {
  render: () => (
    <ContentEditorAgentContext
      intelligence={{ agentContext: ANSWER }}
      answer={splitAgentContext(ANSWER)}
    />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Use a verb/)).toBeInTheDocument();
  },
};

export const Note: Story = {
  render: () => (
    <ContentEditorKeyDetailsEditingContext
      value={{
        isSaving: false,
        canEditSegment: () => true,
        onSetTags: async () => undefined,
        onSetDesignUrl: async () => undefined,
        onSetContext: async () => undefined,
      }}
    >
      <ContentEditorKeyContextEditor
        segmentId="key-1"
        context="The button that pays for the order."
        title={<h3>Context</h3>}
      >
        The button that pays for the order.
      </ContentEditorKeyContextEditor>
    </ContentEditorKeyDetailsEditingContext>
  ),
};

const ANSWERED: StringQuestion = {
  id: "question-1",
  identifier: "WEB-12",
  text: "Is this a verb or a noun?",
  status: "open",
  createdAt: "2026-06-01T09:00:00Z",
  answers: [
    {
      id: "answer-1",
      author: "Mai Tran",
      fromAgent: false,
      text: "A verb: it is a button.",
      createdAt: "2026-06-01T10:00:00Z",
    },
  ],
};

function QuestionsHost({
  onAsk,
}: Pick<ComponentProps<typeof ContentEditorStringQuestionsSection>, "onAsk">) {
  const [questions, setQuestions] = useState([ANSWERED]);
  return (
    <ContentEditorStringQuestionsSection
      questions={questions}
      canAsk
      onReload={fn()}
      onAsk={async (text) => {
        await onAsk(text);
        setQuestions((current) => [
          { ...ANSWERED, id: "question-2", identifier: "WEB-13", text, answers: [] },
          ...current,
        ]);
      }}
    />
  );
}

export const Questions: Story = {
  render: () => <QuestionsHost onAsk={async () => undefined} />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "New query" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Your query" }), "Who sees this?");
    await userEvent.click(canvas.getByRole("button", { name: "Create query" }));
    await expect(await canvas.findByText("Who sees this?")).toBeInTheDocument();
    await expect(canvas.queryByRole("textbox", { name: "Your query" })).not.toBeInTheDocument();
  },
};

/** What was typed stays, with the reason under it. */
export const QuestionNotSent: Story = {
  render: () => (
    <QuestionsHost
      onAsk={async () => {
        throw new Error("offline");
      }}
    />
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "New query" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Your query" }), "Who sees this?");
    await userEvent.click(canvas.getByRole("button", { name: "Create query" }));
    await expect(await canvas.findByRole("alert")).toBeInTheDocument();
    await expect(canvas.getByRole("textbox", { name: "Your query" })).toHaveValue("Who sees this?");
  },
};

export const QuestionsNotLoaded: Story = {
  render: () => (
    <ContentEditorStringQuestionsSection
      questions={[]}
      canAsk={false}
      isLoadFailed
      onReload={fn()}
      onAsk={async () => undefined}
    />
  ),
};
