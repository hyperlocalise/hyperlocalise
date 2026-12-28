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

import {
  ContentEditorSourceTextEditingContext,
  ContentEditorSourceTextEditor,
  useContentEditorSourceTextEditing,
} from "./source-text-editor";

const editing = { canEdit: true, offerSmallFix: true, isSaving: false, onSave: fn() };

const meta = {
  title: "Packages/Content editor/Changing strings/Source Text Editor",
  component: ContentEditorSourceTextEditor,
  args: { segmentId: "1", sourceText: "Pay {total} now", isLocked: false, editing },
} satisfies Meta<typeof ContentEditorSourceTextEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Editing: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await expect(await canvas.findByRole("textbox")).toHaveValue("Pay {total} now");
  },
};

export const Locked: Story = { args: { isLocked: true } };

function SourceTextFromContext() {
  const fromContext = useContentEditorSourceTextEditing();
  if (!fromContext) return null;
  return (
    <ContentEditorSourceTextEditor
      segmentId="1"
      sourceText="Pay {total} now"
      isLocked={false}
      editing={fromContext}
    />
  );
}

/** The editor says once who may edit, and every string reads it. */
export const FromContext: Story = {
  render: () => (
    <ContentEditorSourceTextEditingContext value={editing}>
      <SourceTextFromContext />
    </ContentEditorSourceTextEditingContext>
  ),
};
