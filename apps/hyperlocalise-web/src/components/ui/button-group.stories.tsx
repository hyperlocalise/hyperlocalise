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
import { Button } from "./button";
import { ButtonGroup, ButtonGroupSeparator, ButtonGroupText } from "./button-group";

const meta = {
  title: "UI/Button Group",
  component: ButtonGroup,
  subcomponents: { ButtonGroupText, ButtonGroupSeparator },
  tags: ["autodocs"],
  args: { orientation: "horizontal", "aria-label": "Move string" },
  argTypes: {
    orientation: { control: "inline-radio", options: ["horizontal", "vertical"] },
    children: { control: false },
  },
} satisfies Meta<typeof ButtonGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Name the group with `aria-label`. */
export const Default: Story = {
  render: (args) => (
    <ButtonGroup {...args}>
      <Button variant="outline">Previous</Button>
      <Button variant="outline">Next</Button>
    </ButtonGroup>
  ),
};

/** For a narrow toolbar at the side of a canvas. */
export const Vertical: Story = {
  render: () => (
    <ButtonGroup orientation="vertical" aria-label="Zoom">
      <Button variant="outline">Zoom in</Button>
      <Button variant="outline">Zoom out</Button>
    </ButtonGroup>
  ),
};

/** `ButtonGroupText` says what the buttons are about. */
export const WithText: Story = {
  render: () => (
    <ButtonGroup aria-label="Languages">
      <ButtonGroupText>Languages</ButtonGroupText>
      <ButtonGroupSeparator />
      <Button variant="outline">12 selected</Button>
    </ButtonGroup>
  ),
};
