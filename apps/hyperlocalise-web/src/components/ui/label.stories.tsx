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
} satisfies Meta<typeof Label>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-2 p-6">
      <Label htmlFor="locale-name">Locale name</Label>
      <Input id="locale-name" defaultValue="French" />
      <div className="group" data-disabled="true">
        <Label htmlFor="locked-locale">Locked locale</Label>
        <Input id="locked-locale" disabled defaultValue="German" />
      </div>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Locale name")).toHaveAttribute("data-slot", "label");
  },
};

export const Options: Story = {
  render: () => (
    <div className="max-w-xs p-6">
      <Rows spacing="1.5u">
        <Label size="xsmall" tone="subtle" htmlFor="files-search">
          Files
        </Label>
        <Input id="files-search" />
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
        <Row spacing="1u" alignY="center">
          <Checkbox id="long-path" />
          <Label htmlFor="long-path" size="xsmall" weight="regular" font="mono" lineClamp={1}>
            apps/storefront/src/locales/checkout/payment-methods/en-AU.json
          </Label>
        </Row>
        <Label htmlFor="hidden-name" visuallyHidden>
          Automation name
        </Label>
        <Input id="hidden-name" placeholder="Automation name" />
      </Rows>
    </div>
  ),
  play: async ({ canvas }) => {
    const path = canvas.getByText(/payment-methods/);
    await expect(path.scrollWidth).toBeGreaterThan(path.clientWidth);
    await expect(getComputedStyle(path).textOverflow).toBe("ellipsis");
    await waitFor(() =>
      expect(canvas.getByRole("textbox", { name: "Automation name" })).toBeVisible(),
    );
  },
};
