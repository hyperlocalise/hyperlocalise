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
import { nearbyStringsFixture } from "./nearby-strings.fixture";
import { useState } from "react";
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { ContentEditorRowMenuProvider } from "@/packages/content-editor/editing-side-by-side/row-context-menu";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorNewStringsNotice } from "./new-strings-notice";
import { ContentEditorQueueVirtualList } from "./string-list";
import { ContentEditorQueuePanel } from "./string-list-panel";
import { ContentEditorQueueSkeletonList } from "./string-list-skeleton";

const TEXTS = [
  "Welcome back, {name}",
  "Delete this workspace permanently? This removes every project, file and translation in it.",
  "Save",
  "{count, plural, one {# file} other {# files}}",
  "Read the <a>terms</a>",
];

const STRINGS: ContentEditorSegment[] = Array.from({ length: 40 }, (_, index) => ({
  id: `string-${index}`,
  index: index + 1,
  key: `workspace.settings.message_${index}`,
  sourcePath: "locales/en.json",
  sourceText: TEXTS[index % TEXTS.length]!,
  targetText: "",
  sourceLocale: "en",
  targetLocale: "de-DE",
  status: "pending",
  isLocked: index === 1,
  isHidden: index === 2,
  repetitionCount: index === 3 ? 4 : undefined,
}));

function Example(props: Partial<React.ComponentProps<typeof ContentEditorQueuePanel>>) {
  const [selected, setSelected] = useState("string-0");
  return (
    <div className="h-[32rem] max-w-md">
      <ContentEditorQueuePanel
        segments={STRINGS}
        selectedSegmentId={selected}
        dirtySegmentIds={new Set(["string-1"])}
        onSelectSegment={setSelected}
        {...props}
      />
    </div>
  );
}

const meta = { title: "CAT/String List" } satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const lockString = fn();

/** The strings beside the editor have the same menu as the rows of the grid. */
export const RightClick: Story = {
  render: () => (
    <ContentEditorRowMenuProvider
      value={{
        getCheckedSegmentIds: () => new Set(),
        checkForRowMenu: fn(),
        releaseRowMenu: fn(),
        clearChecked: fn(),
        lock: lockString,
        shareUrlOf: () => "https://example.com/string",
      }}
    >
      <Example />
    </ContentEditorRowMenuProvider>
  ),
  play: async ({ canvas, userEvent: user }) => {
    const row = await canvas.findByRole("button", { name: /^05/ });
    await user.pointer({ keys: "[MouseRight]", target: row });
    await user.click(await screen.findByRole("menuitem", { name: "Lock string" }));
    await expect(lockString).toHaveBeenCalled();
    await user.pointer({ keys: "[MouseRight]", target: row });
    await user.click(await screen.findByRole("menuitem", { name: "Open string" }));
    await expect(screen.queryByRole("menuitem", { name: "Open string" })).toBeNull();
  },
};

export const Default: Story = {
  render: () => (
    <Example
      newStringsNotice={<ContentEditorNewStringsNotice isWaiting onShow={fn()} />}
      pagination={{ offset: 0, limit: 40, returnedCount: 40, totalCount: 90, hasMore: true }}
      hasMoreQueue
      onLoadMoreQueue={fn()}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: /^02/ }));
    await expect(canvas.getByRole("button", { name: "Load more" })).toBeVisible();
  },
};

export const NearbyStrings: Story = {
  render: () => <Example nearbyStrings={nearbyStringsFixture("string-0", "string-1")} />,
};

export const Empty: Story = { render: () => <Example segments={[]} /> };

export const NoMatches: Story = {
  render: () => <Example segments={[]} search="invoice" onResetFilters={fn()} />,
};

export const ReadingTheFile: Story = {
  render: () => <Example segments={[]} ingestState="ingesting" />,
};

export const Loading: Story = {
  render: () => (
    <Box padding="2u">
      <ContentEditorQueueSkeletonList rowCount={4} />
    </Box>
  ),
};

export const Selecting: Story = {
  render: () => (
    <div className="flex h-80 max-w-md flex-col">
      <ContentEditorQueueVirtualList
        segments={STRINGS}
        selectedSegmentId="string-0"
        checkedSegmentIds={new Set(["string-1"])}
        showSelection
        onToggleSegmentChecked={fn()}
        onSelectSegment={fn()}
        density="compact"
      />
    </div>
  ),
};
