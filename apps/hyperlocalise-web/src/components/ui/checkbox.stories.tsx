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
import { Label } from "./label";
import { Box } from "./layout/box";
import { Field, FieldContent, FieldDescription, FieldLabel } from "./field";

const meta = {
  title: "UI/Checkbox",
  component: Checkbox,
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: function OverviewStory() {
    const [includeDrafts, setIncludeDrafts] = useState<boolean | "indeterminate">(false);
    return (
      <div className="flex max-w-sm flex-col gap-3 p-6">
        <Label>
          <Checkbox checked={includeDrafts} onCheckedChange={setIncludeDrafts} />
          Include drafts
        </Label>
        <Label>
          <Checkbox checked />
          Send for review
        </Label>
        <Label>
          <Checkbox checked="indeterminate" />
          All locales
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
      </div>
    );
  },
  play: async ({ canvas, userEvent }) => {
    const drafts = canvas.getByRole("checkbox", { name: "Include drafts" });
    await userEvent.click(canvas.getByText("Include drafts"));
    await expect(drafts).toBeChecked();
    await userEvent.keyboard(" ");
    await expect(drafts).not.toBeChecked();
    await expect(canvas.getByRole("checkbox", { name: "All locales" })).toBePartiallyChecked();
    await expect(canvas.getByRole("checkbox", { name: "Accept the glossary terms" })).toBeInvalid();
    await expect(canvas.getByRole("checkbox", { name: "Publish now" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

const LOCALES = ["French", "German", "Japanese"];

export const SelectAll: Story = {
  render: function SelectAllStory() {
    const [selected, setSelected] = useState<string[]>(["French"]);
    const all = selected.length === LOCALES.length;
    return (
      <fieldset className="flex max-w-sm flex-col gap-3 p-6">
        <legend className="mb-3 text-sm font-medium">Target locales</legend>
        <Label>
          <Checkbox
            checked={all ? true : selected.length > 0 ? "indeterminate" : false}
            onCheckedChange={(checked) => setSelected(checked === true ? LOCALES : [])}
          />
          All locales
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
    const all = canvas.getByRole("checkbox", { name: "All locales" });
    await expect(all).toBePartiallyChecked();
    await userEvent.click(all);
    await expect(canvas.getByRole("checkbox", { name: "Japanese" })).toBeChecked();
    await expect(all).toBeChecked();
    await userEvent.click(canvas.getByRole("checkbox", { name: "German" }));
    await expect(all).toBePartiallyChecked();
  },
};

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
