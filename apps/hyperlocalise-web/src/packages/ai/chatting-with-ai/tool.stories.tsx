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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { Tool, ToolContent, ToolHeader, ToolInput, ToolOutput } from "./tool";

const onRenderError = fn();
const input = { query: "checkout.pay", locale: "de" };

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["defaultOpen", "children"];

const meta = {
  title: "Packages/AI/Chatting with AI/Tool",
  component: Tool,
  subcomponents: { ToolHeader, ToolContent, ToolInput, ToolOutput },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof Tool>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Closed when it is finished. Open it to see what went in and what came out. */
export const Default: Story = {
  render: (args) => (
    <Tool {...args}>
      <ToolHeader
        title="Search strings"
        type="tool-search"
        state="output-available"
        input={input}
      />
      <ToolContent>
        <ToolInput input={input} onRenderError={onRenderError} />
        <ToolOutput
          output={{ found: 1, strings: [{ key: "checkout.pay", text: "Jetzt bezahlen" }] }}
          errorText={undefined}
          onRenderError={onRenderError}
        />
      </ToolContent>
    </Tool>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Search strings/ }));
    await waitFor(() => expect(canvas.getByText(/Jetzt bezahlen/)).toBeVisible());
  },
};

/** While it runs, there is no result yet. */
export const Running: Story = {
  render: (args) => (
    <Tool {...args}>
      <ToolHeader title="Search strings" type="tool-search" state="input-available" input={input} />
      <ToolContent>
        <ToolInput input={input} onRenderError={onRenderError} />
      </ToolContent>
    </Tool>
  ),
};

/** `errorText` says what went wrong. Open it with `defaultOpen`. */
export const Failed: Story = {
  args: { defaultOpen: true },
  render: (args) => (
    <Tool {...args}>
      <ToolHeader title="Search strings" type="tool-search" state="output-error" input={input} />
      <ToolContent>
        <ToolOutput
          output={undefined}
          errorText="The project has no German strings yet."
          onRenderError={onRenderError}
        />
      </ToolContent>
    </Tool>
  ),
};

/** A result that is a picture shows as one. */
export const Screenshot: Story = {
  args: { defaultOpen: true },
  render: (args) => (
    <Tool {...args}>
      <ToolHeader title="Take a screenshot" type="tool-screenshot" state="output-available" />
      <ToolContent>
        <ToolOutput
          output={{ success: true, url: "/images/unicorn.svg", filename: "checkout.svg" }}
          errorText={undefined}
          onRenderError={onRenderError}
        />
      </ToolContent>
    </Tool>
  ),
};
