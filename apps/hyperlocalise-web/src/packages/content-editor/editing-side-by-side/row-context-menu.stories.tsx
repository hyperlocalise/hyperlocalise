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
import { useState } from "react";
import { expect, fireEvent, fn, waitFor, within } from "storybook/test";

import { createDropdownMenuController } from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import {
  ContentEditorRowContextMenu,
  ContentEditorRowMenuArea,
  ContentEditorRowMenuProvider,
  useContentEditorRowMenuSelection,
} from "./row-context-menu";

const STRINGS = ["Save changes", "Delete workspace", "Invite people"].map(
  (sourceText, index): ContentEditorSegment => ({
    id: `string-${index}`,
    index: index + 1,
    key: `settings.action_${index}`,
    sourceText,
    targetText: index === 0 ? "\u00c4nderungen speichern" : "",
    sourceLocale: "en",
    targetLocale: "de-DE",
    status: "pending",
  }),
);

function StringRows() {
  const [controller] = useState(() => createDropdownMenuController<string>());
  const selection = useContentEditorRowMenuSelection();
  if (!selection) return null;
  return (
    <Box padding="2u">
      <Rows spacing="1u">
        {STRINGS.map((string) => (
          <ContentEditorRowMenuArea
            key={string.id}
            controller={controller}
            segmentId={string.id}
            onOpen={selection.checkForRowMenu}
          >
            <Box padding="1u" border="standard" borderRadius="medium">
              <Text size="small">{string.sourceText}</Text>
            </Box>
          </ContentEditorRowMenuArea>
        ))}
      </Rows>
      <ContentEditorRowContextMenu
        controller={controller}
        selection={selection}
        row={{
          findSegment: (id) => STRINGS.find((string) => string.id === id),
          focus: fn(),
          approve: fn(),
          targetChange: fn(),
          addToIssueSheet: fn(),
          shareUrlFor: () => "https://example.com/string",
        }}
      />
    </Box>
  );
}

function Example({ checked: initial }: { checked: string[] }) {
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set(initial));
  return (
    <ContentEditorRowMenuProvider
      value={{
        getCheckedSegmentIds: () => checked,
        checkForRowMenu: (id) => setChecked((ids) => (ids.has(id) ? ids : new Set([id]))),
        releaseRowMenu: fn(),
        clearChecked: () => setChecked(new Set()),
        approve: fn(),
        hide: fn(),
        lock: fn(),
        editLabels: fn(),
        createTask: fn(),
      }}
    >
      <StringRows />
    </ContentEditorRowMenuProvider>
  );
}

const meta = { title: "CAT/Row Context Menu" } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneString: Story = {
  render: () => <Example checked={[]} />,
  play: async ({ canvasElement }) => {
    await fireEvent.contextMenu(within(canvasElement).getByText("Save changes"));
    const menu = await within(document.body).findByRole("menu");
    await waitFor(() => expect(menu).toBeVisible());
  },
};

export const SeveralStrings: Story = {
  render: () => <Example checked={["string-0", "string-1"]} />,
  play: async ({ canvasElement }) => {
    await fireEvent.contextMenu(within(canvasElement).getByText("Save changes"));
    const menu = await within(document.body).findByRole("menu", { name: /2/ });
    await waitFor(() => expect(menu).toBeVisible());
  },
};
