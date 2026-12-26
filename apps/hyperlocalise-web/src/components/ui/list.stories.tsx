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
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { List, ListItem } from "./list";

const FILES = ["locales/en.json", "locales/fr.json", "locales/ja.json"];

function FileItems() {
  return FILES.map((file) => (
    <ListItem key={file}>
      <Row spacing="1u" alignX="spaceBetween" alignY="center">
        {file}
        <Badge variant="outline">Ready</Badge>
      </Row>
    </ListItem>
  ));
}

const meta = {
  title: "UI/List",
  component: List,
  subcomponents: { ListItem },
  tags: ["autodocs"],
  args: { variant: "divided", frame: "outline", density: "default", size: "small" },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof List>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A line between items that hold more than a word or two. */
export const Default: Story = {
  render: (args) => (
    <List {...args}>
      <FileItems />
    </List>
  ),
};

/** `card` adds a background, and `none` suits a panel that already has a border. */
export const Frames: Story = {
  render: () => (
    <Rows spacing="3u">
      <List variant="divided" size="small">
        <FileItems />
      </List>
      <List variant="divided" frame="card" density="compact" size="small">
        <FileItems />
      </List>
    </Rows>
  ),
};

/** `itemHover` is for items that open something. The link stretches over its item. */
export const Links: Story = {
  render: () => (
    <List variant="divided" frame="outline" itemHover size="small">
      {FILES.map((file) => (
        <ListItem key={file}>
          <a href={`#${file}`} className="outline-none after:absolute after:inset-0">
            {file}
          </a>
        </ListItem>
      ))}
    </List>
  ),
};

/** The `plain` variant, with bullets for short points inside text. */
export const Bullets: Story = {
  render: () => (
    <List marker="disc" size="small" spacing="0.5u">
      {FILES.map((file) => (
        <ListItem key={file}>{file}</ListItem>
      ))}
    </List>
  ),
};

/** `ordered` when the order carries meaning, such as steps. */
export const Steps: Story = {
  render: () => (
    <List ordered marker="decimal" size="small" spacing="0.5u">
      <ListItem>Upload a file</ListItem>
      <ListItem>Choose the languages</ListItem>
      <ListItem>Review the translations</ListItem>
    </List>
  ),
};

/** `direction="row"` puts short items, such as chips, side by side. */
export const SideBySide: Story = {
  render: () => (
    <List direction="row" size="small" spacing="1u">
      {["French", "German", "Japanese"].map((language) => (
        <ListItem key={language}>
          <Badge variant="secondary">{language}</Badge>
        </ListItem>
      ))}
    </List>
  ),
};

/** `maxHeight` lets a long list scroll inside its frame. */
export const Scrolling: Story = {
  render: () => (
    <List variant="divided" frame="outline" density="compact" size="small" maxHeight="small">
      {Array.from({ length: 20 }, (_, index) => (
        <ListItem key={index}>locales/file-{index + 1}.json</ListItem>
      ))}
    </List>
  ),
};

/** Rounded rows for a panel or popover. A row whose link covers it shows a highlight. */
export const PanelRows: Story = {
  render: () => (
    <List variant="rows" size="small">
      {FILES.map((file) => (
        <ListItem key={file}>
          <a
            href={`#${file}`}
            className="outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          >
            {file}
          </a>
        </ListItem>
      ))}
    </List>
  ),
};
