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
import { useState, type ComponentProps } from "react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";

import { AssistantCallLine, OwnEdits } from "./assistant-changes";
import type { AssistantConversationMessage } from "./assistant-conversation";
import { AssistantLayout, AssistantSidePanel } from "./assistant-layout";
import { AssistantOpenButton } from "./assistant-open-button";
import { AssistantPanel } from "./assistant-panel";
import { AssistantPrompt, AssistantPromptUpgrade } from "./assistant-prompt";
import { AssistantSummary } from "./assistant-summary";

const CONVERSATION: AssistantConversationMessage[] = [
  {
    id: "1",
    from: "person",
    text: "Every Monday, post what changed in our translations to Slack.",
    ownEdits: [],
  },
  {
    id: "2",
    from: "assistant",
    parts: [
      { kind: "text", text: "I will set it up." },
      {
        kind: "call",
        call: {
          state: "done",
          changes: [
            { text: "Name set to “Weekly digest”" },
            { text: "Trigger: Every Monday at 09:00 · Australia/Sydney" },
            { text: "Not added: Post to Slack. Connect Slack first.", leftOut: true },
          ],
        },
      },
      { kind: "text", text: "It runs every Monday at 9:00. Connect Slack to post the result." },
    ],
  },
  { id: "3", from: "person", text: "Make it daily", ownEdits: ["Switched off"] },
];

const SLACK_LINK = (words: React.ReactNode) => <a href="#integrations">{words}</a>;

const meta = {
  title: "Packages/Automations/Asking the assistant",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Panel(props: Partial<ComponentProps<typeof AssistantPanel>>) {
  return (
    <AssistantPanel
      mode="detail"
      automationName="Weekly digest"
      conversation={CONVERSATION}
      streaming={null}
      renderPrompt={(words) => (
        <AssistantPrompt {...words} maxLength={10_000} onSubmitPrompt={fn()} />
      )}
      onStartOver={fn()}
      onClose={fn()}
      {...props}
    />
  );
}

function PanelStory(props: Partial<ComponentProps<typeof AssistantPanel>>) {
  return (
    <main className="h-svh w-96">
      <Panel {...props} />
    </main>
  );
}

/** What was announced before the change is left out once the reply says what was done. */
export const Conversation: Story = {
  render: () => <PanelStory hasChangesOnPage />,
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("I will set it up.")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Updated the setup · 2 changes" }));
    await expect(await canvas.findByText(/^Not added: Post to Slack/)).toBeInTheDocument();
    await expect(canvas.getByText(/Nothing is saved until you click Save/)).toBeInTheDocument();
  },
};

export const Working: Story = {
  render: () => <PanelStory working streaming={[{ kind: "call", call: { state: "running" } }]} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Updating the setup…")).toBeInTheDocument();
    await expect(canvas.queryByText("Working…")).toBeNull();
  },
};

export const NoReply: Story = {
  render: () => (
    <PanelStory
      conversation={[
        {
          id: "1",
          from: "person",
          text: "Make it daily",
          ownEdits: [],
          failure: "The assistant couldn't reply. Try again.",
        },
      ]}
    />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("Try again.");
  },
};

export const EmptyBesideAWorkflow: Story = {
  render: () => <PanelStory mode="visual_workflow" conversation={[]} onStartOver={undefined} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/what this workflow should do, or ask/)).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Start over" })).toBeNull();
  },
};

function LayoutStory() {
  const [open, setOpen] = useState(false);
  return (
    <main className="flex h-svh">
      <AssistantLayout
        open={open}
        onOpenChange={setOpen}
        panel={<Panel onClose={() => setOpen(false)} />}
      >
        <AssistantOpenButton open={open} onOpenChange={setOpen} />
      </AssistantLayout>
    </main>
  );
}

export const BesideTheForm: Story = {
  render: () => <LayoutStory />,
  play: async ({ canvas }) => {
    const button = canvas.getByRole("button", { name: "Configure with assistant" });
    await userEvent.click(button);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(await screen.findByRole("button", { name: "Close the assistant" }));
    await waitFor(() =>
      expect(canvas.queryByRole("region", { name: "Automation assistant" })).toBeNull(),
    );
  },
};

function SheetStory() {
  const [open, setOpen] = useState(false);
  return (
    <main className="flex h-svh p-6">
      <Button onClick={() => setOpen(true)}>Open</Button>
      <AssistantSidePanel
        minRowWidth={10_000}
        open={open}
        onOpenChange={setOpen}
        panel={<Panel onClose={() => setOpen(false)} />}
      />
    </main>
  );
}

/** The row has no room for the panel, so it opens over the page. */
export const NoRoomBeside: Story = {
  render: () => <SheetStory />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Open" }));
    const sheet = await screen.findByRole("dialog", { name: "Automation assistant" });
    const panel = within(sheet).getByRole("region", { name: "Automation assistant" });
    // As tall as the sheet but for the space around it.
    await waitFor(() => expect(sheet.clientHeight - panel.clientHeight).toBeLessThan(20));
  },
};

/** The lines a reply is made of, for a page with a workflow. */
export const Changes: Story = {
  render: () => (
    <main className="flex w-96 flex-col gap-3 p-6">
      <OwnEdits mode="visual_workflow" edits={["Added the Retry step"]} />
      <AssistantCallLine mode="visual_workflow" call={{ state: "running" }} />
      <AssistantCallLine mode="visual_workflow" call={{ state: "failed" }} />
      <AssistantCallLine mode="visual_workflow" call={{ state: "done", changes: null }} />
      <AssistantCallLine mode="visual_workflow" call={{ state: "done", changes: [] }} />
    </main>
  ),
};

export const Prompt: Story = {
  render: () => (
    <main className="max-w-2xl p-6">
      <AssistantPrompt maxLength={10_000} onSubmitPrompt={fn()} />
    </main>
  ),
  play: async ({ canvas }) => {
    const send = canvas.getByRole("button", { name: "Set it up" });
    await expect(send).toBeDisabled();
    await userEvent.type(canvas.getByRole("textbox"), "Check pull requests");
    await waitFor(() => expect(send).toBeEnabled());
  },
};

export const PlanWithoutAi: Story = {
  render: () => (
    <main className="max-w-2xl p-6">
      <AssistantPromptUpgrade action={<Button size="sm">Upgrade</Button>} />
    </main>
  ),
};

export const Summary: Story = {
  render: () => (
    <main className="flex max-w-2xl flex-col gap-4 p-6">
      <AssistantSummary
        mode="create"
        working
        callCount={0}
        changeCount={0}
        nextSteps={[]}
        renderIntegrationsLink={SLACK_LINK}
      />
      <AssistantSummary
        mode="create"
        working={false}
        callCount={1}
        changeCount={4}
        nextSteps={[
          { kind: "connect", integration: "Slack" },
          { kind: "field", field: "projectId", message: "Choose a project." },
        ]}
        renderIntegrationsLink={SLACK_LINK}
      />
      <AssistantSummary
        mode="detail"
        working={false}
        callCount={2}
        changeCount={1}
        nextSteps={[]}
        renderIntegrationsLink={SLACK_LINK}
      />
    </main>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Integrations" })).toBeInTheDocument();
    await expect(canvas.getByText("Choose a project.")).toBeInTheDocument();
  },
};
