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
import { useState } from "react";
import { expect, screen, userEvent } from "storybook/test";

import type { VisualDecideConfig } from "@/lib/visual-workflows/schema/decide-config";
import type { VisualNodeConfig, VisualNotifySend } from "@/lib/visual-workflows/schema/types";
import type { BoundPort } from "@/packages/workflows/using-earlier-steps/bound-field";

import { DecideFields } from "./decide-fields";
import { NotifySendFields, NotifySlackSendFields } from "./notify-send-fields";
import { ConcatenateConfig, TextTemplateConfig } from "./text-step-fields";

function connected(id: string): { port: BoundPort; invalid: boolean } {
  return {
    port: { id, type: "string", required: false, fields: [], stepTitle: () => "Create job" },
    invalid: false,
  };
}

const meta = {
  title: "Packages/Workflows/Setting up steps",
  decorators: [
    (Story) => (
      <main className="max-w-md p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function DecideStory() {
  const [config, setConfig] = useState<VisualDecideConfig>({
    kind: "ai.decide",
    inputs: [{ id: "text", name: "Translation", type: "text", value: "Zur Kasse" }],
    questions: [
      {
        id: "formal",
        type: "boolean",
        instructions: "Is this text formal?",
        trueCriteria: "It says Sie",
        falseCriteria: "It says du",
      },
    ],
  });
  return (
    <DecideFields
      config={config}
      onChangeConfig={setConfig}
      connectedInputProps={connected}
      invalidFields={new Set()}
    />
  );
}

/** Questions that AI answers, and what each answer means. */
export const Decide: Story = {
  render: () => <DecideStory />,
  play: async ({ canvas }) => {
    await expect(canvas.getByDisplayValue("It says Sie")).toBeVisible();
  },
};

function SendStory() {
  const [send, setSend] = useState<VisualNotifySend | undefined>({ mode: "gather", minutes: 5 });
  return <NotifySendFields idPrefix="email" send={send} onChange={setSend} />;
}

/** When a message goes out: each time, gathered, hourly or daily. */
export const WhenToSend: Story = {
  render: () => <SendStory />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Send" }));
    await userEvent.click(await screen.findByRole("option", { name: "Each time this step runs" }));
    await expect(canvas.queryByLabelText("Wait this many minutes for more")).toBeNull();
  },
};

function SlackSendStory() {
  const [send, setSend] = useState<VisualNotifySend>();
  const [replyInThread, setReplyInThread] = useState<true>();
  return (
    <NotifySlackSendFields
      send={send}
      replyInThread={replyInThread}
      onChangeSend={setSend}
      onChangeReplyInThread={setReplyInThread}
    />
  );
}

/** In Slack, later messages can also go into one thread. */
export const WhenToSendInSlack: Story = {
  render: () => <SlackSendStory />,
};

function TextTemplateStory() {
  const [config, setConfig] = useState<Extract<VisualNodeConfig, { kind: "logic.text_template" }>>({
    kind: "logic.text_template",
    template: "{{ name }} is ready",
    placeholders: [{ id: "name", name: "name", type: "string", missingBehavior: "optional" }],
  });
  return <TextTemplateConfig config={config} connectedInput={connected} onChange={setConfig} />;
}

export const TextTemplate: Story = {
  render: () => <TextTemplateStory />,
};

function ConcatenateStory() {
  const [config, setConfig] = useState<Extract<VisualNodeConfig, { kind: "logic.concatenate" }>>({
    kind: "logic.concatenate",
    separator: ", ",
    segments: [
      { id: "name", kind: "input", name: "File", type: "string", missingBehavior: "optional" },
      { id: "ready", kind: "literal", value: "ready for review" },
    ],
  });
  return <ConcatenateConfig config={config} connectedInput={connected} onChange={setConfig} />;
}

export const JoinText: Story = {
  render: () => <ConcatenateStory />,
};
