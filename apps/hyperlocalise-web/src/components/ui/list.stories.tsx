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
import { DescriptionItem, DescriptionList } from "./description-list";
import { Kbd } from "./kbd";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { List, ListItem } from "./list";

const meta = {
  title: "UI/List",
  component: List,
} satisfies Meta<typeof List>;

export default meta;
type Story = StoryObj<typeof meta>;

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

export const Divided: Story = {
  render: () => (
    <Rows spacing="3u">
      <List variant="divided" size="small">
        <FileItems />
      </List>
      <List variant="divided" frame="outline" size="small">
        <FileItems />
      </List>
      <List variant="divided" frame="card" density="compact" size="small">
        <FileItems />
      </List>
    </Rows>
  ),
};

export const ItemHover: Story = {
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

export const Plain: Story = {
  render: () => (
    <Rows spacing="3u">
      <List size="small">
        {FILES.map((file) => (
          <ListItem key={file}>{file}</ListItem>
        ))}
      </List>
      <List marker="disc" size="small" tone="subtle" spacing="0.5u">
        {FILES.map((file) => (
          <ListItem key={file}>{file}</ListItem>
        ))}
      </List>
      <List ordered marker="decimal" size="small" spacing="0.5u">
        <ListItem>Upload a file</ListItem>
        <ListItem>Choose the languages</ListItem>
        <ListItem>Review the translations</ListItem>
      </List>
    </Rows>
  ),
};

export const Wrapping: Story = {
  render: () => (
    <List direction="row" size="small" spacing="1u">
      {FILES.map((file) => (
        <ListItem key={file}>{file}</ListItem>
      ))}
    </List>
  ),
};

export const Descriptions: Story = {
  render: () => (
    <Rows spacing="3u">
      <DescriptionList frame="outline" labelWidth="wide">
        <DescriptionItem label="Format">JSON</DescriptionItem>
        <DescriptionItem label="Files" mono>
          locales/en.json, locales/marketing/a-very-long-file-name-that-has-to-wrap.json
        </DescriptionItem>
        <DescriptionItem label="Languages">French, Japanese, Vietnamese</DescriptionItem>
      </DescriptionList>
      <DescriptionList layout="stacked" columns={3} frame="muted">
        <DescriptionItem label="New" numeric>
          128
        </DescriptionItem>
        <DescriptionItem label="Updated" numeric>
          42
        </DescriptionItem>
        <DescriptionItem label="Skipped" numeric>
          3
        </DescriptionItem>
      </DescriptionList>
      <DescriptionList layout="spread" divided labelTone="content">
        <DescriptionItem label="Save">
          <Kbd>S</Kbd>
        </DescriptionItem>
        <DescriptionItem label="Undo">
          <Kbd>Z</Kbd>
        </DescriptionItem>
      </DescriptionList>
    </Rows>
  ),
};
