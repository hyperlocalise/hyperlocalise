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

import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { ModelPicker, type ModelOption } from "@/packages/ai/choosing-models/model-picker";

import { LanguageModels } from "./language-models";

const MODELS: ModelOption[] = [
  { key: "luna", name: "GPT-6 Luna", provider: "openai", source: "managed" },
  { key: "sonnet", name: "Claude Sonnet 4.6", provider: "anthropic", source: "managed" },
];

function Example({
  initial,
  canManage = true,
  onSave,
}: {
  initial: Record<string, string>;
  canManage?: boolean;
  onSave: (locale: string, model: string | null) => Promise<unknown>;
}) {
  const [models, setModels] = useState(initial);
  const save = async (locale: string, model: string | null) => {
    await onSave(locale, model);
    setModels(({ [locale]: _previous, ...others }) =>
      model ? { ...others, [locale]: model } : others,
    );
  };
  return (
    <ViewOnlyFields when={!canManage}>
      <LanguageModels
        locales={Object.keys(models)}
        defaultModel="GPT-6 Luna"
        canManage={canManage}
        onAdd={(locale) => save(locale, "luna")}
        onChange={(locale, model: string) => save(locale, model)}
        onRemove={(locale) => save(locale, null)}
        renderPicker={({ locale, label }, { isSaving, onChange }) => (
          <ModelPicker
            label={label}
            variant="pill"
            showCaret
            value={MODELS.find(({ key }) => key === models[locale]) ?? MODELS[0]!}
            groups={[{ key: "managed", label: "Managed · Workspace credits", models: MODELS }]}
            disabled={isSaving}
            onChange={(key) => key && onChange(key)}
          />
        )}
      />
    </ViewOnlyFields>
  );
}

const meta = {
  title: "Packages/AI/Setting default models/LanguageModels",
  component: Example,
  tags: ["autodocs"],
  args: {
    initial: {
      "ja-JP": "sonnet",
      fr: "luna",
      "ar-SA": "sonnet",
      "de-DE": "luna",
      "ko-KR": "sonnet",
      "pt-BR": "luna",
      "th-TH": "sonnet",
      "vi-VN": "sonnet",
      "zh-Hant-TW": "sonnet",
    },
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** No language has a model of its own yet. */
export const Empty: Story = { args: { initial: {} } };

/** Someone who may not change it sees the models. */
export const ReadOnly: Story = { args: { canManage: false } };

/** Found by name, saved at once, and gone from the list of languages to add. */
export const Added: Story = {
  tags: ["!autodocs"],
  args: { initial: {} },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add language" }));
    await userEvent.type(await screen.findByPlaceholderText(/Search languages/), "de-DE");
    await userEvent.click(await screen.findByRole("option", { name: /German/ }));
    await expect(args.onSave).toHaveBeenCalledWith("de-DE", "luna");
    await waitFor(() => expect(canvas.getByRole("combobox", { name: /German/ })).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Add language" }));
    await userEvent.type(await screen.findByPlaceholderText(/Search languages/), "de-DE");
    await expect(await screen.findByText("No language found")).toBeInTheDocument();
  },
};

/** A code that isn't in the list can be typed. */
export const TypedCode: Story = {
  tags: ["!autodocs"],
  args: { initial: {} },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add language" }));
    await userEvent.type(await screen.findByPlaceholderText(/Search languages/), "gsw-ch");
    await userEvent.click(await screen.findByRole("option", { name: /gsw-CH/ }));
    await expect(args.onSave).toHaveBeenCalledWith("gsw-CH", "luna");
  },
};

/** The language goes back to the translation model. */
export const Removed: Story = {
  tags: ["!autodocs"],
  play: async ({ args, canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: /Use the translation default.*French/ }),
    );
    await expect(args.onSave).toHaveBeenCalledWith("fr", null);
    await waitFor(() =>
      expect(canvas.queryByRole("combobox", { name: /French/ })).not.toBeInTheDocument(),
    );
  },
};

/** The model stays as it was, and the section says why. */
export const NotSaved: Story = {
  tags: ["!autodocs"],
  args: { onSave: fn(() => Promise.reject(new Error("offline"))) },
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: /Use the translation default.*French/ }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save this model");
    await expect(canvas.getByRole("combobox", { name: /French/ })).toBeVisible();
  },
};
