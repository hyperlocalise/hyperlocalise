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
import { expect, waitFor } from "storybook/test";

import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Label } from "./label";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";

const meta = {
  title: "UI/Label",
  component: Label,
  tags: ["autodocs"],
  args: { children: "Locale name", size: "small", tone: "default", weight: "medium", font: "sans" },
  argTypes: { children: { control: "text" } },
} satisfies Meta<typeof Label>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Names a control outside a `Field`. Link the two with `htmlFor`, and press the text to try it. */
export const Default: Story = {
  render: (args) => (
    <Rows spacing="1u">
      <Label {...args} htmlFor="locale-name" />
      <Input id="locale-name" defaultValue="French" />
    </Rows>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText("Locale name"));
    await expect(canvas.getByRole("textbox", { name: "Locale name" })).toHaveFocus();
  },
};

/** Around a checkbox or switch it needs no `htmlFor`. `regular` weight suits a long option. */
export const BesideOption: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Label>
        <Checkbox defaultChecked />
        Include new files
      </Label>
      <Row spacing="1u" alignY="start">
        <Checkbox id="overwrite" align="text" />
        <Label htmlFor="overwrite" weight="regular">
          Replace translations that nobody has approved yet, in every target language
        </Label>
      </Row>
    </Rows>
  ),
};

/** Small and subtle, above a filter or in a dense panel. */
export const Subtle: Story = {
  render: () => (
    <Rows spacing="1u">
      <Label size="xsmall" tone="subtle" htmlFor="files-search">
        Files
      </Label>
      <Input id="files-search" />
    </Rows>
  ),
};

/** `lineClamp` cuts a long name to one line, and `mono` suits a path or an identifier. */
export const LongPath: Story = {
  render: () => (
    <div className="max-w-xs">
      <Row spacing="1u" alignY="center">
        <Checkbox id="long-path" />
        <Label htmlFor="long-path" size="xsmall" weight="regular" font="mono" lineClamp={1}>
          apps/storefront/src/locales/checkout/payment-methods/en-AU.json
        </Label>
      </Row>
    </div>
  ),
  play: async ({ canvas }) => {
    const path = canvas.getByText(/payment-methods/);
    await expect(path.scrollWidth).toBeGreaterThan(path.clientWidth);
    await expect(getComputedStyle(path).textOverflow).toBe("ellipsis");
  },
};

/** Only for screen readers, where the placeholder or the page already names the control. */
export const VisuallyHidden: Story = {
  render: () => (
    <>
      <Label htmlFor="hidden-name" visuallyHidden>
        Automation name
      </Label>
      <Input id="hidden-name" placeholder="Automation name" />
    </>
  ),
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole("textbox", { name: "Automation name" })).toBeVisible(),
    );
  },
};
