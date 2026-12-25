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
import { ContentEditorWorkspaceDetailsSections } from "@/components/content-editor/intelligence/content-editor-workspace-details-sections";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { contentEditorIntelligenceFixture } from "@/components/content-editor/shared/content-editor.fixture";

import type { CatSegmentQuestion } from "@/lib/go-svc/go-svc-cat-questions.types";

import { ContentEditorDetailsKeySection } from "./content-editor-details-section-views";
import { ContentEditorRepositoryMissingContext } from "@/packages/content-editor/describing-keys/find-context-button";
import { ContentEditorKeyDetailsEditingContext } from "@/packages/content-editor/describing-keys/key-details";
import {
  ContentEditorStringQuestionsContext,
  type ContentEditorStringQuestions,
} from "./content-editor-string-questions-context";

const editing = {
  isSaving: false,
  canEditSegment: () => true,
  onSetTags: fn().mockResolvedValue(undefined),
  onSetDesignUrl: fn().mockResolvedValue(undefined),
  onSetContext: fn().mockResolvedValue(undefined),
};

const FILE_CONTEXT = "Button on the last step of checkout. Keep it under 20 characters.";

const AGENT_CONTEXT = [
  "**What it is:** The label of the main button on the payment step.",
  "**Where/how it shows:** In the footer of the checkout page, beside the order total. It is disabled until a card is entered.",
  "**Translation guidance:** Use a verb. The customer is charged as soon as they press it, so avoid words that mean “continue”.",
].join("\n\n");

const FILLED = {
  ...contentEditorIntelligenceFixture,
  productMeaning: FILE_CONTEXT,
  agentContext: undefined,
  intent: undefined,
  locationBreadcrumb: undefined,
  componentName: undefined,
  filePath: undefined,
  keyTags: ["checkout", "release-7"],
  designUrl: "https://www.figma.com/design/AbC123/Checkout-v3?node-id=12-34",
  maxLength: 20,
};

const meta = {
  title: "CAT/Translation Intelligence/Key section",
  component: ContentEditorDetailsKeySection,
  decorators: [
    (Story) => (
      <ContentEditorKeyDetailsEditingContext.Provider value={editing}>
        <ContentEditorWorkspaceDetailsSections resetKey="key-1" standalone>
          <div className="w-77 bg-canvas p-4 text-foreground">
            <Story />
          </div>
        </ContentEditorWorkspaceDetailsSections>
      </ContentEditorKeyDetailsEditingContext.Provider>
    ),
  ],
  args: {
    segmentId: "key-1",
    intelligence: FILLED,
    targetText: "Thanh toán ngay",
    showMaxLengthEditor: true,
    onSetMaxLength: fn(),
    showFindContextButton: true,
    canLookupFreshContext: true,
    canTriggerFindContext: true,
    onFindContext: fn(),
    onRefreshContext: fn(),
  },
} satisfies Meta<typeof ContentEditorDetailsKeySection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotSearched: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Find context/ }));
    await expect(args.onFindContext).toHaveBeenCalled();
  },
};

/** The project has no code repository, so the button says what to connect. */
export const NoRepository: Story = {
  args: { canLookupFreshContext: false, canTriggerFindContext: false },
  decorators: [
    (Story) => (
      <ContentEditorRepositoryMissingContext value>
        <Story />
      </ContentEditorRepositoryMissingContext>
    ),
  ],
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: /Find context/ });
    await userEvent.hover(button);
    const reason = await screen.findByText(/has no code repository/);
    await waitFor(() => expect(reason).toBeVisible());
    await expect(button).toHaveAttribute("aria-disabled", "true");
  },
};

export const Searching: Story = {
  args: { isLookingUpContext: true, canTriggerFindContext: false, showAgentContext: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("progressbar", { name: /Searching/ })).toBeInTheDocument();
  },
};

export const Found: Story = {
  args: {
    showAgentContext: true,
    intelligence: {
      ...FILLED,
      agentContext: AGENT_CONTEXT,
      componentName: "CheckoutFooter",
      filePath: "apps/web/src/checkout/checkout-footer.tsx",
    },
  },
};

export const NothingFound: Story = {
  args: { showAgentContext: true, intelligence: { ...FILLED, agentContext: null } },
};

