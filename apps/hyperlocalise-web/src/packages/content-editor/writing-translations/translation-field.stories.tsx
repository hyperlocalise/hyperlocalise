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
import { expect, userEvent, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";

import { analyzeCatMessageFormat } from "@/packages/strings/showing-messages/message-format";

import { ShowSpacesProvider } from "@/packages/strings/showing-messages/hidden-character-marks";

import { ContentEditorIcuStructureSummary } from "./icu-structure";
import { ContentEditorTargetEditor } from "./translation-field";

function Example({
  value: initial,
  ...props
}: Omit<React.ComponentProps<typeof ContentEditorTargetEditor>, "onChange">) {
  const [value, setValue] = useState(initial);
  return (
    <Box padding="3u">
      <ContentEditorTargetEditor {...props} value={value} onChange={setValue} />
    </Box>
  );
}

const meta = {
  title: "CAT/Translation Field",
  component: Example,
  args: { locale: "de-DE" },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPlaceholders: Story = {
  args: {
    sourceText: "Welcome back, {name}! You have {count} new messages.",
    value: "Willkommen zurück, {name}!",
    messageFormat: "icu",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Required tokens")).toBeVisible();
  },
};

/** F8 inserts what the translation still lacks, or puts tags around the selected words. */
export const InsertTags: Story = {
  args: {
    sourceText: "<b>{name}</b> bought 3 tickets for {event}",
    value: "",
    messageFormat: "icu",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByRole("textbox");
    await userEvent.click(field);
    await userEvent.keyboard("{F8}{F8}{F8}");
    await expect(field).toHaveTextContent("<b>{name}</b>");
    await expect(
      canvas.getByRole("button", { name: "Insert all missing tags and placeholders" }),
    ).toBeEnabled();
    await userEvent.click(
      canvas.getByRole("button", { name: "Insert all missing tags and placeholders" }),
    );
    await expect(field).toHaveTextContent("<b>{name}</b>{event}");
  },
};

export const Empty: Story = {
  args: { sourceText: "Save changes", value: "" },
};

export const LongTextOverTheLimit: Story = {
  args: {
    sourceText: "Delete this workspace permanently?",
    value:
      "Möchten Sie diesen Arbeitsbereich einschließlich aller Rechtsschutzversicherungsgesellschaften dauerhaft löschen?",
    maxLength: 40,
  },
};

export const RightToLeft: Story = {
  args: { sourceText: "Delete {file}?", value: "هل تريد حذف {file}؟", messageFormat: "icu" },
};

export const Disabled: Story = {
  args: { sourceText: "Save changes", value: "Änderungen speichern", disabled: true },
};

/** Characters that look like a space, or like nothing, are always marked. Point at one for its name. */
export const HiddenCharacters: Story = {
  args: {
    sourceText: "100\u00a0km, 20\u202f%",
    value:
      "100\u00a0km und 20\u202f% von Zero\u200bWidth,\tDonau\u00addampf\u00adschiff\u200e und Ende",
    locale: "de-DE",
  },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByRole("textbox");
    await expect(canvasElement.querySelectorAll("[data-hidden-character]")).toHaveLength(7);
  },
};

/** With "Spaces and line breaks" on in the View menu. */
export const SpacesAndLineBreaks: Story = {
  args: {
    sourceText: "Two  lines",
    value: "Zwei  Leerzeichen, 100\u00a0km \n\nund eine\u3000Zeile",
  },
  decorators: [
    (Story) => (
      <ShowSpacesProvider value>
        <Story />
      </ShowSpacesProvider>
    ),
  ],
};

export const PluralStructure: Story = {
  args: Empty.args,
  render: () => (
    <Box padding="3u">
      <ContentEditorIcuStructureSummary
        blocks={
          analyzeCatMessageFormat(
            "{count, plural, one {# file} few {# files} many {# files} other {# files}}",
          ).icuBlocks
        }
      />
    </Box>
  ),
};
