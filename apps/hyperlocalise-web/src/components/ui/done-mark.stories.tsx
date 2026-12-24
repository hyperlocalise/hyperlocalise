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
import { FloppyDiskIcon } from "@phosphor-icons/react/ssr";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { TrashIcon } from "@phosphor-icons/react";
import { expect, userEvent, waitFor } from "storybook/test";

import { useRemovedRow } from "@/hooks/use-removed-row";

import { Button } from "./button";
import { DoneMark, useDoneMark } from "./done-mark";
import { Input } from "./input";
import { Item, ItemActions, ItemContent, ItemTitle } from "./item";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { List, ListItem } from "./list";
import { Switch } from "./switch";
import { Text } from "./typography";

const meta = {
  title: "UI/Done Mark",
  component: DoneMark,
  tags: ["autodocs"],
  args: { children: "Saved" },
} satisfies Meta<typeof DoneMark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One or two words, with a green icon. */
export const Default: Story = {};

function SwitchRow() {
  const done = useDoneMark();
  const [on, setOn] = useState(false);
  return (
    <Item variant="outline">
      <ItemContent>
        <ItemTitle>Email agent</ItemTitle>
      </ItemContent>
      <ItemActions>
        {done.markAt()}
        <Switch
          aria-label="Email agent"
          checked={on}
          onCheckedChange={(next) => {
            setOn(next);
            done.show("Saved");
          }}
        />
      </ItemActions>
    </Item>
  );
}

/** Put it before the control, so the control stays where the pointer is. It goes after two seconds. */
export const BesideASwitch: Story = {
  render: () => <SwitchRow />,
  play: async ({ canvas, canvasElement }) => {
    const control = canvas.getByRole("switch", { name: "Email agent" });
    const before = control.getBoundingClientRect().left;
    await userEvent.click(control);
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(control.getBoundingClientRect().left).toBe(before);
    // Screen readers hear it from the page's own live region.
    await waitFor(() =>
      expect(
        canvasElement.ownerDocument.querySelector("[data-ui-sdk-announcer]"),
      ).toHaveTextContent("Saved"),
    );
    await waitFor(() => expect(canvas.queryByText("Saved")).not.toBeInTheDocument(), {
      timeout: 3000,
    });
  },
};

function SaveForm() {
  const done = useDoneMark();
  const [saved, setSaved] = useState("Marketing");
  const [name, setName] = useState(saved);
  return (
    <Rows spacing="2u">
      <Input aria-label="Name" value={name} onChange={(event) => setName(event.target.value)} />
      <Row spacing="0" alignX="end">
        <Button
          disabled={name === saved}
          done={done.labelAt()}
          onClick={() => {
            setSaved(name);
            done.show("Saved");
          }}
        >
          <FloppyDiskIcon data-icon="inline-start" />
          Save changes
        </Button>
      </Row>
    </Rows>
  );
}

/** A Save button says it itself, at the same width, then rests until the next change. */
export const InASaveButton: Story = {
  render: () => <SaveForm />,
  play: async ({ canvas }) => {
    const save = canvas.getByRole("button", { name: "Save changes" });
    const width = save.offsetWidth;
    await userEvent.type(canvas.getByRole("textbox", { name: "Name" }), " team");
    await userEvent.click(save);
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await waitFor(() => expect(save).toHaveStyle({ opacity: "1" }));
    await expect(save.offsetWidth).toBe(width);
    await expect(save).toHaveAccessibleName("Save changes");
  },
};

const NAMES = ["Marketing site", "Help center", "Mobile app"];
const nameKey = (name: string) => name;

function RemovableList() {
  const [names, setNames] = useState(NAMES);
  const removed = useRemovedRow(names, nameKey);
  return (
    <List variant="divided" frame="outline">
      {removed.rows.map((name) => (
        <ListItem key={name}>
          <Row spacing="1u" alignY="center">
            <Text size="small">{name}</Text>
            {removed.markAt(name) ?? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${name}`}
                onClick={() => {
                  removed.remove(name, "Removed");
                  setNames(names.filter((other) => other !== name));
                }}
              >
                <TrashIcon />
              </Button>
            )}
          </Row>
        </ListItem>
      ))}
    </List>
  );
}

/** `useRemovedRow` keeps the row where it was while it says so, so the list doesn't jump first. */
export const OnARemovedRow: Story = {
  render: () => <RemovableList />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove Help center" }));
    await waitFor(() => expect(canvas.getByText("Removed")).toBeVisible());
    await expect(canvas.getAllByRole("listitem")[1]).toHaveTextContent("Help center");
    await waitFor(() => expect(canvas.queryByText("Help center")).not.toBeInTheDocument(), {
      timeout: 3000,
    });
  },
};
