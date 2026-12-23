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
import { expect } from "storybook/test";

import { Rows } from "./layout/rows";
import { Textarea } from "./textarea";

const meta = {
  title: "UI/Textarea",
  component: Textarea,
  tags: ["autodocs"],
  args: {
    "aria-label": "Translation instructions",
    placeholder: "Keep product names untranslated.",
  },
  argTypes: {
    placeholder: { control: "text" },
    disabled: { control: "boolean" },
    readOnly: { control: "boolean" },
  },
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Several lines of text. The field grows with what people type. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const textarea = canvas.getByLabelText("Translation instructions");
    await userEvent.type(textarea, "Use a concise, neutral tone.");
    await expect(textarea).toHaveValue("Use a concise, neutral tone.");
  },
};

/** Not valid, disabled, and read only. Text that can be read only can still be copied. */
export const States: Story = {
  render: () => (
    <Rows spacing="2u">
      <Textarea aria-invalid aria-label="Glossary note" defaultValue="Missing locale guidance." />
      <Textarea disabled aria-label="Locked note" defaultValue="This project is archived." />
      <Textarea readOnly aria-label="Read only" defaultValue="This text can only be read." />
    </Rows>
  ),
};

/** The field grows with its text between `minHeight` and `maxHeight`. */
export const Heights: Story = {
  render: () => (
    <Rows spacing="2u">
      {(["line", "small", "medium", "large"] as const).map((minHeight) => (
        <Textarea key={minHeight} minHeight={minHeight} aria-label={minHeight} />
      ))}
      <Textarea
        maxHeight="small"
        resize="vertical"
        aria-label="Limited"
        defaultValue={"Keep product names untranslated.\n".repeat(20)}
      />
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("line").offsetHeight).toBe(40);
    await expect(canvas.getByLabelText("small").offsetHeight).toBe(64);
    await expect(canvas.getByLabelText("Limited").offsetHeight).toBe(144);
  },
};

/** `inline` reads as text until it is hovered. `title` is for the name at the top of a page. */
export const EditedInPlace: Story = {
  render: () => (
    <Rows spacing="2u">
      <Textarea variant="inline" aria-label="Note" defaultValue="Ask the client about the tone." />
      {(["md", "lg", "xl"] as const).map((titleSize) => (
        <Textarea
          key={titleSize}
          variant="title"
          titleSize={titleSize}
          aria-label={`Title, ${titleSize}`}
          defaultValue="Release notes for Japan"
        />
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Title, lg")).toHaveStyle({ fontSize: "24px" });
  },
};

/** `compact` fits a table cell, and `mono` suits code, JSON and templates. */
export const CompactAndMono: Story = {
  render: () => (
    <Rows spacing="2u">
      <Textarea size="compact" aria-label="Table cell" defaultValue="Checkout" />
      <Textarea font="mono" aria-label="Template" defaultValue={'{ "locale": "fr" }'} />
    </Rows>
  ),
  play: async ({ canvas }) => {
    const sans = getComputedStyle(canvas.getByLabelText("Table cell")).fontFamily;
    await expect(getComputedStyle(canvas.getByLabelText("Template")).fontFamily).not.toBe(sans);
  },
};
