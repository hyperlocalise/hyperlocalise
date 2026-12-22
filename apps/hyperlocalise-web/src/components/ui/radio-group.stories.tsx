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
} satisfies Meta<typeof RadioGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

const COLORS = [
  { value: "teal", className: "bg-primary-solid" },
  { value: "green", className: "bg-success-solid" },
  { value: "red", className: "bg-destructive-solid" },
];

export const Overview: Story = {
  render: () => (
    <div className="grid max-w-3xl gap-8 p-6 md:grid-cols-2">
      <RadioGroup label="Plain" defaultValue="untranslated">
        <RadioGroupItem value="untranslated">Untranslated strings</RadioGroupItem>
        <RadioGroupItem value="all">All strings</RadioGroupItem>
        <RadioGroupItem value="none" disabled>
          Nothing
        </RadioGroupItem>
      </RadioGroup>
      <RadioGroup label="Card" variant="card" defaultValue="hosted">
        <RadioGroupItem value="hosted" description="We store and serve your files.">
          Hyperlocalise CDN
        </RadioGroupItem>
        <RadioGroupItem value="bucket" description="translations-eu · eu-west-1">
          EU bucket
        </RadioGroupItem>
      </RadioGroup>
      <RadioGroup label="List" variant="list" scroll defaultValue="merge">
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
      <RadioGroup label="Menu" variant="menu" defaultValue="all">
        <RadioGroupItem value="all" description="New projects are included too.">
          All projects
        </RadioGroupItem>
        <RadioGroupItem value="selected">Selected projects</RadioGroupItem>
      </RadioGroup>
      <RadioGroup label="Custom options" variant="inline" defaultValue="teal">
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
    </div>
  ),
  play: async ({ canvas }) => {
    const untranslated = canvas.getByRole("radio", { name: "Untranslated strings" });
    const all = canvas.getByRole("radio", { name: "All strings" });
    await userEvent.click(canvas.getByText("All strings"));
    await expect(all).toBeChecked();
    await expect(untranslated).not.toBeChecked();
  },
};
