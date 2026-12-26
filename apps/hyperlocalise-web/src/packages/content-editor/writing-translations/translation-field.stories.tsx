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
import { expect, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";

import { analyzeCatMessageFormat } from "@/packages/strings/showing-messages/message-format";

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
