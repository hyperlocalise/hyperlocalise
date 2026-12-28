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
import type { ContextMenuOpenContext } from "@pierre/trees";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { ALL_FILE_CAPABILITIES, createBrowsedFile } from "./browsed-file.fixture";
import { NO_FILE_CAPABILITIES } from "./file-actions";
import { ProjectFileTreeContextMenu } from "./project-file-tree-context-menu";

const file = createBrowsedFile({ sourcePath: "marketing/pricing.json" });

/** The tree gives the menu the row it opens from. */
const context = {
  anchorRect: { top: 24, right: 280, bottom: 48, left: 256, x: 256, y: 24, width: 24, height: 24 },
  close: fn(),
} as unknown as ContextMenuOpenContext;

const everyAction = {
  capabilitiesOf: () => ({ ...ALL_FILE_CAPABILITIES, canUseTranslationAsSource: true }),
  onViewStrings: fn(),
  onTranslateFile: fn(),
  onImportFile: fn(),
  onDownloadFile: fn(),
  onSegmentationSettings: fn(),
  onMessageFormatSettings: fn(),
  onImportSettings: fn(),
  onUseTranslationAsSource: fn(),
  onMoveFile: fn(),
  onDeleteFile: fn(),
};

const meta = {
  title: "Packages/Files/Browsing files/File Menu",
  component: ProjectFileTreeContextMenu,
  args: { file, context, fileActions: everyAction },
  argTypes: { context: { control: false }, fileActions: { control: false } },
} satisfies Meta<typeof ProjectFileTreeContextMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The settings open beside the row that opens them. */
export const FileSettings: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("menuitem", { name: "File settings" }));
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "Segmentation" })).toBeVisible(),
    );
  },
};

/** The repository would bring the file back, so it can't be moved or deleted here. */
export const FromRepository: Story = {
  args: {
    fileActions: {
      ...everyAction,
      capabilitiesOf: () => ({
        ...ALL_FILE_CAPABILITIES,
        canDeleteFile: false,
        deleteDisabledTitle: "Delete this file in its repository",
        canMoveFile: false,
        moveDisabledTitle: "Move this file in its repository",
      }),
    },
  },
};

/** A file of a connected TMS can only be opened. */
export const ConnectedTms: Story = {
  args: {
    file: createBrowsedFile({
      sourcePath: "crowdin/pricing.json",
      byteSize: null,
      provider: { resourceType: "file", externalResourceId: "42", revision: "7", format: "json" },
    }),
    fileActions: {
      ...everyAction,
      capabilitiesOf: () => ({ ...NO_FILE_CAPABILITIES, canOpenEditor: true }),
    },
  },
  play: async () => {
    await expect(await screen.findAllByRole("menuitem")).toHaveLength(1);
  },
};
