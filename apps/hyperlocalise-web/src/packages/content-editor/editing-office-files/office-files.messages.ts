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
import { defineMessages } from "react-intl";

export const officeFilesMessages = defineMessages({
  saveEdits: {
    defaultMessage: "Save edits",
    id: "gXL7Y0+DUP",
    description: "Button to export Univer edits and upload the translated office file",
  },
  pagesFailed: {
    defaultMessage: "Couldn't show this file",
    id: "I8cvfCSqBi",
    description: "Title when the pages of an Office file could not be drawn in the content editor",
  },
  pagesFailedReason: {
    defaultMessage: "You can still translate its text.",
    id: "++zFjQDp+f",
    description: "Under the title when the pages of an Office file could not be drawn",
  },
  pagesTryAgain: {
    defaultMessage: "Try again",
    id: "g/AEvgHL5a",
    description: "Button that loads the pages of an Office file again",
  },
  officeSegmentsHeading: {
    defaultMessage: "Text",
    id: "2w737Ot4Fa",
    description:
      "Heading for the list of editable paragraphs or cells beside an Office file preview",
  },
  officeSegmentsHint: {
    defaultMessage: "Edits save as drafts. The preview is rebuilt from the saved text.",
    id: "B+2R+CguDm",
    description: "Hint above the editable paragraphs or cells of an Office file in File view",
  },
  officeSaveDrafts: {
    defaultMessage: "{count, plural, one {Save # draft} other {Save # drafts}}",
    id: "Qbj8FRFVfp",
    description: "Button that saves edited Office paragraphs or cells as draft translations",
  },
  officeNoDrafts: {
    defaultMessage: "Save drafts",
    id: "5QfuAoSaxP",
    description: "Disabled button that saves edited Office paragraphs or cells when none is edited",
  },
  officeSaveDraftsFailed: {
    defaultMessage:
      "{count, plural, one {# edit was not saved.} other {# edits were not saved.}} Check the highlighted fields.",
    id: "fuGS+tbzu0",
    description: "Error after saving Office File view edits when some drafts failed to save",
  },
  officeLoadMoreSegments: {
    defaultMessage: "Load more text",
    id: "IkjX3objbn",
    description: "Button that loads more paragraphs or cells into the Office File view list",
  },
  officeGroupSlide: {
    defaultMessage: "Slide {number}",
    id: "TV/xfNXFY0",
    description: "Group heading for paragraphs on a PowerPoint slide",
  },
  officeGroupNotes: {
    defaultMessage: "Speaker notes, slide {number}",
    id: "3NV0GFE6VT",
    description: "Group heading for paragraphs in PowerPoint speaker notes",
  },
  officeGroupDocument: {
    defaultMessage: "Document",
    id: "fmDOQaEtb/",
    description: "Group heading for paragraphs in the body of a Word document",
  },
  officeGroupHeader: {
    defaultMessage: "Header {number}",
    id: "YVSpc4Fgtj",
    description: "Group heading for paragraphs in a Word page header",
  },
  officeGroupFooter: {
    defaultMessage: "Footer {number}",
    id: "kbAlbZYGxZ",
    description: "Group heading for paragraphs in a Word page footer",
  },
  officeGroupFootnotes: {
    defaultMessage: "Footnotes",
    id: "w7GEIfNjc0",
    description: "Group heading for Word footnotes",
  },
  officeGroupEndnotes: {
    defaultMessage: "Endnotes",
    id: "tCdxVUY0DH",
    description: "Group heading for Word endnotes",
  },
  officeGroupComments: {
    defaultMessage: "Comments",
    id: "whMSAtiplz",
    description: "Group heading for Word comments",
  },
  officeGroupOther: {
    defaultMessage: "Other text",
    id: "NNpUXptuVe",
    description: "Group heading for Office text that is not on a slide, sheet, or Word part",
  },
  officeParagraph: {
    defaultMessage: "Paragraph {number}",
    id: "MM2Ni9bZuS",
    description: "Label for one editable paragraph of a Word or PowerPoint file",
  },
  officeAltText: {
    defaultMessage: "Picture description",
    id: "8NUekXkA3m",
    description:
      "Label for the editable alternative text of a picture, shape, chart or table in a Word or PowerPoint file",
  },
  officeAltTextTitle: {
    defaultMessage: "Picture title",
    id: "MMvyGCyUUp",
    description:
      "Label for the editable title that a picture, shape, chart or table in a Word or PowerPoint file has beside its alternative text",
  },
  officeGroupPage: {
    defaultMessage: "Page {number}",
    id: "eoEHqDK2SZ",
    description: "Group heading for PDF text blocks on one page",
  },
  emptySpreadsheet: {
    defaultMessage: "Empty spreadsheet",
    id: "+R0m4qdU29",
    description: "Shown in place of a spreadsheet preview that has no rows",
  },
  slideNumber: {
    defaultMessage: "Slide {number}",
    id: "oTqVO2xp7K",
    description: "Heading above the text of one slide in a presentation preview",
  },
  openFailedReason: {
    defaultMessage: "Close the file and open it again, or upload a translated copy.",
    id: "KF6TGTE1+E",
    description: "Reason under the notice when an Office file did not open for editing",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the file",
    id: "lL9eld2fFd",
    description: "Title of the notice when an edited Office file was not saved. The reason follows",
  },
});
