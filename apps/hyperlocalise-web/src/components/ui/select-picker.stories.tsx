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
import { PlusCircleIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within, waitFor } from "storybook/test";

import {
  SelectPicker,
  SelectPickerTrigger,
  SelectPickerContent,
  SelectPickerGroup,
  SelectPickerLabel,
  SelectPickerItem,
} from "./select-picker";

const GROUPS = [
  {
    id: "managed",
    label: "Managed · Workspace credits",
    models: ["GPT-6 Luna", "GPT-6 Astra", "GPT-5.4 Mini", "Claude Sonnet 4.6"],
  },
  { id: "openai", label: "Your OpenAI key · •••• 8F2A", models: ["GPT-6 Luna", "GPT-5.4 Mini"] },
];
function ModelPicker() {
  const [value, setValue] = useState("inherit");
  const [open, setOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [source, model] = value.split("/");
  return (
    <div className="flex justify-center p-6">
      <SelectPicker
        value={value}
        onValueChange={(next) => {
          if (next) setValue(next);
        }}
        open={open}
        onOpenChange={setOpen}
      >
        <SelectPickerTrigger
          aria-label="Translation model"
          className="h-[38px] w-74 max-w-full"
          trailing={source === "openai" ? "Your key" : "Managed"}
        >
          {model ?? "GPT-6 Luna"}
        </SelectPickerTrigger>
        <SelectPickerContent
          searchPlaceholder="Search models…"
          empty="No models found"
          footer={
            <button
              type="button"
              className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 font-medium hover:bg-primary-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              onClick={() => {
                setOpen(false);
                setConnecting(true);
              }}
            >
              <PlusCircleIcon aria-hidden className="size-4" />
              Connect a provider
            </button>
          }
        >
          <SelectPickerItem value="inherit" label="Use translation default" trailing="GPT-6 Luna">
            Use translation default
          </SelectPickerItem>
          {GROUPS.map((group) => (
            <SelectPickerGroup key={group.id}>
              <SelectPickerLabel>{group.label}</SelectPickerLabel>
              {group.models.map((name) => (
                <SelectPickerItem key={name} label={name} value={group.id + "/" + name}>
                  {name}
                </SelectPickerItem>
              ))}
            </SelectPickerGroup>
          ))}
        </SelectPickerContent>
      </SelectPicker>
      {connecting && <span role="status">Provider setup requested</span>}
    </div>
  );
}

export default { title: "UI/Select Picker", component: ModelPicker } satisfies Meta<
  typeof ModelPicker
>;
export const Searchable: StoryObj<typeof ModelPicker> = {
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByRole("combobox", { name: "Translation model" });
    await userEvent.click(trigger);
    const search = await page.findByPlaceholderText("Search models…");
    await waitFor(() => expect(search).toHaveFocus());
    await expect(page.getAllByRole("option", { name: "GPT-6 Luna" })).toHaveLength(2);
    await userEvent.type(search, "missing");
    await expect(await page.findByText("No models found")).toBeVisible();
    await userEvent.clear(search);
    await userEvent.type(search, "Astra");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(trigger).toHaveTextContent("GPT-6 Astra"));
    await userEvent.click(trigger);
    await userEvent.keyboard("{Escape}");
    await expect(trigger).toHaveTextContent("GPT-6 Astra");
    await userEvent.click(trigger);
    const matches = await page.findAllByRole("option", { name: "GPT-6 Luna" });
    await userEvent.click(matches[1]!);
    await expect(trigger).toHaveTextContent("Your key");
    await userEvent.click(trigger);
    const connect = await page.findByRole("button", { name: "Connect a provider" });
    await userEvent.tab();
    await expect(connect).toHaveFocus();
    await userEvent.tab({ shift: true });
    await expect(page.getByPlaceholderText("Search models…")).toHaveFocus();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("status")).toHaveTextContent("Provider setup requested");
    await expect(trigger).toHaveTextContent("Your key");
    await userEvent.click(trigger);
    await userEvent.click(await page.findByRole("option", { name: /Use translation default/ }));
    await expect(trigger).toHaveTextContent("Managed");
    await expect(trigger).toHaveTextContent("GPT-6 Luna");
  },
};
