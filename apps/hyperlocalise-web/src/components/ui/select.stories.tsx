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
import { expect, userEvent, waitFor, within } from "storybook/test";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "./select";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./dialog";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Button } from "./button";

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
      <Select
        value={value}
        onValueChange={(next) => {
          if (next) setValue(next);
        }}
        open={open}
        onOpenChange={setOpen}
      >
        <SelectTrigger
          aria-label="Translation model"
          width="lg"
          trailing={source === "openai" ? "Your key" : "Managed"}
        >
          {model ?? "GPT-6 Luna"}
        </SelectTrigger>
        <SelectContent
          width="wide"
          align="end"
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
          <SelectItem value="inherit" label="Use translation default" trailing="GPT-6 Luna">
            Use translation default
          </SelectItem>
          {GROUPS.map((group) => (
            <SelectGroup key={group.id}>
              <SelectLabel>{group.label}</SelectLabel>
              {group.models.map((name) => (
                <SelectItem key={name} label={name} value={group.id + "/" + name}>
                  {name}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      {connecting && <span role="status">Provider setup requested</span>}
    </div>
  );
}

const meta = {
  title: "UI/Select",
  component: Select,
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex gap-4 p-6">
      <Select
        defaultValue="fr"
        items={[
          { value: "fr", label: "French" },
          { value: "de", label: "German" },
          { value: "ja", label: "Japanese" },
        ]}
        open
      >
        <SelectTrigger aria-label="Target locale" trailing="Locale">
          <SelectValue placeholder="Select locale" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>Locales</SelectLabel>
            <SelectItem value="fr" trailing="FR">
              French
            </SelectItem>
            <SelectItem value="de">German</SelectItem>
            <SelectSeparator />
            <SelectItem value="ja">Japanese</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
      <Select defaultValue="review">
        <SelectTrigger aria-label="Job status" size="sm">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="draft">Draft</SelectItem>
          <SelectItem value="review">In review</SelectItem>
        </SelectContent>
      </Select>
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    const popup = within(canvasElement.ownerDocument.body);
    await expect(await popup.findByRole("option", { name: /French/ })).toHaveTextContent("FR");
    await expect(canvas.getByRole("combobox", { name: "Target locale" })).toHaveTextContent(
      "French",
    );
  },
};

/** A long list with a search field, groups and an action below the options. */
export const Searchable: Story = {
  render: () => <ModelPicker />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const trigger = canvas.getByRole("combobox", { name: "Translation model" });
    await userEvent.click(trigger);
    const search = await page.findByPlaceholderText("Search models…");
    await waitFor(() => expect(search).toHaveFocus());
    await expect(page.getAllByRole("option", { name: "GPT-6 Luna" })).toHaveLength(2);
    await userEvent.type(search, "missing");
    await waitFor(() => expect(page.getByText("No models found")).toBeVisible());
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
    await waitFor(() => expect(page.getByPlaceholderText("Search models…")).toHaveFocus());
    await userEvent.tab();
    await waitFor(() => expect(connect).toHaveFocus());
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

export const Widths: Story = {
  render: () => (
    <div className="grid w-96 gap-3 p-6">
      {(["fit", "full"] as const).map((width) => (
        <Select key={width} defaultValue="fr">
          <SelectTrigger width={width} aria-label={width}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="fr">French</SelectItem>
          </SelectContent>
        </Select>
      ))}
      <div className="flex gap-2">
        <Select defaultValue="fr">
          <SelectTrigger width="fill" aria-label="fill">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="fr">French</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline">Add</Button>
      </div>
    </div>
  ),
  play: async ({ canvas }) => {
    const width = (name: string) =>
      canvas.getByRole("combobox", { name }).getBoundingClientRect().width;
    await expect(width("full")).toBeGreaterThan(300);
    await expect(width("fit")).toBeLessThan(150);
    await expect(width("fill")).toBeGreaterThan(200);
  },
};

/** The name shortens first, so the detail and the caret stay inside the trigger. */
export const LongNames: Story = {
  render: () => (
    <div className="w-64 p-6">
      <Select defaultValue="long">
        <SelectTrigger width="full" aria-label="Model" trailing="Managed">
          translation-model-with-a-very-long-name
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="long" trailing="Managed">
            translation-model-with-a-very-long-name
          </SelectItem>
        </SelectContent>
      </Select>
    </div>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const trigger = canvas.getByRole("combobox", { name: "Model" });
    await expect(trigger.scrollWidth).toBeLessThanOrEqual(trigger.clientWidth);
    await userEvent.click(trigger);
    const option = await within(canvasElement.ownerDocument.body).findByRole("option");
    await expect(option.scrollWidth).toBeLessThanOrEqual(option.clientWidth);
  },
};

export const States: Story = {
  render: () => (
    <div className="flex gap-3 p-6">
      <Select>
        <SelectTrigger aria-label="Empty">
          <SelectValue placeholder="Choose a locale" />
        </SelectTrigger>
      </Select>
      <Select>
        <SelectTrigger aria-label="Invalid" aria-invalid>
          <SelectValue placeholder="Choose a locale" />
        </SelectTrigger>
      </Select>
      <Select disabled>
        <SelectTrigger aria-label="Disabled">
          <SelectValue placeholder="Choose a locale" />
        </SelectTrigger>
      </Select>
    </div>
  ),
};

function LongLocaleSelect() {
  return (
    <Select defaultValue="fr">
      <SelectTrigger width="full" aria-label="Locale">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="fr">French</SelectItem>
        {Array.from({ length: 40 }, (_, index) => (
          <SelectItem key={index} value={`locale-${index}`}>
            {`Locale ${index}`}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Choosing an option or pressing Escape closes only the list. */
const checkNestedSelect: Story["play"] = async ({ canvas, canvasElement, userEvent }) => {
  const page = within(canvasElement.ownerDocument.body);
  await userEvent.click(canvas.getByRole("button", { name: "Assign reviewer" }));
  const trigger = await page.findByRole("combobox", { name: "Locale" });
  await userEvent.click(trigger);
  await userEvent.click(await page.findByRole("option", { name: "Locale 2" }));
  await waitFor(() => expect(trigger).toHaveTextContent("Locale 2"));
  await userEvent.click(trigger);
  await waitFor(() => expect(page.getByRole("option", { name: "Locale 2" })).toHaveFocus());
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(page.queryByRole("listbox")).not.toBeInTheDocument());
  await waitFor(() =>
    expect(page.getByRole("dialog", { name: "Assign a reviewer" })).toBeVisible(),
  );
  await waitFor(() => expect(trigger).toHaveFocus());
};

export const InDialog: Story = {
  render: () => (
    <Dialog>
      <DialogTrigger render={<Button variant="outline">Assign reviewer</Button>} />
      <DialogContent>
        <DialogTitle>Assign a reviewer</DialogTitle>
        <DialogDescription>They get a notification.</DialogDescription>
        <LongLocaleSelect />
      </DialogContent>
    </Dialog>
  ),
  play: checkNestedSelect,
};

export const InPopover: Story = {
  render: () => (
    <Popover>
      <PopoverTrigger render={<Button variant="outline">Assign reviewer</Button>} />
      <PopoverContent aria-label="Assign a reviewer">
        <LongLocaleSelect />
      </PopoverContent>
    </Popover>
  ),
  play: checkNestedSelect,
};

/** Opens at the chosen option, clear of the blurred edges where more options wait. */
export const LongList: Story = {
  render: () => (
    <Select defaultValue="Language 40">
      <SelectTrigger aria-label="Language">
        <SelectValue />
      </SelectTrigger>
      <SelectContent maxHeight="medium">
        {Array.from({ length: 80 }, (_, index) => (
          <SelectItem key={index} value={`Language ${index + 1}`}>
            Language {index + 1}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole("combobox", { name: "Language" }));
    const list = await page.findByRole("listbox");
    const option = await page.findByRole("option", { name: "Language 40" });
    await waitFor(async () => {
      const row = option.getBoundingClientRect();
      const area = list.getBoundingClientRect();
      await expect(row.top).toBeGreaterThan(area.top + 30);
      await expect(row.bottom).toBeLessThan(area.bottom - 30);
    });
  },
};

const SCOPES = [
  { value: "all", label: "Everything", hint: "Every string in the files you picked." },
  {
    value: "untranslated",
    label: "Untranslated",
    hint: "Only strings that have no translation yet, so finished work stays as it is.",
  },
];

/** `description` explains an option. The trigger still shows only its name. */
export const Descriptions: Story = {
  render: () => (
    <div className="p-6">
      <Select defaultValue="all" items={SCOPES}>
        <SelectTrigger aria-label="Scope" width="xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent width="content" alignItemWithTrigger={false}>
          {SCOPES.map((scope) => (
            <SelectItem key={scope.value} value={scope.value} description={scope.hint}>
              {scope.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("combobox", { name: "Scope" }));
    await userEvent.click(await body.findByRole("option", { name: /Untranslated/ }));
    await waitFor(() =>
      expect(canvas.getByRole("combobox", { name: "Scope" })).toHaveTextContent(/^Untranslated$/),
    );
  },
};

/** `ghost` for a value edited in place, `active` for a filter that is on. */
export const Variants: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-4 p-6">
      <Select defaultValue="Open">
        <SelectTrigger aria-label="Status" variant="ghost" size="sm" width="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="Open">Open</SelectItem>
        </SelectContent>
      </Select>
      <Select defaultValue="Medium">
        <SelectTrigger aria-label="Priority" variant="ghost" size="compact" tone="subtle">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="Medium">Medium</SelectItem>
        </SelectContent>
      </Select>
      <Select defaultValue="Status: Preferred">
        <SelectTrigger aria-label="Filter" active>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="Status: Preferred">Status: Preferred</SelectItem>
        </SelectContent>
      </Select>
      <Select defaultValue="zh-Hant-HK">
        <SelectTrigger aria-label="Locale" size="sm" width="xs" font="mono" textSize="xsmall">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="zh-Hant-HK">zh-Hant-HK</SelectItem>
        </SelectContent>
      </Select>
    </div>
  ),
};
