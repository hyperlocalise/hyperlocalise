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
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { ModelPicker, type ModelGroup } from "./model-picker";

const GROUPS: ModelGroup[] = [
  {
    key: "managed",
    label: "Managed · Workspace credits",
    models: [
      { key: "managed:luna", name: "GPT-6 Luna", provider: "openai", source: "managed" },
      {
        key: "managed:sonnet",
        name: "Claude Sonnet 4.6",
        provider: "anthropic",
        source: "managed",
      },
    ],
  },
  {
    key: "machine-translation",
    label: "Machine translation · Workspace credits",
    models: [{ key: "managed:lara", name: "Lara", provider: "lara", source: "managed" }],
    note: "Lara is billed per source character, for each target language.",
  },
  {
    key: "openai",
    label: "Your OpenAI key · ••••8F2A",
    models: [{ key: "own:luna", name: "GPT-6 Luna", provider: "openai", source: "byok" }],
  },
];
const LUNA = GROUPS[0]!.models[0]!;

const meta = {
  title: "Packages/AI/Choosing models/Model Picker",
  component: ModelPicker,
  tags: ["autodocs"],
  argTypes: {
    value: { control: false },
    groups: { control: false },
    defaultOption: { control: false },
    open: { control: false },
  },
  args: {
    label: "Translation",
    value: LUNA,
    groups: GROUPS,
    onChange: fn(),
    onConnectProvider: fn(),
  },
  render: function Picker(args) {
    const [key, setKey] = useState<string | null>(
      args.defaultOption?.selected ? null : args.value.key,
    );
    const models = args.groups.flatMap((group) => group.models);
    return (
      <ModelPicker
        {...args}
        value={models.find((model) => model.key === key) ?? args.value}
        defaultOption={
          args.defaultOption ? { ...args.defaultOption, selected: key === null } : undefined
        }
        onChange={(next) => {
          setKey(next);
          args.onChange(next);
        }}
      />
    );
  },
} satisfies Meta<typeof ModelPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openPicker(canvas: { getByRole: typeof screen.getByRole }) {
  await userEvent.click(canvas.getByRole("combobox"));
  await waitFor(() => expect(screen.getByPlaceholderText("Search models…")).toBeVisible());
}

/** Open it to see the models, grouped by who pays for them. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("combobox", { name: "Translation, GPT-6 Luna, Managed" }),
    ).toBeVisible();
  },
};

/** For people who may not change the model. */
export const Disabled: Story = { args: { disabled: true } };

/** The same model is listed once for each way to pay for it. */
export const PickOwnKey: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas }) => {
    await openPicker(canvas);
    await userEvent.click(screen.getAllByRole("option", { name: "GPT-6 Luna" })[1]!);
    await expect(args.onChange).toHaveBeenLastCalledWith("own:luna");
    await expect(
      await canvas.findByRole("combobox", { name: "Translation, GPT-6 Luna, Your key" }),
    ).toBeVisible();
  },
};

export const WithNote: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    await openPicker(canvas);
    await expect(screen.getByRole("option", { name: "Lara" })).toHaveAccessibleDescription(
      "Lara is billed per source character, for each target language.",
    );
  },
};

/** `defaultOption` for a task that can follow a setting made elsewhere. */
export const FollowsDefault: Story = {
  args: {
    label: "Model for this job",
    defaultOption: { label: "Use translation default", modelName: "GPT-6 Luna", selected: true },
  },
  play: async ({ args, canvas }) => {
    await openPicker(canvas);
    await userEvent.click(screen.getByRole("option", { name: "Claude Sonnet 4.6" }));
    await expect(args.onChange).toHaveBeenLastCalledWith("managed:sonnet");
    await openPicker(canvas);
    await userEvent.click(screen.getByRole("option", { name: /Use translation default/ }));
    await expect(args.onChange).toHaveBeenLastCalledWith(null);
  },
};

export const NothingFound: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    await openPicker(canvas);
    await userEvent.type(screen.getByPlaceholderText("Search models…"), "zzz");
    await waitFor(() => expect(screen.getByText("No models found")).toBeVisible());
  },
};

export const ConnectProvider: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas }) => {
    await openPicker(canvas);
    await userEvent.click(screen.getByRole("button", { name: "Connect a provider" }));
    await expect(args.onConnectProvider).toHaveBeenCalledOnce();
    await waitFor(() =>
      expect(canvas.getByRole("combobox")).toHaveAttribute("aria-expanded", "false"),
    );
  },
};

export const CannotConnect: Story = {
  tags: ["!autodocs"],
  args: { onConnectProvider: undefined },
  play: async ({ canvas }) => {
    await openPicker(canvas);
    await expect(
      screen.queryByRole("button", { name: "Connect a provider" }),
    ).not.toBeInTheDocument();
  },
};
