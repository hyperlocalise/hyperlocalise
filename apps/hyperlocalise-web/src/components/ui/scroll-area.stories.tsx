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

const meta = {
  title: "UI/Scroll Area",
  component: ScrollArea,
} satisfies Meta<typeof ScrollArea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <ScrollArea className="h-48 max-w-sm rounded-2xl border p-4">
      <div className="flex flex-col gap-3">
        {Array.from({ length: 12 }, (_, index) => (
          <p key={index} className="text-sm">
            Translation segment {index + 1}: Preserve placeholders and product names.
          </p>
        ))}
      </div>
    </ScrollArea>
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

/** Long text blurs at the bottom while there is more, and at the top once scrolled down. */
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
    await expect(edgeOf(long, "y-end")).toBeVisible();

    viewport.scrollTop = viewport.scrollHeight;
    await waitFor(() => expect(edgeOf(long, "y-end")).not.toBeVisible());

    viewport.scrollTop = 120;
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
