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
import { expect, waitFor } from "storybook/test";

import { Input } from "./input";
import { Rows } from "./layout/rows";

const meta = {
  title: "UI/Input",
  component: Input,
  tags: ["autodocs"],
  args: { "aria-label": "Project name", placeholder: "Marketing site" },
  argTypes: {
    variant: { control: "inline-radio", options: ["default", "inline", "title", "bare"] },
    size: { control: "inline-radio", options: ["compact", "sm", "default", "lg"] },
    width: {
      control: "select",
      options: ["full", "fill", "4xs", "3xs", "2xs", "xs", "sm", "md", "lg", "xl"],
    },
    placeholder: { control: "text" },
    disabled: { control: "boolean" },
  },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One line of text. Give it a visible label with `Field`, or an `aria-label` where there is no room. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText("Project name");
    await userEvent.type(input, "Mobile app");
    await expect(input).toHaveValue("Mobile app");
  },
};

/** Match the size of the buttons and pickers beside it. */
export const Sizes: Story = {
  render: () => (
    <Rows spacing="2u">
      {(["compact", "sm", "default", "lg"] as const).map((size) => (
        <Input key={size} size={size} aria-label={size} defaultValue="December release" />
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    for (const [size, height] of [
      ["compact", 28],
      ["sm", 32],
      ["default", 36],
      ["lg", 40],
    ] as const) {
      const input = canvas.getByLabelText(size);
      await expect(input.getBoundingClientRect().height).toBe(height);
      await expect(getComputedStyle(input).borderRadius).toBe("8px");
    }
  },
};

/** Not valid, and disabled. Say what is wrong with a `FieldError`, because color alone can't. */
export const States: Story = {
  render: () => (
    <Rows spacing="2u">
      <Input aria-invalid aria-label="Provider token" defaultValue="expired-token" />
      <Input disabled aria-label="Workspace slug" defaultValue="production-workspace" />
    </Rows>
  ),
  play: async ({ canvas, userEvent }) => {
    const invalid = canvas.getByLabelText("Provider token");
    const errorBorder = getComputedStyle(invalid).borderColor;
    await userEvent.click(invalid);
    await waitFor(() => expect(getComputedStyle(invalid).boxShadow).toContain("3px"));
    await expect(getComputedStyle(invalid).borderColor).toBe(errorBorder);
  },
};

/** Reads as text until it is hovered, for a value that people edit in place. */
export const Inline: Story = {
  render: () => (
    <Rows spacing="2u">
      <Input variant="inline" aria-label="Workflow name" defaultValue="Locale QA" />
      <Input variant="inline" aria-label="Empty value" placeholder="Add a value" />
      <Input variant="inline" aria-invalid aria-label="Invalid value" defaultValue="expired" />
      <Input variant="inline" disabled aria-label="Locked value" defaultValue="production" />
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Workflow name")).toHaveAttribute("data-variant", "inline");
  },
};

/** A name at the top of a dialog, and at the top of a page with `size="lg"`. */
export const Title: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Input variant="title" aria-label="Job title" placeholder="Job title" />
      <Input variant="title" size="lg" aria-label="Automation name" defaultValue="Weekly sync" />
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Automation name")).toHaveStyle({ fontSize: "24px" });
  },
};

/** `mono` is for keys, tokens and codes. `tabular` keeps digits the same width, for amounts. */
export const FontAndNumbers: Story = {
  render: () => (
    <Rows spacing="2u">
      <Input aria-label="Key" font="mono" defaultValue="checkout.pay_button" />
      <Input aria-label="Compact key" font="mono" size="compact" defaultValue="cart.title" />
      <Input aria-label="Budget" numeric="tabular" defaultValue="1,240.00" />
    </Rows>
  ),
  play: async ({ canvas }) => {
    const sans = getComputedStyle(canvas.getByLabelText("Budget")).fontFamily;
    await expect(getComputedStyle(canvas.getByLabelText("Key")).fontFamily).not.toBe(sans);
    await expect(canvas.getByLabelText("Budget")).toHaveStyle({
      fontVariantNumeric: "tabular-nums",
    });
  },
};

/** The larger widths are a limit, so they still fit a narrow column. */
export const Widths: Story = {
  render: () => (
    <Rows spacing="1.5u">
      {(["4xs", "3xs", "2xs", "xs", "sm", "md", "lg", "xl", "full"] as const).map((width) => (
        <Input key={width} width={width} aria-label={width} defaultValue={width} />
      ))}
      <Input width="3xs" align="end" numeric="tabular" aria-label="Rate" defaultValue="0.12" />
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("3xs").offsetWidth).toBe(96);
    await expect(canvas.getByLabelText("xl").offsetWidth).toBe(320);
    await expect(canvas.getByLabelText("Rate")).toHaveStyle({ textAlign: "end" });
  },
};