export const Failed: Story = {
  args: {
    showAgentContext: true,
    contextLookupError: "The connected repository could not be opened.",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Search failed")).toBeInTheDocument();
    await expect(canvas.queryByText("No context found")).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeEnabled();
  },
};

export const SearchingAgain: Story = {
  args: { ...Found.args, isLookingUpContext: true, canTriggerFindContext: false },
};

export const ReadOnly: Story = {
  args: { ...Found.args, onSetMaxLength: undefined },
  decorators: [
    (Story) => (
      <ContentEditorKeyDetailsEditingContext.Provider value={null}>
        <Story />
      </ContentEditorKeyDetailsEditingContext.Provider>
    ),
  ],
};

export const Empty: Story = {
  args: {
    intelligence: {
      ...FILLED,
      productMeaning: undefined,
      keyTags: [],
      designUrl: undefined,
      maxLength: undefined,
    },
  },
};

const UNEXPLAINED = { ...FILLED, productMeaning: undefined };

/** Nothing explains the string, so a translator can ask the team, whose details only managers edit. */
export const AskWithoutContext: Story = {
  args: {
    ...ReadOnly.args,
    intelligence: UNEXPLAINED,
    stringQueries: { openCount: 0, onOpen: fn(), onAsk: fn() },
  },
  decorators: ReadOnly.decorators,
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByRole("button", { name: "Add context" })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "New query" }));
    await expect(args.stringQueries?.onAsk).toHaveBeenCalled();
  },
};

/** A manager can write the context or ask someone who knows. */
export const AskOrAddContext: Story = {
  args: { ...AskWithoutContext.args, onSetMaxLength: fn() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Add context" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "New query" })).toBeEnabled();
  },
};

/** Someone asked already, so the button shows the question instead of asking it twice. */
export const AlreadyAsked: Story = {
  ...AskWithoutContext,
  args: {
    ...AskWithoutContext.args,
    stringQueries: { openCount: 1, onOpen: fn(), onAsk: fn() },
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.queryByRole("button", { name: "New query" })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "1 open query" }));
    await expect(args.stringQueries?.onOpen).toHaveBeenCalled();
  },
};

/** With context from the file or the AI, asking stays in the Queries panel. */
export const NoAskWithContext: Story = {
  args: {
    showAgentContext: true,
    intelligence: { ...UNEXPLAINED, agentContext: AGENT_CONTEXT },
    stringQueries: { openCount: 0, onOpen: fn(), onAsk: fn() },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "New query" })).not.toBeInTheDocument();
  },
};

const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();

const WAITING: CatSegmentQuestion = {
  id: "question-2",
  identifier: "WEB-42",
  text: "Can the total be in another currency than the card's?",
  status: "open",
  createdAt: ago(12),
  answers: [],
};

const ANSWERED: CatSegmentQuestion = {
  id: "question-1",
  identifier: "WEB-38",
  text: "Is this a button or a heading? “Pay now” reads differently in Vietnamese for each.",
  status: "in_progress",
  createdAt: ago(60 * 26),
  answers: [
    {
      id: "answer-1",
      author: "Hyperlocalise",
      fromAgent: true,
      text: "It is the label of the main **button** on the payment step, in `checkout-footer.tsx`.",
      createdAt: ago(60 * 25),
    },
    {
      id: "answer-2",
      author: "Sofia Marino",
      fromAgent: false,
      text: "Yes, a button. The customer is charged as soon as they press it.",
      createdAt: ago(60 * 3),
    },
  ],
};

/** Someone here through a task: they can't edit details or open Queries, but they can ask. */
function throughTask(
  asked: CatSegmentQuestion[],
  overrides: Partial<ContentEditorStringQuestions> = {},
): Pick<Story, "decorators"> {
  return {
    decorators: [
      (Story, { id }) => (
        <ContentEditorStringQuestionsContext.Provider
          value={{
            scope: [id],
            load: async () => ({ questions: asked, canAsk: true }),
            ask: async (_segmentId, text) => ({
              ...WAITING,
              id: "question-new",
              text,
              createdAt: ago(0),
            }),
            ...overrides,
          }}
        >
          <ContentEditorKeyDetailsEditingContext.Provider value={null}>
            <Story />
          </ContentEditorKeyDetailsEditingContext.Provider>
        </ContentEditorStringQuestionsContext.Provider>
      ),
    ],
  };
}

