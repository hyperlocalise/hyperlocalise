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
import { CopyIcon, MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react/ssr";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { Button } from "./button";
import { Field, FieldGroup, FieldLabel } from "./field";
import { Box } from "./layout/box";
import { Input } from "./input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "./input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";

const meta = { title: "UI/Control Sizing" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const sizes = [
  { size: "compact", label: "Compact", height: 28, icon: "icon-compact", addon: "icon-xs" },
  { size: "sm", label: "Small", height: 32, icon: "icon-sm", addon: "icon-xs" },
  { size: "default", label: "Default", height: 36, icon: "icon", addon: "icon-compact" },
  { size: "lg", label: "Large", height: 40, icon: "icon-lg", addon: "icon-sm" },
] as const;

const locales = [
  { value: "zh-Hant-HK", label: "Chinese (Traditional, Hong Kong)" },
  { value: "fr", label: "French" },
];

export const MixedRows: Story = {
  render: () => (
    <div className="grid gap-6 p-6">
      <div className="grid gap-6 sm:grid-cols-2">
        {sizes.map(({ size, label, icon, addon }) => (
          <section key={size} aria-label={label} className="grid min-w-0 gap-3">
            <h2 className="font-medium">{label}</h2>
            <div
              role="toolbar"
              aria-label="Translation filters"
              className="flex items-center gap-2"
            >
              <Button size={size} variant="outline">
                <MagnifyingGlassIcon data-icon="inline-start" aria-hidden />
                Search
              </Button>
              <Input size={size} aria-label="Search strings" placeholder="Search strings" />
              <Select items={locales} defaultValue="zh-Hant-HK">
                <SelectTrigger size={size} aria-label="Locale" className="w-28 shrink-0">
                  <SelectValue className="min-w-0">
                    {({ value }) => (
                      <span className="truncate">
                        {locales.find((locale) => locale.value === value)?.label}
                      </span>
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {locales.map(({ value, label }) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <Button size={icon} variant="outline" aria-label="Add locale">
                <PlusIcon aria-hidden />
              </Button>
            </div>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor={`callback-${size}`}>Callback URL</FieldLabel>
                <div className="flex items-center gap-2">
                  <InputGroup size={size}>
                    <InputGroupInput
                      id={`callback-${size}`}
                      size={size}
                      defaultValue="https://example.com/translation/workflows/callback"
                    />
                    <InputGroupAddon align="inline-end">
                      <InputGroupButton size={addon} aria-label="Copy callback URL">
                        <CopyIcon aria-hidden />
                      </InputGroupButton>
                    </InputGroupAddon>
                  </InputGroup>
                  <Button size={size} disabled>
                    Save changes
                  </Button>
                </div>
              </Field>
            </FieldGroup>
          </section>
        ))}
      </div>
      <Box maxWidth="form">
        <FieldGroup>
          <Field invalid>
            <FieldLabel htmlFor="inline-name">Inline name</FieldLabel>
            <Input
              id="inline-name"
              variant="inline"
              aria-invalid
              defaultValue="Name already in use"
            />
          </Field>
          <Field disabled>
            <FieldLabel htmlFor="locked-name">Locked name</FieldLabel>
            <Input id="locked-name" disabled defaultValue="Translation workflow" />
          </Field>
        </FieldGroup>
      </Box>
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    for (const { label, height } of sizes) {
      const row = within(canvas.getByRole("region", { name: label }));
      const toolbar = within(row.getByRole("toolbar"));
      const action = toolbar.getByRole("button", { name: "Search" });
      const input = toolbar.getByRole("textbox");
      const select = toolbar.getByRole("combobox");
      const iconButton = toolbar.getByRole("button", { name: "Add locale" });
      const groupedInput = row.getByRole("textbox", { name: "Callback URL" });
      const copy = row.getByRole("button", { name: "Copy callback URL" });
      const save = row.getByRole("button", { name: "Save changes" });
      const group = groupedInput.closest("[data-slot=input-group]");
      const actionTop = action.getBoundingClientRect().top;

      for (const control of [action, input, select, iconButton]) {
        await expect(control.getBoundingClientRect().height).toBe(height);
        await expect(control.getBoundingClientRect().top).toBe(actionTop);
      }

      await expect(iconButton.getBoundingClientRect().width).toBe(height);
      await expect(group?.getBoundingClientRect().height).toBe(height);
      await expect(group?.getBoundingClientRect().top).toBe(save.getBoundingClientRect().top);
      await expect(save).toBeDisabled();

      await userEvent.click(input);
      await userEvent.tab();
      await expect(select).toHaveFocus();
      await userEvent.tab();
      await expect(iconButton).toHaveFocus();
      await userEvent.tab();
      await expect(groupedInput).toHaveFocus();
      await userEvent.tab();
      await expect(copy).toHaveFocus();
    }

    const inline = canvas.getByRole("textbox", { name: "Inline name" });
    await userEvent.tab();
    await expect(inline).toHaveFocus();
    await expect(inline).toHaveAttribute("aria-invalid", "true");
    await expect(inline.getBoundingClientRect().height).toBe(32);
    await expect(canvas.getByRole("textbox", { name: "Locked name" })).toBeDisabled();
  },
};
