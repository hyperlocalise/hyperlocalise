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
import { expect } from "storybook/test";

import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import { parseJsonText } from "./flag-json";
import { HyperlabJsonEditor, JsonProblemText } from "./json-editor";

function Example({ value }: { value: string }) {
  const [text, setText] = useState(value);
  const result = parseJsonText(text);
  return (
    <>
      <span id="json-label">Value</span>
      <HyperlabJsonEditor
        id="json"
        labelledBy="json-label"
        value={text}
        result={result}
        onChange={setText}
        onFormat={() => result.ok && setText(JSON.stringify(result.value, null, 2))}
      />
    </>
  );
}

const meta = {
  title: "Packages/Hyperlab/Editing flags/JsonEditor",
  component: Example,
  tags: ["autodocs"],
  args: { value: '{"palette":"grove","columns":3}' },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Formats the text only when asked to. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Format/ }));
    await expect(canvas.getByRole("textbox")).toHaveValue(
      '{\n  "palette": "grove",\n  "columns": 3\n}',
    );
  },
};

export const Invalid: Story = { args: { value: '{"palette":' } };

/** JSON allows this, but only the last value would count. */
export const RepeatedKey: Story = { args: { value: '{"palette":"grove","palette":"dusk"}' } };

/** For people who may only look at it. */
export const ReadOnly: Story = {
  decorators: [
    (Story) => (
      <ViewOnlyFields>
        <Story />
      </ViewOnlyFields>
    ),
  ],
};

/** The problem alone, for a field with its own layout. */
export const ProblemText: Story = {
  render: () => <JsonProblemText problem={{ kind: "duplicate", key: "palette" }} />,
};
