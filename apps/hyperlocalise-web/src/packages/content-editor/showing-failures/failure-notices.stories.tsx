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
import { expect, fn } from "storybook/test";

import { ContentEditorPageFailure, ContentEditorStringFailure } from "./failure-notices";
import { ContentEditorFailures, ContentEditorFailuresContext } from "./failures";

const stringFailure = new ContentEditorFailures();
stringFailure.addPlace("title");
stringFailure.showOnString("title", {
  title: "Couldn't lock the string",
  reason: "Only a project manager can lock this string.",
});

const pageFailure = new ContentEditorFailures();
pageFailure.addPlace();
pageFailure.showOnPage({
  title: "Couldn't lock the string",
  reason: "The server didn't answer.",
  segmentId: "title",
});

const meta = {
  title: "Packages/Content editor/Showing failures/Failure Notices",
  component: ContentEditorStringFailure,
  args: { segmentId: "title", targetLocale: "de" },
} satisfies Meta<typeof ContentEditorStringFailure>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UnderString: Story = {
  render: (args) => (
    <ContentEditorFailuresContext value={stringFailure}>
      <ContentEditorStringFailure {...args} />
    </ContentEditorFailuresContext>
  ),
};

/** It stays until the text is saved. */
export const SaveFailed: Story = {
  args: {
    formatChecks: [
      { id: "save-failed-title", label: "Save", status: "fail", message: "The text is too long." },
    ],
  },
};

const showString = fn();

/** Above the list, for a string that is not on screen. */
export const AboveList: Story = {
  render: () => (
    <ContentEditorFailuresContext value={pageFailure}>
      <ContentEditorPageFailure hasString={() => true} onShowString={showString} />
    </ContentEditorFailuresContext>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Show string" })).toBeInTheDocument();
  },
};
