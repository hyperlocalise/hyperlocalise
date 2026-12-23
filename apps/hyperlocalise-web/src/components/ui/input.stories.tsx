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

import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { Input } from "./input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "./input-group";
import { PasswordInput } from "./password-input";
import { Textarea } from "./textarea";

const meta = {
  title: "UI/Input",
  component: Input,
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-8 p-6">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Default</h2>
        <div className="flex flex-col gap-4">
          <Input aria-label="Project name" placeholder="Marketing site" />
          <Input aria-label="Repository URL" defaultValue="github.com/acme/web" />
          <Input aria-invalid aria-label="Provider token" defaultValue="expired-token" />
          <Input aria-label="Locked slug" disabled defaultValue="production-workspace" />
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Inline</h2>
        <div className="flex flex-col gap-4">
          <Input variant="inline" aria-label="Workflow name" defaultValue="Locale QA" />
          <Input variant="inline" aria-label="Issue field" placeholder="Add a value" />
          <Input
            variant="inline"
            aria-invalid
            aria-label="Invalid issue field"
            defaultValue="expired-token"
          />
          <Input
            variant="inline"
            aria-label="Locked issue field"
            disabled
            defaultValue="production-workspace"
          />
        </div>
      </section>
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText("Project name");
    await userEvent.type(input, "Mobile app");
    await expect(input).toHaveValue("Mobile app");
    await expect(canvas.getByLabelText("Workflow name")).toHaveAttribute("data-variant", "inline");
  },
};

export const SizesAndControls: Story = {
  render: () => (
    <div className="grid gap-4 md:grid-cols-2">
      {["light", "dark"].map((theme) => (
        <section
          key={theme}
          className={theme + " flex flex-col gap-4 bg-background p-6 text-foreground"}
        >
          <h2 className="font-medium capitalize">{theme}</h2>
          {(["compact", "sm", "default", "lg"] as const).map((size) => (
            <Input
              key={size}
              size={size}
              aria-label={theme + " " + size}
              defaultValue="December release"
            />
          ))}
          <InputGroup>
            <InputGroupAddon>
              <MagnifyingGlassIcon aria-hidden />
            </InputGroupAddon>
            <InputGroupInput aria-label={theme + " search"} placeholder="Search projects" />
            <InputGroupAddon align="inline-end">
              <XIcon aria-hidden />
            </InputGroupAddon>
          </InputGroup>
          <PasswordInput
            size="lg"
            aria-label={theme + " API key"}
            showLabel="Show key"
            hideLabel="Hide key"
            placeholder="Enter your API key"
          />
          <Input aria-invalid aria-label={theme + " invalid"} defaultValue="Unknown workspace" />
          <Input disabled aria-label={theme + " disabled"} defaultValue="Production" />
        </section>
      ))}
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    for (const [size, height] of [
      ["compact", 28],
      ["sm", 32],
      ["default", 36],
      ["lg", 40],
    ] as const) {
      const input = canvas.getByLabelText("light " + size);
      await expect(input.getBoundingClientRect().height).toBe(height);
      await expect(getComputedStyle(input).borderRadius).toBe("8px");
    }
    for (const theme of ["light", "dark"]) {
      const field = canvas.getByLabelText(theme + " default");
      await userEvent.click(field);
      await waitFor(() => expect(getComputedStyle(field).boxShadow).toContain("3px"));
      const invalid = canvas.getByLabelText(theme + " invalid");
      const errorBorder = getComputedStyle(invalid).borderColor;
      await userEvent.click(invalid);
      await waitFor(() => expect(getComputedStyle(invalid).boxShadow).toContain("3px"));
      await expect(getComputedStyle(invalid).borderColor).toBe(errorBorder);
    }
    const key = canvas.getByLabelText("light API key");
    await userEvent.type(key, "sample");
    await userEvent.click(canvas.getAllByRole("button", { name: "Show key" })[0]!);
    await expect(key).toHaveAttribute("type", "text");
    await userEvent.click(canvas.getByRole("button", { name: "Hide key" }));
    await expect(key).toHaveAttribute("type", "password");
    await expect(key).toHaveValue("sample");
  },
};

export const FontAndNumbers: Story = {
  render: () => (
    <div className="flex max-w-sm flex-col gap-4 p-6">
      <Input aria-label="Key" font="mono" defaultValue="checkout.pay_button" />
      <Input aria-label="Compact key" font="mono" size="compact" defaultValue="cart.title" />
      <Input aria-label="Budget" numeric="tabular" defaultValue="1,240.00" />
      <Textarea aria-label="Template" font="mono" defaultValue={'{ "locale": "fr" }'} />
    </div>
  ),
  play: async ({ canvas }) => {
    const sans = getComputedStyle(canvas.getByLabelText("Budget")).fontFamily;
    await expect(getComputedStyle(canvas.getByLabelText("Key")).fontFamily).not.toBe(sans);
    await expect(getComputedStyle(canvas.getByLabelText("Template")).fontFamily).not.toBe(sans);
    await expect(canvas.getByLabelText("Budget")).toHaveStyle({
      fontVariantNumeric: "tabular-nums",
    });
  },
};

/** The larger widths are a limit, so they still fit a narrow column. */
export const Widths: Story = {
  render: () => (
    <div className="flex max-w-lg flex-col gap-3 p-6">
      {(["4xs", "3xs", "2xs", "xs", "sm", "md", "lg", "xl", "full"] as const).map((width) => (
        <Input key={width} width={width} aria-label={width} defaultValue={width} />
      ))}
      <Input width="3xs" align="end" numeric="tabular" aria-label="Rate" defaultValue="0.12" />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("3xs").offsetWidth).toBe(96);
    await expect(canvas.getByLabelText("xl").offsetWidth).toBe(320);
    await expect(canvas.getByLabelText("Rate")).toHaveStyle({ textAlign: "end" });
  },
};

/** A name at the top of a dialog, and at the top of a page with `size="lg"`. */
export const Title: Story = {
  render: () => (
    <div className="flex max-w-lg flex-col gap-3 p-6">
      <Input variant="title" aria-label="Job title" placeholder="Job title" />
      <Input variant="title" size="lg" aria-label="Automation name" defaultValue="Weekly sync" />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Automation name")).toHaveStyle({ fontSize: "24px" });
  },
};
