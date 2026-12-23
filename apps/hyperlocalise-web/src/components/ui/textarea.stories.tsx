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

import { Textarea } from "./textarea";

const meta = {
  title: "UI/Textarea",
  component: Textarea,
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-4 p-6">
      <Textarea
        aria-label="Translation instructions"
        placeholder="Keep product names untranslated."
      />
      <Textarea
        aria-label="Reviewer note"
        defaultValue="Check placeholders before approving these translations."
      />
      <Textarea aria-invalid aria-label="Glossary note" defaultValue="Missing locale guidance." />
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    const textarea = canvas.getByLabelText("Translation instructions");
    await userEvent.type(textarea, "Use a concise, neutral tone.");
    await expect(textarea).toHaveValue("Use a concise, neutral tone.");
  },
};

/** The field grows with its text between `minHeight` and `maxHeight`. */
export const Heights: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-4 p-6">
      {(["line", "small", "medium", "large"] as const).map((minHeight) => (
        <Textarea key={minHeight} minHeight={minHeight} aria-label={minHeight} />
      ))}
      <Textarea
        maxHeight="small"
        resize="vertical"
        aria-label="Limited"
        defaultValue={"Keep product names untranslated.\n".repeat(20)}
      />
      <Textarea size="compact" aria-label="Table cell" defaultValue="Checkout" />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("line").offsetHeight).toBe(40);
    await expect(canvas.getByLabelText("small").offsetHeight).toBe(64);
    await expect(canvas.getByLabelText("Limited").offsetHeight).toBe(144);
  },
};

export const EditedInPlace: Story = {
  render: () => (
    <div className="flex max-w-md flex-col gap-4 p-6">
      {(["md", "lg", "xl"] as const).map((titleSize) => (
        <Textarea
          key={titleSize}
          variant="title"
          titleSize={titleSize}
          aria-label={`Title, ${titleSize}`}
          defaultValue="Release notes for Japan"
        />
      ))}
      <Textarea variant="inline" aria-label="Note" defaultValue="Ask the client about the tone." />
      <Textarea readOnly aria-label="Read only" defaultValue="This text can only be read." />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Title, lg")).toHaveStyle({ fontSize: "24px" });
  },
};
