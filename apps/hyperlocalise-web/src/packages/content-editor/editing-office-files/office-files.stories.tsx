"use client";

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
import { fn, within } from "storybook/test";

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { OfficeFilePages } from "./office-file-pages";
import { ContentEditorOfficeFileViewerPane } from "./office-file-viewer";
import { ContentEditorOfficeSegmentFieldsPane } from "./office-segment-fields-pane";
import {
  CAT_STORY_OFFICE_DOCX_SOURCE_URL,
  CAT_STORY_OFFICE_PPTX_SOURCE_URL,
  CAT_STORY_OFFICE_XLSX_SOURCE_URL,
} from "./office-story-assets";

const meta = {
  title: "Packages/Content editor/Editing Office files/Office Files",
  component: ContentEditorOfficeFileViewerPane,
  parameters: { layout: "fullscreen" },
  args: {
    kind: "docx",
    role: "source",
    src: CAT_STORY_OFFICE_DOCX_SOURCE_URL,
    filename: "product-brief.docx",
    canEdit: false,
  },
  render: (args) => (
    <div className="flex h-screen flex-col">
      <ContentEditorOfficeFileViewerPane {...args} />
    </div>
  ),
} satisfies Meta<typeof ContentEditorOfficeFileViewerPane>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Document: Story = {};

export const Spreadsheet: Story = {
  args: { kind: "xlsx", src: CAT_STORY_OFFICE_XLSX_SOURCE_URL, filename: "metrics.xlsx" },
};

export const Slides: Story = {
  args: { kind: "pptx", src: CAT_STORY_OFFICE_PPTX_SOURCE_URL, filename: "review.pptx" },
};

export const NotTranslated: Story = { args: { role: "target", src: null } };

const string = (
  id: string,
  key: string,
  sourceText: string,
  targetText: string,
): ContentEditorSegment => ({
  id,
  index: 0,
  key,
  sourceText,
  targetText,
  sourceLocale: "en",
  targetLocale: "de",
  status: "pending",
});

/** For an Office file written from its strings: one field for each paragraph. */
export const StringFields: Story = {
  render: () => (
    <div className="flex h-screen flex-col">
      <ContentEditorOfficeSegmentFieldsPane
        segments={[
          string("1", "SLIDE_1_KEY_", "Quarterly review", "Quartalsbericht"),
          string("2", "SLIDE_2_KEY_", "Revenue grew by 12%", ""),
        ]}
        dirtySegmentIds={new Set(["1"])}
        canEdit
        hasMore={false}
        onChange={fn()}
        onSaveDrafts={fn(async () => {})}
      />
    </div>
  ),
};

/** A Word file to look at, not to edit, with everything that is in it. */
export const Pages: Story = {
  render: () => (
    <div className="relative h-screen">
      <OfficeFilePages
        kind="docx"
        src={CAT_STORY_OFFICE_DOCX_SOURCE_URL}
        emptyLabel="No translated file yet"
      />
    </div>
  ),
};

export const PagesThatCantBeDrawn: Story = {
  render: () => (
    <div className="relative h-screen">
      <OfficeFilePages
        kind="xlsx"
        src="data:application/octet-stream,not%20a%20workbook"
        emptyLabel="No translated file yet"
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText("Couldn't show this file");
  },
};
