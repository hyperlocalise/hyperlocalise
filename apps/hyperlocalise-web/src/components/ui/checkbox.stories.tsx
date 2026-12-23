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
import { expect } from "storybook/test";

import { Checkbox } from "./checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "./field";

const meta = {
  title: "UI/Checkbox",
  component: Checkbox,
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const States: Story = {
  render: () => (
    <div className="flex items-center gap-4 p-6">
      <Checkbox aria-label="Off" />
      <Checkbox aria-label="On" defaultChecked />
      <Checkbox aria-label="Some" checked="indeterminate" />
      <Checkbox aria-label="Disabled" disabled />
      <Checkbox aria-label="Invalid" aria-invalid />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("checkbox", { name: "Some" })).toBePartiallyChecked();
  },
};

/** `align="text"` keeps it on the first line when there is a description below. */
export const BesideText: Story = {
  render: () => (
    <div className="max-w-sm p-6">
      <Field orientation="horizontal">
        <Checkbox id="keep-approved" align="text" />
        <FieldContent>
          <FieldLabel htmlFor="keep-approved">Keep approved translations</FieldLabel>
          <FieldDescription>
            Strings whose source text changed stay approved, and nobody is asked to review them.
          </FieldDescription>
        </FieldContent>
      </Field>
    </div>
  ),
};

/** The second row shows how it looks once something is selected. */
export const RevealOnHover: Story = {
  render: () => (
    <div className="p-6">
      {["Missing placeholder", "Trailing space"].map((name, index) => (
        <div key={name} className="group flex items-center gap-3 p-2 text-sm">
          <Checkbox aria-label={name} revealOnHover defaultChecked={index === 1} />
          {name}
        </div>
      ))}
    </div>
  ),
  play: async ({ canvas }) => {
    const checked = canvas.getByRole("checkbox", { name: "Trailing space" });
    await expect(getComputedStyle(checked).opacity).toBe("1");
  },
};
