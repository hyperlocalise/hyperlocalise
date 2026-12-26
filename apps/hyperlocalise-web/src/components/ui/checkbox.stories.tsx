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

import { Checkbox } from "./checkbox";
import { Field, FieldContent, FieldDescription, FieldLabel } from "./field";
import { Label } from "./label";
import { Box } from "./layout/box";
import { Rows } from "./layout/rows";

const meta = {
  title: "UI/Checkbox",
  component: Checkbox,
  tags: ["autodocs"],
  args: { disabled: false },
  argTypes: {
    checked: { control: "inline-radio", options: [true, false, "indeterminate"] },
  },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A choice that takes effect when the form is saved. Put it inside a `Label`, so the text works too. */
export const Default: Story = {
  render: (args) => (
    <Label>
      <Checkbox {...args} />
      Include drafts
    </Label>
  ),
  play: async ({ canvas, userEvent }) => {
    const drafts = canvas.getByRole("checkbox", { name: "Include drafts" });
    await userEvent.click(canvas.getByText("Include drafts"));
    await expect(drafts).toBeChecked();
    await userEvent.keyboard(" ");
    await expect(drafts).not.toBeChecked();
  },
};

/** `indeterminate` means that some of what it stands for is chosen. */
export const States: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Label>
        <Checkbox checked />
        Send for review
      </Label>
      <Label>
        <Checkbox checked="indeterminate" />
        All languages
      </Label>
      <Label>
        <Checkbox aria-invalid />
        Accept the glossary terms
      </Label>
      <Label>
        <Checkbox disabled />
        Publish now
      </Label>
      <Label>
        <Checkbox checked disabled />
        Keep a backup
      </Label>
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("checkbox", { name: "All languages" })).toBePartiallyChecked();
    await expect(canvas.getByRole("checkbox", { name: "Accept the glossary terms" })).toBeInvalid();
    await expect(canvas.getByRole("checkbox", { name: "Publish now" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

/** `align="text"` keeps it on the first line when there is a description below. */
export const BesideText: Story = {
  render: () => (
    <Field orientation="horizontal">
      <Checkbox id="keep-approved" align="text" />
      <FieldContent>
        <FieldLabel htmlFor="keep-approved">Keep approved translations</FieldLabel>
        <FieldDescription>
          Strings whose source text changed stay approved, and nobody is asked to review them.
        </FieldDescription>
      </FieldContent>
    </Field>
  ),
};

const LOCALES = ["French", "German", "Japanese"];

/** One box for the whole list. It shows a dash while only some of the items are chosen. */
export const SelectAll: Story = {
  render: function SelectAllStory() {
    const [selected, setSelected] = useState<string[]>(["French"]);
    const all = selected.length === LOCALES.length;
    return (
      <fieldset className="flex max-w-sm flex-col gap-3">
        <legend className="mb-3 text-sm font-medium">Target languages</legend>
        <Label>
          <Checkbox
            checked={all ? true : selected.length > 0 ? "indeterminate" : false}
            onCheckedChange={(checked) => setSelected(checked === true ? LOCALES : [])}
          />
          All languages
        </Label>
        {LOCALES.map((locale) => (
          <Box key={locale} paddingStart="3u">
            <Label>
              <Checkbox
                checked={selected.includes(locale)}
                onCheckedChange={(checked) =>
                  setSelected((current) =>
                    checked === true
                      ? [...current, locale]
                      : current.filter((candidate) => candidate !== locale),
                  )
                }
              />
              {locale}
            </Label>
          </Box>
        ))}
      </fieldset>
    );
  },
  play: async ({ canvas, userEvent }) => {
    const all = canvas.getByRole("checkbox", { name: "All languages" });
    await expect(all).toBePartiallyChecked();
    await userEvent.click(all);
    await expect(canvas.getByRole("checkbox", { name: "Japanese" })).toBeChecked();
    await expect(all).toBeChecked();
    await userEvent.click(canvas.getByRole("checkbox", { name: "German" }));
    await expect(all).toBePartiallyChecked();
  },
};

/** For rows people rarely select. It shows on hover and focus, and stays once it is checked. */
export const RevealOnHover: Story = {
  render: () => (
    <Rows spacing="0">
      {["Missing placeholder", "Trailing space"].map((name, index) => (
        <div key={name} className="group flex items-center gap-3 p-2 text-sm">
          <Checkbox aria-label={name} revealOnHover defaultChecked={index === 1} />
          {name}
        </div>
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    const checked = canvas.getByRole("checkbox", { name: "Trailing space" });
    await expect(getComputedStyle(checked).opacity).toBe("1");
  },
};
