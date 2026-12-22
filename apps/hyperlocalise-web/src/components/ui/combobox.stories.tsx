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
import { expect, screen, waitFor } from "storybook/test";

import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "./combobox";

const LOCALES = ["French", "German", "Japanese", "Portuguese (Brazil)", "Vietnamese"];

const meta = {
  title: "UI/Combobox",
  component: Combobox,
  parameters: {
    a11y: {
      config: {
        // Known problems with the caret button: it has no name, and it can still take focus while
        // the open list hides it. HL-1791 rebuilds Combobox; remove these exemptions with it.
        rules: [
          { id: "button-name", selector: "button:not([data-slot=input-group-button])" },
          { id: "aria-hidden-focus", enabled: false },
        ],
      },
    },
  },
} satisfies Meta<typeof Combobox>;

export default meta;
type Story = StoryObj<typeof meta>;

function LocaleOptions() {
  return (
    <>
      <ComboboxEmpty>No locales found.</ComboboxEmpty>
      <ComboboxList>
        {(locale: string) => (
          <ComboboxItem key={locale} value={locale} disabled={locale === "Vietnamese"}>
            {locale}
          </ComboboxItem>
        )}
      </ComboboxList>
    </>
  );
}

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-4 p-6">
      <Combobox items={LOCALES}>
        <ComboboxInput aria-label="Target locale" placeholder="Search locales" />
        <ComboboxContent>
          <LocaleOptions />
        </ComboboxContent>
      </Combobox>
      <Combobox items={LOCALES} defaultValue="German">
        <ComboboxInput aria-label="Fallback locale" showClear clearLabel="Clear fallback locale" />
        <ComboboxContent>
          <LocaleOptions />
        </ComboboxContent>
      </Combobox>
      <Combobox items={LOCALES} defaultValue="French">
        <ComboboxInput aria-invalid aria-label="Invalid locale" />
        <ComboboxContent>
          <LocaleOptions />
        </ComboboxContent>
      </Combobox>
      <Combobox items={LOCALES} defaultValue="French" disabled>
        <ComboboxInput aria-label="Source locale" disabled />
        <ComboboxContent>
          <LocaleOptions />
        </ComboboxContent>
      </Combobox>
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("combobox", { name: "Target locale" });
    await userEvent.type(input, "port");
    const option = await screen.findByRole("option", { name: "Portuguese (Brazil)" });
    await expect(screen.queryByRole("option", { name: "French" })).toBeNull();
    await userEvent.click(option);
    await expect(input).toHaveValue("Portuguese (Brazil)");
    await userEvent.click(canvas.getByRole("button", { name: "Clear fallback locale" }));
    await expect(canvas.getByRole("combobox", { name: "Fallback locale" })).toHaveValue("");
  },
};

export const Open: Story = {
  render: () => (
    <div className="h-80 max-w-sm p-6">
      <Combobox items={LOCALES} defaultValue="German" defaultOpen>
        <ComboboxInput aria-label="Target locale" />
        <ComboboxContent aria-label="Locales">
          <LocaleOptions />
        </ComboboxContent>
      </Combobox>
    </div>
  ),
  play: async () => {
    const selected = await screen.findByRole("option", { name: "German" });
    await waitFor(() => expect(selected).toBeVisible());
    await expect(selected).toHaveAttribute("aria-selected", "true");
  },
};

export const MultipleWithChips: Story = {
  render: function MultipleWithChipsStory() {
    const anchor = useComboboxAnchor();
    return (
      <div className="max-w-sm p-6">
        <Combobox items={LOCALES} multiple defaultValue={["French", "German"]}>
          <ComboboxChips ref={anchor}>
            <ComboboxValue>
              {(values: string[]) =>
                values.map((value) => (
                  <ComboboxChip key={value} aria-label={value} removeLabel={`Remove ${value}`}>
                    {value}
                  </ComboboxChip>
                ))
              }
            </ComboboxValue>
            <ComboboxChipsInput aria-label="Target locales" />
          </ComboboxChips>
          <ComboboxContent anchor={anchor}>
            <LocaleOptions />
          </ComboboxContent>
        </Combobox>
      </div>
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove French" }));
    await expect(canvas.queryByText("French")).toBeNull();
    await expect(canvas.getByText("German")).toBeVisible();
  },
};