const VENDOR_ARGS = {
  intelligence: UNEXPLAINED,
  onSetMaxLength: undefined,
  showFindContextButton: false,
  onFindContext: undefined,
};

/** A vendor asks about a string that nothing explains, and sees that the question is waiting. */
export const VendorAsks: Story = {
  args: VENDOR_ARGS,
  ...throughTask([]),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "New query" }));
    const field = canvas.getByRole("textbox", { name: "Your query" });
    await expect(field).toHaveFocus();
    await expect(canvas.getByRole("button", { name: "Create query" })).toBeDisabled();
    await userEvent.type(field, "Is this a button or a heading?");
    await userEvent.click(canvas.getByRole("button", { name: "Create query" }));
    await expect(await canvas.findByText("Is this a button or a heading?")).toBeVisible();
    await expect(canvas.getByText("Waiting for an answer")).toBeVisible();
    await expect(canvas.queryByRole("textbox")).not.toBeInTheDocument();
  },
};

export const VendorWritesQuestion: Story = {
  args: VENDOR_ARGS,
  ...throughTask([]),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "New query" }));
    await userEvent.type(canvas.getByRole("textbox"), "Is this a button or a heading?");
  },
};

/** The answers stay beside the string, also when the file has context. */
export const VendorReadsAnswers: Story = {
  args: { ...VENDOR_ARGS, intelligence: FILLED },
  ...throughTask([WAITING, ANSWERED]),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Answered")).toBeVisible();
    await expect(canvas.getByText("WEB-38")).toBeVisible();
    await expect(await canvas.findByText(/The customer is charged/)).toBeVisible();
    await expect(canvas.getByText(/Sofia Marino/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "New query" })).toBeEnabled();
  },
};

/** What they wrote is kept when sending fails. */
export const VendorQuestionNotSent: Story = {
  args: VENDOR_ARGS,
  ...throughTask([], { ask: async () => Promise.reject(new Error("offline")) }),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "New query" }));
    await userEvent.type(canvas.getByRole("textbox"), "Which screen?");
    await userEvent.click(canvas.getByRole("button", { name: "Create query" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("was not created");
    await expect(canvas.getByRole("textbox")).toHaveValue("Which screen?");
  },
};

/** The workspace's plan or the person's role has no queries, so nothing is offered. */
export const VendorCannotAsk: Story = {
  args: VENDOR_ARGS,
  ...throughTask([], { load: async () => ({ questions: [], canAsk: false }) }),
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.queryByText("Your queries")).not.toBeInTheDocument());
    await expect(canvas.queryByRole("button", { name: "New query" })).not.toBeInTheDocument();
  },
};

/** Every detail of the string was removed. Each says so where it was, with Undo. */
export const DetailsRemoved: Story = {
  render: function Render(args) {
    const [intelligence, setIntelligence] = useState(args.intelligence);
    const change = async (next: Partial<typeof intelligence>) =>
      setIntelligence((current) => ({ ...current, ...next }));
    return (
      <ContentEditorKeyDetailsEditingContext.Provider
        value={{
          isSaving: false,
          canEditSegment: () => true,
          onSetTags: async ({ addTags, removeTags }) =>
            change({
              keyTags: [
                ...(intelligence.keyTags ?? []).filter((tag) => !removeTags.includes(tag)),
                ...addTags,
              ],
            }),
          onSetDesignUrl: async ({ designUrl }) => change({ designUrl: designUrl ?? undefined }),
          onSetContext: async ({ context }) => change({ productMeaning: context ?? undefined }),
        }}
      >
        <ContentEditorDetailsKeySection
          {...args}
          intelligence={intelligence}
          onSetMaxLength={(maxLength) => change({ maxLength: maxLength ?? undefined })}
        />
      </ContentEditorKeyDetailsEditingContext.Provider>
    );
  },
  play: async ({ canvas }) => {
    for (const name of ["Remove context", "Remove limit", "Remove link", "Remove tag checkout"]) {
      await userEvent.click(canvas.getByRole("button", { name }));
      await waitFor(() => expect(canvas.queryByRole("button", { name })).not.toBeInTheDocument());
    }
    await waitFor(() => expect(canvas.getAllByRole("button", { name: "Undo" })).toHaveLength(4));
  },
};
