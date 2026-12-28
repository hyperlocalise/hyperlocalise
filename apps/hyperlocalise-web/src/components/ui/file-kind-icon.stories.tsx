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

import { FILE_KIND_STYLES, type FileKind } from "./file-kind";
import { FileKindIcon } from "./file-kind-icon";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Text } from "./typography";

const KINDS = Object.keys(FILE_KIND_STYLES) as FileKind[];
const NAMES: Record<FileKind, string> = {
  text: "messages.po",
  document: "guide.docx",
  pdf: "contract.pdf",
  slides: "pitch.pptx",
  spreadsheet: "prices.xlsx",
  web: "newsletter.html",
  subtitles: "walkthrough.srt",
  image: "banner.png",
  video: "tour.mp4",
  other: "LICENSE",
};

const meta = {
  title: "UI/FileKindIcon",
  component: FileKindIcon,
  tags: ["autodocs"],
  args: { path: "messages.po", size: "medium" },
  argTypes: { size: { control: "inline-radio", options: ["small", "medium", "large"] } },
} satisfies Meta<typeof FileKindIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Put it in front of the file's name. The tile says what the file is before the name is read. */
export const Default: Story = {};

/** Nine kinds cover every format the app translates. The last tile is for anything else. */
export const Kinds: Story = {
  render: () => (
    <Rows spacing="1u">
      {KINDS.map((kind) => (
        <Row key={kind} spacing="1u" alignY="center">
          <FileKindIcon path={NAMES[kind]} />
          <Text size="small">{NAMES[kind]}</Text>
        </Row>
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "App text" })).toBeVisible();
    await expect(canvas.getAllByRole("img")).toHaveLength(KINDS.length);
  },
};

/** `small` is for a line of small text, `medium` for lists, and `large` for a card. */
export const Sizes: Story = {
  render: () => (
    <Row spacing="1u" alignY="center">
      <FileKindIcon path="guide.docx" size="small" />
      <FileKindIcon path="guide.docx" size="medium" />
      <FileKindIcon path="guide.docx" size="large" />
    </Row>
  ),
};

/** Some files on a translation platform have a name without an ending. Pass the format it gives. */
export const FormatFromPlatform: Story = { args: { path: "Home page", format: "json" } };
