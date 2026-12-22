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
          <Label key={locale} className="ps-6">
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
