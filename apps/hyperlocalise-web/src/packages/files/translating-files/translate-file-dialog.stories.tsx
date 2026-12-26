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
import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent } from "storybook/test";
import { RobotIcon } from "@phosphor-icons/react";

import { FailureNotice } from "@/components/ui/failure-notice";
import { OptionCheckbox, OptionRow, OptionSelect } from "@/components/ui/option-row";

import { TranslateFileDialog } from "./translate-file-dialog";

const MANY_LOCALES = [
  "da-DK",
  "de-DE",
  "fil-PH",
  "fr-FR",
  "ja-JP",
  "ko-KR",
  "nl-NL",
  "th-TH",
  "vi-VN",
  "zh-CN",
];

const MODEL_MENU = (
  <OptionSelect
    label="Model for this job"
    value="default"
    options={[{ value: "default", label: "Workspace default", icon: <RobotIcon /> }]}
    onValueChange={() => undefined}
  />
);

/** Keeps the choices, which the app does on the page. */
function TranslateFile(props: ComponentProps<typeof TranslateFileDialog>) {
  const [selectedLocales, setSelectedLocales] = useState(props.selectedLocales);
  const [pretranslation, setPretranslation] = useState(props.pretranslation);
  return (
    <TranslateFileDialog
      {...props}
      selectedLocales={selectedLocales}
      onSelectedLocalesChange={setSelectedLocales}
      pretranslation={pretranslation}
      onPretranslationChange={setPretranslation}
    />
  );
}

const meta = {
  title: "Packages/Files/Translating files/Translate File Dialog",
  component: TranslateFileDialog,
  render: (args) => <TranslateFile {...args} />,
  parameters: { layout: "centered" },
  args: {
    open: true,
    onOpenChange: fn(),
    sourcePath: "marketing/home.json",
    sourceLocale: "en-US",
    targetLocales: MANY_LOCALES,
    selectedLocales: MANY_LOCALES,
    onSelectedLocalesChange: fn(),
    pretranslation: "project",
    onPretranslationChange: fn(),
    pretranslationOptions: (
      <OptionRow label="AI translation">
        <OptionCheckbox checked onCheckedChange={() => undefined}>
          Strings without a memory match go to AI
        </OptionCheckbox>
      </OptionRow>
    ),
    model: { property: MODEL_MENU },
    onSubmit: fn(),
  },
} satisfies Meta<typeof TranslateFileDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const submitButton = () => screen.getByRole("button", { name: "Translate with agent" });

export const ManyLocales: Story = {
  play: async ({ args }) => {
    await expect(
      await screen.findByRole("dialog", { name: "Translate with agent" }),
    ).toBeInTheDocument();
    const locales = screen.getByRole("button", { name: /^Target languages:/ });
    await expect(locales).toHaveTextContent("All 10 languages");
    await userEvent.click(locales);
    await userEvent.click(await screen.findByRole("option", { name: "Clear" }));
    await expect(submitButton()).toBeDisabled();
    await expect(screen.getByText("Choose at least one target language.")).toBeInTheDocument();
    await userEvent.type(await screen.findByPlaceholderText("Search languages"), "japan");
    await userEvent.click(await screen.findByRole("option", { name: /Japanese \(Japan\)/ }));
    await userEvent.keyboard("{Escape}");
    await expect(locales).toHaveTextContent("Japanese (Japan)");
    await userEvent.click(submitButton());
    await expect(args.onSubmit).toHaveBeenCalled();
  },
};

/** This job's own settings show as more rows. */
export const PretranslationForThisJob: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("combobox", { name: "Pre-translation" }));
    await userEvent.click(await screen.findByRole("option", { name: "Change for this job" }));
    await expect(
      await screen.findByRole("checkbox", { name: /Strings without a memory match go to AI/ }),
    ).toBeChecked();
  },
};

/** A long path, a model whose key is gone, and what it costs. */
export const WorstCase: Story = {
  args: {
    sourcePath:
      "_posts/en/2026/hyperlocalise-featured-in-startmate-launchpad-club-with-the-other-founders.md",
    pretranslation: "none",
    model: {
      property: MODEL_MENU,
      error: "The key for this model was removed. Choose another model.",
      note: "This engine doesn't read your guidelines, glossaries or string context.",
      cost: {
        state: "ready",
        costUsd: 25.68,
        credit: { level: "left", enough: false, leftUsd: 14.3, grantedUsd: 50 },
      },
    },
  },
};

export const Creating: Story = { args: { creating: true } };

export const CreateFails: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't create the translation job"
        reason="Job queue is unavailable"
        onDismiss={() => undefined}
      />
    ),
  },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent("Job queue is unavailable");
  },
};

export const NoTargetLocales: Story = {
  args: { targetLocales: [], selectedLocales: [] },
  play: async () => {
    await expect(
      await screen.findByText(/Add target languages in project settings/),
    ).toBeInTheDocument();
    await expect(screen.queryByRole("button", { name: "Translate with agent" })).toBeNull();
  },
};

export const UnsupportedFormat: Story = {
  args: { sourcePath: "design/hero.psd", problem: "unsupported_format" },
  play: async () => {
    await expect(await screen.findByText(/format is not supported/)).toBeInTheDocument();
  },
};
