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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { contentEditorIntelligenceFixture } from "@/components/content-editor/shared/content-editor.fixture";

import { ContentEditorDetailsKeySection } from "./content-editor-details-section-views";
import { ContentEditorDetailsSectionsProvider } from "./content-editor-details-sections";
import { ContentEditorRepositoryMissingContext } from "./content-editor-find-context-button";
import { ContentEditorKeyDetailsEditingContext } from "./content-editor-key-details";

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
        <ContentEditorDetailsSectionsProvider resetKey="key-1" standalone>
          <div className="w-77 bg-canvas p-4 text-foreground">
            <Story />
          </div>
        </ContentEditorDetailsSectionsProvider>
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
    await userEvent.click(canvas.getByRole("button", { name: "Ask a question" }));
    await expect(args.stringQueries?.onAsk).toHaveBeenCalled();
  },
};

/** A manager can write the context or ask someone who knows. */
export const AskOrAddContext: Story = {
  args: { ...AskWithoutContext.args, onSetMaxLength: fn() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Add context" })).toBeEnabled();
    await expect(canvas.getByRole("button", { name: "Ask a question" })).toBeEnabled();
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
    await expect(canvas.queryByRole("button", { name: "Ask a question" })).not.toBeInTheDocument();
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
    await expect(canvas.queryByRole("button", { name: "Ask a question" })).not.toBeInTheDocument();
  },
};
