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

import { Badge } from "./badge";
import { Input } from "./input";
import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { List, ListItem } from "./list";
import { ScrollArea, ScrollBar } from "./scroll-area";
import { Text } from "./typography";

/** An area can take keyboard focus once it has measured that its content overflows. */
async function waitForKeyboardAccess(root: Element) {
  const viewport = root.querySelector('[data-slot="scroll-area-viewport"]')!;
  await waitFor(() => expect(viewport).toHaveAttribute("tabindex", "0"));
}

// Without this the table also lists every HTML attribute.
const OWN_PROPS = [
  "height",
  "maxHeight",
  "frame",
  "bleed",
  "overscroll",
  "tabStop",
  "list",
  "children",
];

const meta = {
  title: "UI/Scroll Area",
  component: ScrollArea,
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  args: { height: "medium", maxHeight: "none", frame: "outline", bleed: "0", overscroll: "auto" },
  argTypes: { list: { control: false }, children: { control: false } },
} satisfies Meta<typeof ScrollArea>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Give it a height, so that it can scroll. */
export const Default: Story = {
  render: (args) => (
    <Box maxWidth="form">
      <ScrollArea {...args}>
        <Box padding="2u">
          <Rows spacing="1.5u">
            {Array.from({ length: 12 }, (_, index) => (
              <Text key={index} size="small">
                Translation segment {index + 1}: Preserve placeholders and product names.
              </Text>
            ))}
          </Rows>
        </Box>
      </ScrollArea>
    </Box>
  ),
  play: async ({ canvas, canvasElement }) => {
    await waitForKeyboardAccess(canvasElement);
    await expect(
      canvas.getByText("Translation segment 1: Preserve placeholders and product names."),
    ).toBeInTheDocument();
  },
};

const PARAGRAPH =
  "Keep the tone warm and direct. Address the reader as “you” and never translate product names. Dates follow the reader’s locale, and numbers keep their separators. When a sentence runs long, split it in two instead of adding commas.";

function edgeOf(root: Element, edge: string) {
  return root.querySelector(`[data-edge="${edge}"]`)!;
}

/** `maxHeight` lets short text take only the room it needs. Long text blurs at the bottom while there is more, and at the top once scrolled down. */
export const LongText: Story = {
  render: () => (
    <Box maxWidth="article" padding="2u">
      <Rows spacing="2u">
        <Box background="surface" border="standard" borderRadius="medium">
          <ScrollArea maxHeight="medium" data-testid="long">
            <Box padding="2u">
              <Rows spacing="1.5u">
                {Array.from({ length: 12 }, (_, index) => (
                  <Text key={index} size="small">
                    {PARAGRAPH}
                  </Text>
                ))}
              </Rows>
            </Box>
          </ScrollArea>
        </Box>
        <ScrollArea maxHeight="medium" data-testid="short">
          <Text size="small">{PARAGRAPH}</Text>
        </ScrollArea>
      </Rows>
    </Box>
  ),
  play: async ({ canvas }) => {
    const long = canvas.getByTestId("long");
    const short = canvas.getByTestId("short");
    const viewport = long.querySelector('[data-slot="scroll-area-viewport"]')!;

    await waitFor(() => expect(edgeOf(long, "y-end")).toBeVisible());
    await expect(edgeOf(long, "y-start")).not.toBeVisible();
    await expect(edgeOf(short, "y-end")).not.toBeVisible();

    viewport.scrollTop = 120;
    await waitFor(() => expect(edgeOf(long, "y-start")).toBeVisible());
    await waitFor(() => expect(edgeOf(long, "y-end")).toBeVisible());

    viewport.scrollTop = viewport.scrollHeight;
    await waitFor(() => expect(edgeOf(long, "y-end")).not.toBeVisible());

    viewport.scrollTop = 120;
  },
};

/** `bleed` makes room at the sides, so the rows line up with the search field and keep their ring. */
export const Bleed: Story = {
  render: () => (
    <Box maxWidth="form" padding="3u">
      <Rows spacing="1u">
        <Input aria-label="Search files" />
        <ScrollArea maxHeight="medium" bleed="0.5u" data-testid="bleed">
          <Rows spacing="1u">
            {Array.from({ length: 12 }, (_, index) => (
              <Input key={index} aria-label={`File ${index + 1}`} />
            ))}
          </Rows>
        </ScrollArea>
      </Rows>
    </Box>
  ),
  play: async ({ canvas }) => {
    const outer = canvas.getByLabelText("Search files").getBoundingClientRect();
    const inner = canvas.getByLabelText("File 1").getBoundingClientRect();
    await expect(inner.left).toBeCloseTo(outer.left, 0);
    await expect(inner.right).toBeCloseTo(outer.right, 0);
  },
};

/** `fill` takes the height that is left in a column. */
export const Fill: Story = {
  render: () => (
    <Box display="flex" flexDirection="column" height="full" padding="2u" spacing="1u">
      <div className="flex h-80 max-w-sm flex-col gap-2">
        <Text size="small">Files</Text>
        <ScrollArea height="fill" frame="card" data-testid="fill">
          <Box padding="2u">
            {Array.from({ length: 30 }, (_, index) => (
              <Text key={index} size="small">
                locales/file-{index + 1}.json
              </Text>
            ))}
          </Box>
        </ScrollArea>
      </div>
    </Box>
  ),
  play: async ({ canvas }) => {
    const area = canvas.getByTestId("fill");
    const column = area.parentElement!.getBoundingClientRect();
    await expect(area.getBoundingClientRect().bottom).toBeCloseTo(column.bottom, 0);
  },
};

/** Tabbing through a long list keeps each row clear of the blur. */
export const FocusedRows: Story = {
  render: () => (
    <Box maxWidth="form" padding="2u">
      <List variant="divided" frame="card" size="small" maxHeight="medium">
        {Array.from({ length: 20 }, (_, index) => (
          <ListItem key={index}>
            <a href={`#file-${index}`}>locales/file-{index + 1}.json</a>
          </ListItem>
        ))}
      </List>
    </Box>
  ),
  play: async ({ canvas }) => {
    const link = canvas.getByText("locales/file-12.json");
    const root = link.closest('[data-slot="scroll-area"]')!;
    link.focus();
    await waitFor(() => expect(edgeOf(root, "y-end")).toBeVisible());
    const blur = edgeOf(root, "y-end").getBoundingClientRect();
    await waitFor(() =>
      expect(link.getBoundingClientRect().bottom).toBeLessThanOrEqual(blur.top + 1),
    );
  },
};

/** Add a horizontal `ScrollBar` for content that is wider than the area. */
export const Sideways: Story = {
  render: () => (
    <Box maxWidth="form" padding="2u">
      <ScrollArea>
        <Row spacing="1u">
          {Array.from({ length: 12 }, (_, index) => (
            <Badge key={index} variant="outline">
              Language {index + 1}
            </Badge>
          ))}
        </Row>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </Box>
  ),
  play: ({ canvasElement }) => waitForKeyboardAccess(canvasElement),
};
