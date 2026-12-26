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

import { Badge } from "./badge";
import { Button } from "./button";
import { Field, FieldLabel } from "./field";
import { Input } from "./input";
import { Rows } from "./layout/rows";
import { Section } from "./section";

const meta = {
  title: "UI/Section",
  component: Section,
  tags: ["autodocs"],
  args: {
    title: "Style guide",
    description: "Tone, audience and words to avoid. Translators and agents both see it.",
    level: "page",
    children: (
      <Field>
        <FieldLabel htmlFor="tone">Tone</FieldLabel>
        <Input id="tone" defaultValue="Friendly and direct" />
      </Field>
    ),
  },
  argTypes: {
    title: { control: "text" },
    description: { control: "text" },
    level: { control: "inline-radio", options: ["page", "group"] },
    actions: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof Section>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A title, what the section is for, and its content. */
export const Default: Story = {};

/** `actions` holds what people can do with the whole section. On a phone it goes below the title. */
export const Actions: Story = {
  args: {
    title: "People",
    description: "Who can open this project.",
    actions: (
      <>
        <Badge variant="outline">Read only</Badge>
        <Button size="sm">Share</Button>
      </>
    ),
    children: undefined,
  },
};

/** `level="group"` splits a section or form into parts. Put 24px between them. */
export const Groups: Story = {
  args: {
    title: "Content editor",
    description: "How strings behave while people translate them.",
    children: (
      <Rows spacing="3u">
        <Section level="group" title="Saving" description="When a translation is stored.">
          <Field>
            <FieldLabel htmlFor="delay">Delay in seconds</FieldLabel>
            <Input id="delay" defaultValue="2" />
          </Field>
        </Section>
        <Section level="group" title="Checks" description="What has to pass before review.">
          <Field>
            <FieldLabel htmlFor="length">Longest translation</FieldLabel>
            <Input id="length" defaultValue="120 characters" />
          </Field>
        </Section>
      </Rows>
    ),
  },
};

/** Long titles and descriptions wrap, and leave the actions whole. */
export const LongText: Story = {
  args: {
    title: "Übersetzungsspeicherzuordnungen und Terminologieverwaltungseinstellungen",
    description:
      "Diese Einstellungen gelten für alle Sprachen des Projekts, auch für Sprachen, die später hinzukommen.",
    actions: <Button size="sm">Übersetzungsspeicher hinzufügen</Button>,
  },
};
