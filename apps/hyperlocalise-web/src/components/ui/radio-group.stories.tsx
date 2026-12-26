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
import { expect, userEvent } from "storybook/test";

import { RadioGroup, RadioGroupItem, RadioGroupOption } from "./radio-group";

const meta = {
  title: "UI/Radio Group",
  component: RadioGroup,
  tags: ["autodocs"],
  args: { label: "Strings to translate", variant: "plain", scroll: false, disabled: false },
  argTypes: {
    variant: { control: "inline-radio", options: ["plain", "card", "list", "menu"] },
    label: { control: "text" },
    value: { control: false },
    defaultValue: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A question in a form. `label` names the group for everyone, so it needs no `aria-label`. */
export const Default: Story = {
  render: (args) => (
    <RadioGroup {...args} defaultValue="untranslated">
      <RadioGroupItem value="untranslated">Untranslated strings</RadioGroupItem>
      <RadioGroupItem value="all">All strings</RadioGroupItem>
      <RadioGroupItem value="none" disabled>
        Nothing
      </RadioGroupItem>
    </RadioGroup>
  ),
  play: async ({ canvas }) => {
    const untranslated = canvas.getByRole("radio", { name: "Untranslated strings" });
    const all = canvas.getByRole("radio", { name: "All strings" });
    await userEvent.click(canvas.getByText("All strings"));
    await expect(all).toBeChecked();
    await expect(untranslated).not.toBeChecked();
  },
};

/** Options that people should compare, each with a line that explains it. */
export const Card: Story = {
  render: () => (
    <RadioGroup label="Where to publish" variant="card" defaultValue="hosted">
      <RadioGroupItem value="hosted" description="We store and serve your files.">
        Hyperlocalise CDN
      </RadioGroupItem>
      <RadioGroupItem value="bucket" description="translations-eu · eu-west-1">
        EU bucket
      </RadioGroupItem>
    </RadioGroup>
  ),
};

/** A longer list in one border. `scroll` limits its height, and `trailing` adds a short detail. */
export const List: Story = {
  render: () => (
    <RadioGroup label="When a term exists" variant="list" scroll defaultValue="merge">
      <RadioGroupItem value="merge" description="Keep terms that are already here.">
        Merge
      </RadioGroupItem>
      <RadioGroupItem value="append" trailing="12 new">
        Add new terms only
      </RadioGroupItem>
      <RadioGroupItem value="replace" tone="critical" description="Deletes 240 terms first.">
        Replace everything
      </RadioGroupItem>
    </RadioGroup>
  ),
};

/** Rows without a border, for a popover. */
export const Menu: Story = {
  render: () => (
    <RadioGroup label="Access" variant="menu" defaultValue="all">
      <RadioGroupItem value="all" description="New projects are included too.">
        All projects
      </RadioGroupItem>
      <RadioGroupItem value="selected">Selected projects</RadioGroupItem>
    </RadioGroup>
  ),
};

const COLORS = [
  { value: "teal", className: "bg-primary-solid" },
  { value: "green", className: "bg-success-solid" },
  { value: "red", className: "bg-destructive-solid" },
];

/** Options that draw themselves, such as colors. Each one needs an `aria-label`. */
export const CustomOptions: Story = {
  render: () => (
    <RadioGroup label="Label color" variant="inline" defaultValue="teal">
      {COLORS.map((color) => (
        <RadioGroupOption
          key={color.value}
          value={color.value}
          aria-label={color.value}
          render={
            <button
              className={`size-6 rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-checked:ring-2 data-checked:ring-foreground ${color.className}`}
            />
          }
        />
      ))}
    </RadioGroup>
  ),
};
