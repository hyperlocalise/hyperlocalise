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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { ModelPicker, type ModelOption } from "@/packages/ai/choosing-models/model-picker";

import { DefaultModels, type ModelTask } from "./default-models";

const MODELS: ModelOption[] = [
  { key: "luna", name: "GPT-6 Luna", provider: "openai", source: "managed" },
  { key: "sonnet", name: "Claude Sonnet 4.6", provider: "anthropic", source: "managed" },
];

const TASKS: ModelTask<string>[] = [
  {
    id: "translation",
    label: "Translation",
    description: "File and batch translations, including automations.",
  },
  { id: "ask", label: "Ask", description: "Chat and workspace questions." },
  { id: "coding", label: "Coding", description: "Repository changes and coding automations." },
];

function Example({ onChange }: { onChange: (task: string, model: string) => Promise<unknown> }) {
  const [chosen, setChosen] = useState<Record<string, string>>({});
  return (
    <DefaultModels
      tasks={TASKS}
      onChange={async (task, model: string) => {
        await onChange(task, model);
        setChosen((current) => ({ ...current, [task]: model }));
      }}
      renderPicker={(task, { isSaving, onChange: choose }) => (
        <ModelPicker
          label={task.label}
          value={MODELS.find(({ key }) => key === chosen[task.id]) ?? MODELS[0]!}
          groups={[{ key: "managed", label: "Managed · Workspace credits", models: MODELS }]}
          disabled={isSaving}
          onChange={(key) => key && choose(key)}
        />
      )}
    />
  );
}

const meta = {
  title: "Packages/AI/Setting default models/DefaultModels",
  component: Example,
  tags: ["autodocs"],
  args: { onChange: fn(async () => {}) },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

async function chooseSonnet(canvas: { getByRole: typeof screen.getByRole }) {
  await userEvent.click(canvas.getByRole("combobox", { name: /^Translation/ }));
  await userEvent.click(await screen.findByRole("option", { name: "Claude Sonnet 4.6" }));
}

export const Default: Story = {};

/** The task says that its model was saved. */
export const Saved: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas }) => {
    await chooseSonnet(canvas);
    await expect(args.onChange).toHaveBeenCalledWith("translation", "sonnet");
    const saved = await canvas.findByText("Saved");
    await waitFor(() => expect(saved).toBeVisible());
    await expect(canvas.getByRole("combobox", { name: /^Translation/ })).toHaveTextContent(
      "Claude Sonnet 4.6",
    );
  },
};

/** The model stays as it was, and its task says why. */
export const NotSaved: Story = {
  tags: ["!autodocs"],
  args: { onChange: fn(() => Promise.reject(new Error("offline"))) },
  play: async ({ canvas }) => {
    await chooseSonnet(canvas);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save this model");
    await expect(canvas.getByRole("combobox", { name: /^Translation/ })).toHaveTextContent(
      "GPT-6 Luna",
    );
  },
};
