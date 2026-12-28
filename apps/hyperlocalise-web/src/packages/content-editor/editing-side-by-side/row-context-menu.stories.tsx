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
import { expect, fireEvent, fn, screen, waitFor, within } from "storybook/test";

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
    status: index === 0 ? "needs_review" : "pending",
    // The first two share a limit.
    ...(index < 2 ? { maxLength: 24 } : {}),
  }),
);

const openString = fn();
const editLimit = fn();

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
          focus: openString,
          approve: fn(),
          targetChange: fn(),
          addToIssueSheet: fn(),
          isOpen: (id) => id === "string-2",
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
        editLimit,
        deleteComments: fn(),
        createTask: fn(),
        shareUrlOf: () => "https://example.com/string",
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
    const menu = await screen.findByRole("menu", { name: "String actions" });
    await waitFor(() => expect(menu).toBeVisible());
    // It says what the string is now, before anyone opens it.
    await expect(
      within(menu).getByRole("menuitem", { name: /^Approve Needs review/ }),
    ).toBeVisible();
    await expect(
      within(menu).getByRole("menuitem", { name: "Copy link to this string" }),
    ).toBeVisible();
    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Open string" }));
    await expect(openString).toHaveBeenCalledWith("string-0");
  },
};

export const SeveralStrings: Story = {
  render: () => <Example checked={["string-0", "string-1"]} />,
  play: async ({ canvasElement }) => {
    await fireEvent.contextMenu(within(canvasElement).getByText("Save changes"));
    const menu = await screen.findByRole("menu", { name: "Actions for 2 strings" });
    await waitFor(() => expect(within(menu).getByText("2 selected strings")).toBeVisible());
    // The strings differ, so no status stands beside Approve.
    await expect(within(menu).getByRole("menuitem", { name: "Approve 2 strings" })).toBeVisible();
    await expect(within(menu).queryByRole("menuitem", { name: "Open string" })).toBeNull();
    await expect(within(menu).getByRole("menuitem", { name: "Delete comments…" })).toBeVisible();
    // Both strings have the same limit, so it stands beside the item that changes it.
    await fireEvent.click(within(menu).getByRole("menuitem", { name: "Character limit… 24" }));
    await expect(editLimit).toHaveBeenCalledOnce();
  },
};
