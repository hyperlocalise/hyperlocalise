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
import { expect, fn } from "storybook/test";

import { Button } from "./button";
import { DateInput } from "./date-input";
import { Field, FieldLabel } from "./field";
import { Input } from "./input";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { LockedNote } from "./locked";
import { OptionCheckbox, OptionRow, OptionSelect } from "./option-row";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import { Switch } from "./switch";
import { Textarea } from "./textarea";
import { EditOnly, ViewOnlyFields, ViewOnlyValue } from "./view-only-fields";

const meta = {
  title: "UI/ViewOnlyFields",
  component: ViewOnlyFields,
  subcomponents: { EditOnly, ViewOnlyValue },
  tags: ["autodocs"],
  args: { when: true, children: null },
  render: (args) => (
    <Rows spacing="2u">
      {args.when ? (
        <LockedNote kind="viewOnly">Ask a workspace admin to change this project.</LockedNote>
      ) : null}
      <ViewOnlyFields when={args.when}>
        <ProjectFields />
      </ViewOnlyFields>
    </Rows>
  ),
} satisfies Meta<typeof ViewOnlyFields>;

export default meta;
type Story = StoryObj<typeof meta>;

const DOMAINS = [
  { value: "retail", label: "Retail" },
  { value: "travel", label: "Travel" },
];

function ProjectFields() {
  return (
    <Rows spacing="2u">
      <Field>
        <FieldLabel htmlFor="view-only-name">Name</FieldLabel>
        <Input id="view-only-name" defaultValue="Mobile app" />
      </Field>
      <Field>
        <FieldLabel htmlFor="view-only-domain">Domain</FieldLabel>
        <Select defaultValue="travel" items={DOMAINS}>
          <SelectTrigger id="view-only-domain" width="full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DOMAINS.map((domain) => (
              <SelectItem key={domain.value} value={domain.value} label={domain.label}>
                {domain.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor="view-only-start">Starts</FieldLabel>
        <DateInput id="view-only-start" value="2026-03-02" onValueChange={fn()} />
      </Field>
      <Field>
        <FieldLabel htmlFor="view-only-guide">Style guide</FieldLabel>
        <Textarea
          id="view-only-guide"
          defaultValue={"Speak to one person.\nKeep button labels short."}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="view-only-link">Link</FieldLabel>
        <Input id="view-only-link" defaultValue="" />
      </Field>
      <Row spacing="1u" alignY="center" alignX="spaceBetween">
        <label htmlFor="view-only-ai" className="text-sm font-medium">
          Use AI
        </label>
        <Switch id="view-only-ai" defaultChecked />
      </Row>
      <EditOnly>
        <Button width="content">Save changes</Button>
      </EditOnly>
    </Rows>
  );
}

/** Every value as plain text, "Not set" where there is none, and no Save button. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Mobile app")).toBeVisible();
    await expect(canvas.getByText("Travel")).toBeVisible();
    await expect(canvas.getByText("Not set")).toBeVisible();
    await expect(canvas.getByText("On")).toBeVisible();
    await expect(canvas.queryByRole("textbox")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};

/** The same fields for people who can change them. */
export const CanEdit: Story = {
  args: { when: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Name" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeVisible();
  },
};

/** The fields of a dialog, in their `OptionRow`s. */
export const Options: Story = {
  render: (args) => (
    <ViewOnlyFields when={args.when}>
      <OptionRow label="Domain">
        <OptionSelect label="Domain" value="retail" options={DOMAINS} onValueChange={fn()} />
      </OptionRow>
      <OptionRow label="Score">
        <OptionCheckbox checked={false} onCheckedChange={fn()}>
          Show a quality score
        </OptionCheckbox>
      </OptionRow>
    </ViewOnlyFields>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Retail")).toBeVisible();
    await expect(canvas.getByText("Off")).toBeVisible();
  },
};

/** One value of a field of your own. */
export const Value: Story = {
  render: () => (
    <Rows spacing="1u">
      <ViewOnlyValue>Mobile app</ViewOnlyValue>
      <ViewOnlyValue font="mono">main</ViewOnlyValue>
      <ViewOnlyValue />
    </Rows>
  ),
};
