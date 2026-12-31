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
import { PasswordInput } from "./password-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";
import { Switch } from "./switch";
import { Textarea } from "./textarea";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import {
  Field,
  FieldContent,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from "./field";
import { Box } from "./layout/box";
import { Row } from "./layout/row";

const meta = {
  title: "UI/Field",
  component: Field,
  tags: ["autodocs"],
  args: { orientation: "vertical", density: "default" },
  argTypes: {
    orientation: { control: "inline-radio", options: ["vertical", "horizontal"] },
    density: { control: "inline-radio", options: ["default", "compact"] },
    children: { control: false },
  },
} satisfies Meta<typeof Field>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One control with its label. `Field` links the two, so neither needs an id. */
export const Default: Story = {
  render: (args) => (
    <Box maxWidth="form">
      <Field {...args}>
        <FieldLabel>Project name</FieldLabel>
        <Input defaultValue="Mobile checkout" />
        <FieldDescription>Visible to reviewers and provider sync jobs.</FieldDescription>
      </Field>
    </Box>
  ),
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole("textbox", { name: "Project name" })).toHaveAccessibleDescription(
        "Visible to reviewers and provider sync jobs.",
      ),
    );
  },
};

/** `optional` marks what people can leave empty. The mark is part of the name, so it is heard too. */
export const Optional: Story = {
  render: () => (
    <Box maxWidth="form">
      <FieldGroup>
        <Field>
          <FieldLabel>Server address</FieldLabel>
          <Input placeholder="https://gitlab.example.com" />
        </Field>
        <Field>
          <FieldLabel optional>Name</FieldLabel>
          <Input />
          <FieldDescription>When it's empty, the server's address is shown.</FieldDescription>
        </Field>
        <Field data-invalid>
          <FieldLabel optional>Brand subdomain</FieldLabel>
          <Input defaultValue="acme shop" aria-invalid />
          <FieldError>Enter it without spaces.</FieldError>
        </Field>
      </FieldGroup>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Server address" })).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Name Optional" })).toBeVisible();
    await expect(canvas.getByRole("textbox", { name: "Brand subdomain Optional" })).toBeVisible();
  },
};

/** The control beside its text, for a switch or a checkbox. */
export const Horizontal: Story = {
  render: () => (
    <Box maxWidth="form">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel>Require reviewer approval</FieldLabel>
          <FieldDescription>Block exports until at least one reviewer approves.</FieldDescription>
        </FieldContent>
        <Switch defaultChecked />
      </Field>
    </Box>
  ),
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByRole("switch", { name: "Require reviewer approval" })).toBeChecked(),
    );
  },
};

/** Fields that belong together. `FieldLegend` names the section for screen readers too. */
export const Section: Story = {
  render: () => (
    <Box maxWidth="form">
      <FieldSet>
        <FieldLegend>Where the files are</FieldLegend>
        <Field>
          <FieldLabel>Repository</FieldLabel>
          <Input defaultValue="acme/web" />
        </Field>
        <FieldSeparator>or</FieldSeparator>
        <Field>
          <FieldLabel>File URL</FieldLabel>
          <Input placeholder="https://example.com/en.json" />
        </Field>
      </FieldSet>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("group", { name: "Where the files are" })).toBeInTheDocument();
  },
};

