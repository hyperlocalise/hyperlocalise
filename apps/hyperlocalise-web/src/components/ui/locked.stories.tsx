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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "./button";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { LockedIcon, LockedLabel, LockedMark, LockedNote } from "./locked";
import { SwitchValue } from "./switch";
import { Text } from "./typography";

const meta = {
  title: "UI/Locked",
  component: LockedNote,
  subcomponents: { LockedLabel, LockedMark, LockedIcon },
  tags: ["autodocs"],
  args: { kind: "viewOnly", children: "Ask a workspace admin to change this glossary." },
} satisfies Meta<typeof LockedNote>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Under the title of the page or the section it is about, once. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("View only.")).toBeVisible();
  },
};

/** Amber when work is stopped and a person can open it again, with what they can do at the end. */
export const Locked: Story = {
  args: {
    kind: "locked",
    title: "Archived.",
    children: "Restore this experiment to change it.",
    action: (
      <Button size="xs" variant="outline">
        Restore
      </Button>
    ),
  },
};

/** When only some fields are locked, the line names them, and each has a padlock by its label. */
export const SomeFields: Story = {
  render: () => (
    <Rows spacing="2u">
      <LockedNote kind="viewOnly" title="The name is view only.">
        It comes from Crowdin. Change it there.
      </LockedNote>
      <Rows spacing="0.5u">
        <Row spacing="0.5u" alignY="center">
          <Text size="small">Name</Text>
          <LockedIcon kind="viewOnly" size="sm" />
        </Row>
        <Text weight="medium">Mobile app</Text>
      </Rows>
    </Rows>
  ),
};

/** A switch that people can't change says its value in words. */
export const Values: Story = {
  render: () => (
    <Row spacing="2u">
      <SwitchValue checked />
      <SwitchValue checked={false} />
    </Row>
  ),
};

/** With a word, beside the other statuses of a row. */
export const Label: Story = {
  render: () => (
    <Row spacing="2u">
      <LockedLabel kind="locked">Locked</LockedLabel>
      <LockedLabel kind="locked" size="sm">
        Not in your task
      </LockedLabel>
      <LockedLabel kind="viewOnly">View only</LockedLabel>
    </Row>
  ),
};

/** The padlock alone, where a row has no room for words. Hover it to see why. */
export const Mark: Story = {
  render: () => (
    <Row spacing="1u">
      <LockedMark kind="locked" reason="This string is locked." />
      <LockedMark kind="viewOnly" reason="View only. Change this glossary in Crowdin." />
    </Row>
  ),
  play: async ({ canvas }) => {
    await userEvent.hover(canvas.getByRole("img", { name: /Crowdin/ }));
    await waitFor(() =>
      expect(screen.getByRole("tooltip")).toHaveTextContent("Change this glossary in Crowdin."),
    );
  },
};
