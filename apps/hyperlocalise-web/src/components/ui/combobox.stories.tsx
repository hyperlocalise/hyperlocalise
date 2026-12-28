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
import { expect, waitFor, within } from "storybook/test";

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
} from "./combobox";
import { Box } from "./layout/box";

type Locale = { code: string; name: string };
const LOCALES: Locale[] = [
  { code: "fr-FR", name: "French (France)" },
  { code: "de-DE", name: "German (Germany)" },
  { code: "ja-JP", name: "Japanese (Japan)" },
  { code: "pt-BR", name: "Portuguese (Brazil)" },
  { code: "vi-VN", name: "Vietnamese (Vietnam)" },
];
const ITEM_PROPS = {
  items: LOCALES,
  itemToValue: (locale: Locale) => locale.code,
  itemToLabel: (locale: Locale) => locale.name,
  itemToKeywords: (locale: Locale) => [locale.code],
};

function LocaleOptions() {
  return (
    <ComboboxContent>
      <ComboboxEmpty>No locales found</ComboboxEmpty>
      <ComboboxList>
        {(locale: Locale) => (
          <ComboboxItem key={locale.code} value={locale}>
            {locale.name}
          </ComboboxItem>
        )}
      </ComboboxList>
    </ComboboxContent>
  );
}

function MultipleLocales({
  options = LOCALES,
  initial = LOCALES.slice(0, 2),
  maxHeight,
}: {
  options?: Locale[];
  initial?: Locale[];
  maxHeight?: "small";
}) {
  const [value, setValue] = useState<Locale[]>(initial);
  return (
    <Box maxWidth="step">
      <Combobox {...ITEM_PROPS} items={options} multiple value={value} onValueChange={setValue}>
        <ComboboxChips maxHeight={maxHeight}>
          <ComboboxValue>
            {value.map((locale) => (
              <ComboboxChip key={locale.code} value={locale} removeLabel={`Remove ${locale.name}`}>
                {locale.name}
              </ComboboxChip>
            ))}
          </ComboboxValue>
          <ComboboxChipsInput aria-label="Target languages" />
        </ComboboxChips>
        <LocaleOptions />
      </Combobox>
    </Box>
  );
}

const meta = {
  title: "UI/Combobox",
  component: Combobox,
  tags: ["autodocs"],
  args: { ...ITEM_PROPS, disabled: false },
  argTypes: {
    items: { control: false },
    itemToValue: { control: false },
    itemToLabel: { control: false },
    itemToKeywords: { control: false },
    multiple: { control: false },
    value: { control: false },
    defaultValue: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof Combobox<Locale>>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * One value from a list that is long enough to search. `itemToKeywords` finds an item by more than
 * its name, such as a locale by its code.
 */
export const Default: Story = {
  render: ({ disabled }) => (
    <div className="w-96">
      <Combobox {...ITEM_PROPS} disabled={disabled} defaultValue={LOCALES[0]}>
        <ComboboxInput
          aria-label="Source language"
          disabled={disabled}
          showClear
          clearLabel="Clear"
        />
        <LocaleOptions />
      </Combobox>
    </div>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const input = canvas.getByRole("combobox", { name: "Source language" });
    await expect(input).toHaveValue("French (France)");
    await userEvent.clear(input);
    await userEvent.type(input, "ja-JP");
    await userEvent.click(await page.findByRole("option", { name: "Japanese (Japan)" }));
    await waitFor(() => expect(input).toHaveValue("Japanese (Japan)"));
    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(input).toHaveValue("");
    await userEvent.type(input, "zz");
    await waitFor(() => expect(page.getByText("No locales found")).toBeVisible());
  },
};

/** Not valid, and disabled. Set `disabled` on both the `Combobox` and its input. */
export const States: Story = {
  render: () => (
    <div className="flex w-96 flex-col gap-4">
      <Combobox {...ITEM_PROPS} defaultValue={LOCALES[0]}>
        <ComboboxInput aria-invalid aria-label="Invalid locale" />
        <LocaleOptions />
      </Combobox>
      <Combobox {...ITEM_PROPS} defaultValue={LOCALES[0]} disabled>
        <ComboboxInput aria-label="Disabled locale" disabled />
        <LocaleOptions />
      </Combobox>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox", { name: "Invalid locale" })).toBeInvalid();
    await expect(canvas.getByRole("combobox", { name: "Disabled locale" })).toBeDisabled();
  },
};

/** Several values, shown as chips. Each chip needs a `removeLabel` that says what it removes. */
export const Multiple: Story = {
  render: () => <MultipleLocales />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const input = canvas.getByRole("combobox", { name: "Target languages" });
    await userEvent.type(input, "port");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await canvas.findByRole("button", { name: "Remove Portuguese (Brazil)" });
    await userEvent.click(canvas.getByRole("button", { name: "Remove French (France)" }));
    await waitFor(() =>
      expect(canvas.queryByRole("button", { name: "Remove French (France)" })).toBeNull(),
    );
    await userEvent.click(input);
    await expect(await page.findByRole("option", { name: "German (Germany)" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};

const MANY_LOCALES: Locale[] = [
  ...LOCALES,
  { code: "es-ES", name: "Spanish (Spain)" },
  { code: "es-MX", name: "Spanish (Mexico)" },
  { code: "it-IT", name: "Italian (Italy)" },
  { code: "ko-KR", name: "Korean (South Korea)" },
  { code: "nl-NL", name: "Dutch (Netherlands)" },
  { code: "pl-PL", name: "Polish (Poland)" },
  { code: "sv-SE", name: "Swedish (Sweden)" },
  { code: "th-TH", name: "Thai (Thailand)" },
  { code: "tr-TR", name: "Turkish (Türkiye)" },
  { code: "uk-UA", name: "Ukrainian (Ukraine)" },
];

/** Many values, in a dialog or a filter bar where the field must stay small. The chips scroll. */
export const ManyValues: Story = {
  render: () => <MultipleLocales options={MANY_LOCALES} initial={MANY_LOCALES} maxHeight="small" />,
  play: async ({ canvas }) => {
    const input = canvas.getByRole("combobox", { name: "Target languages" });
    const chips = input.closest('[data-slot="combobox-chips"]')!;
    await expect(chips.clientHeight).toBeLessThan(chips.scrollHeight);
  },
};