/** An error marks its control as invalid and describes it, whatever the control is. No ids needed. */
export const Errors: Story = {
  render: () => (
    <Box maxWidth="form">
      <FieldGroup>
        <Field>
          <FieldLabel>Name</FieldLabel>
          <Input defaultValue="  " />
          <FieldDescription>Shown to reviewers.</FieldDescription>
          <FieldError>Enter a name.</FieldError>
        </Field>
        <Field>
          <FieldLabel>Notes</FieldLabel>
          <Textarea defaultValue="Too long" />
          <FieldError>Use up to 5 characters.</FieldError>
        </Field>
        <Field>
          <FieldLabel>Token</FieldLabel>
          <PasswordInput defaultValue="secret" showLabel="Show token" hideLabel="Hide token" />
          <FieldError>This token has expired.</FieldError>
        </Field>
        <Field>
          <FieldLabel>Language</FieldLabel>
          <Select>
            <SelectTrigger width="full">
              <SelectValue placeholder="Choose a language" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="fr">French</SelectItem>
            </SelectContent>
          </Select>
          <FieldError>Choose a language.</FieldError>
        </Field>
        <Field>
          <FieldLabel>Project</FieldLabel>
          <FieldControl
            render={
              <Button variant="outline" align="start">
                Mobile checkout
              </Button>
            }
          />
          <FieldError>You can’t use this project.</FieldError>
        </Field>
        <Field orientation="horizontal">
          <Checkbox />
          <FieldContent>
            <FieldLabel>Accept the terms</FieldLabel>
            <FieldError>Accept the terms to continue.</FieldError>
          </FieldContent>
        </Field>
      </FieldGroup>
    </Box>
  ),
  play: async ({ canvas }) => {
    const name = canvas.getByRole("textbox", { name: "Name" });
    await waitFor(() =>
      expect(name).toHaveAccessibleDescription("Shown to reviewers. Enter a name."),
    );
    await expect(name).toBeInvalid();
    const terms = canvas.getByRole("checkbox", { name: "Accept the terms" });
    await waitFor(() => expect(terms).toHaveAccessibleDescription("Accept the terms to continue."));
  },
};

/** A filter bar: each field keeps its width from `sm`, and `fill` takes the rest of the row. */
export const FilterBar: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="end" wrap="wrap" constrainChildren={false}>
      <Field density="compact" width="fill">
        <FieldLabel>Search</FieldLabel>
        <Input placeholder="Key or text" />
      </Field>
      <Field density="compact" width="sm">
        <FieldLabel size="xsmall" tone="subtle">
          Owner
        </FieldLabel>
        <Input defaultValue="Anyone" />
      </Field>
      <Field density="compact" width="2xs">
        <FieldLabel visuallyHidden>Rows</FieldLabel>
        <Input type="number" defaultValue={50} />
      </Field>
    </Row>
  ),
  play: async ({ canvas }) => {
    const search = canvas.getByRole("textbox", { name: "Search" });
    const owner = canvas.getByRole("textbox", { name: "Owner" });
    await waitFor(() => expect(canvas.getByRole("spinbutton", { name: "Rows" })).toBeVisible());
    await expect(search.getBoundingClientRect().width).toBeGreaterThanOrEqual(
      owner.getBoundingClientRect().width,
    );
  },
};

/** `compact` keeps labels close in a dialog. A description can warn about what a choice does. */
export const Compact: Story = {
  render: () => (
    <Box maxWidth="form">
      <FieldGroup density="compact">
        <Field density="compact">
          <FieldLabel>File format</FieldLabel>
          <Input defaultValue="JSON" />
          <FieldDescription tone="warning">
            Apps that read the published format stop getting updates.
          </FieldDescription>
        </Field>
        <Field density="compact">
          <FieldLabel>Name</FieldLabel>
          <Input />
          <FieldError size="xsmall">Enter a name.</FieldError>
        </Field>
      </FieldGroup>
    </Box>
  ),
};

/** Several checkboxes are a group: `FieldSet` and `FieldLegend` name it, and each keeps its own. */
export const CheckboxGroup: Story = {
  render: () => (
    <Box maxWidth="form">
      <FieldSet density="compact">
        <FieldLegend variant="label">Languages</FieldLegend>
        {["French", "German", "Japanese"].map((language) => (
          <label key={language} className="flex items-center gap-2 text-sm">
            <Checkbox />
            {language}
          </label>
        ))}
        <FieldDescription>Leave all of them empty to include every language.</FieldDescription>
      </FieldSet>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("group", { name: "Languages" })).toBeInTheDocument();
    await expect(canvas.getByRole("checkbox", { name: "French" })).toBeInTheDocument();
  },
};
