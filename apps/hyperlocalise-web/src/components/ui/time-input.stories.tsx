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
import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";

import { Field, FieldDescription, FieldLabel } from "./field";
import { Box } from "./layout/box";
import { Rows } from "./layout/rows";
import { TimeInput } from "./time-input";

const meta = {
  title: "UI/Time Input",
  component: TimeInput,
  tags: ["autodocs"],
  args: { value: "14:30", onValueChange: () => {}, disabled: false },
  argTypes: {
    size: { control: "inline-radio", options: ["compact", "sm", "default", "lg"] },
    value: { control: false },
    min: { control: "text" },
    max: { control: "text" },
  },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof TimeInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function DeliveryTime(props: ComponentProps<typeof TimeInput>) {
  const [value, setValue] = useState(props.value);
  return (
    <Field>
      <FieldLabel>Delivery time</FieldLabel>
      <TimeInput {...props} value={value} onValueChange={setValue} />
      <FieldDescription>Files are sent at {value || "no set time"}.</FieldDescription>
    </Field>
  );
}

/** Each part is typed on its own, and the arrow keys step through its values. */
export const Default: Story = {
  render: (args) => <DeliveryTime {...args} />,
  play: async ({ canvas, userEvent }) => {
    const [hour] = canvas.getAllByRole("spinbutton");
    await userEvent.click(hour);
    await userEvent.keyboard("{ArrowUp}");
    await waitFor(() => expect(canvas.getByText("Files are sent at 15:30.")).toBeVisible());
  },
};

/** Small, empty, outside its limits, and disabled. */
export const States: Story = {
  render: () => (
    <Rows spacing="2u">
      <TimeInput aria-label="Small" size="sm" value="09:05" onValueChange={() => {}} />
      <TimeInput aria-label="Empty" value="" onValueChange={() => {}} />
      <TimeInput
        aria-label="Out of range"
        value="06:00"
        min="09:00"
        max="17:00"
        onValueChange={() => {}}
      />
      <TimeInput aria-label="Turned off" disabled value="14:30" onValueChange={() => {}} />
    </Rows>
  ),
};
