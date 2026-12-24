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

import type { ContentEditorFileViewerId } from "@/components/content-editor/workspace/content-editor-file-view-capabilities";

export const contentEditorFileViewMessages = defineMessages({
  documentDetails: {
    defaultMessage: "Details",
    id: "DuOVHqu/z3",
    description: "Toggle document metadata",
  },
  compareOriginal: {
    defaultMessage: "Compare original",
    id: "PDhvQYumrb",
    description: "Show original document alongside translation",
  },
  closeComparison: {
    defaultMessage: "Close comparison",
    id: "kF7pSDBwvM",
    description: "Hide original document",
  },
  editCode: {
    defaultMessage: "Edit code",
    id: "AR/dTo8a7G",
    description: "Open lossless MDX code editor",
  },
  previewDocument: {
    defaultMessage: "Preview",
    id: "NWFVWNQUvP",
    description: "Show formatted MDX preview",
  },
  documentSaved: {
    defaultMessage: "Saved",
    id: "gUKW7EFmrx",
    description: "Document save status",
  },
  documentUnsaved: {
    defaultMessage: "Unsaved changes",
    id: "rGLAOwkIrN",
    description: "Document has unsaved edits",
  },
  documentSaving: {
    defaultMessage: "Saving…",
    id: "hPWS0NM0rZ",
    description: "Document save in progress",
  },
  documentSaveFailed: {
    defaultMessage: "Couldn't save. Your edits are still here. Try again.",
    id: "4udhUfp71o",
    description: "Document save failure",
  },
  documentActions: {
    defaultMessage: "File actions",
    id: "zJSyjlltSO",
    description: "Supplementary document actions menu",
  },
  sourceHeading: {
    defaultMessage: "Source ({locale})",
    id: "LZCFkSSHP6",
    description: "Heading for the source file pane in CAT File view",
  },
  targetHeading: {
    defaultMessage: "Translated ({locale})",
    id: "VkWvhhKis5",
    description: "Heading for the translated file pane in CAT File view",
  },
  uploadFile: {
    defaultMessage: "Upload translated file",
    id: "NglzlEjVxr",
    description: "Button to upload a replacement translated file in CAT File view",
  },
  regenerate: {
    defaultMessage: "Regenerate",
    id: "xVvlWpH5FH",
    description: "Button to regenerate the translated file with the agent in CAT File view",
  },
  generate: {
    defaultMessage: "Generate",
    id: "QhDAk8yitQ",
    description: "Button to generate the first translated file with AI in CAT File view",
  },
  generateDialogTitle: {
    defaultMessage: "Generate translation",
    id: "BydbarlJgJ",
    description: "Title for the CAT file view AI generate dialog when no target exists",
  },
  regenerateDialogTitle: {
    defaultMessage: "Regenerate translation",
    id: "yXsvLbPLZX",
    description: "Title for the CAT file view AI regenerate dialog when a target exists",
  },
  generateDialogDescription: {
    defaultMessage:
      "Add optional instructions for the AI model, then generate the translated file.",
    id: "1j5qZoDR84",
    description: "Description for the CAT file view AI generate/regenerate dialog",
  },
  generatePromptLabel: {
    defaultMessage: "Instructions for the model",
    id: "iK15Pu+eHU",
    description: "Label for the optional AI prompt textarea in CAT file view generate dialog",
  },
  generatePromptPlaceholderImage: {
    defaultMessage: "e.g. Keep the logo unchanged and translate on-screen text only.",
    id: "wGWzsLB7PP",
    description: "Placeholder for AI prompt when generating a translated image in CAT file view",
  },
  generatePromptPlaceholderVideo: {
    defaultMessage: "e.g. Keep the logo visible and match the original pacing and tone.",
    id: "nHm2321vb2",
    description: "Placeholder for AI prompt when generating a translated video in CAT file view",
  },
  generatePromptPlaceholderDocument: {
    defaultMessage: "e.g. Keep product names in English and preserve MDX components.",
    id: "XeXZ1sE3tK",
    description:
      "Placeholder for AI prompt when generating a translated Markdown/MDX document in CAT file view",
  },
  generatePromptPlaceholderHtml: {
    defaultMessage: "e.g. Keep product names in English and preserve HTML structure.",
    id: "D9fXWFcqNL",
    description:
      "Placeholder for AI prompt when generating a translated HTML document in CAT file view",
  },
  generatePromptPlaceholderDocx: {
    defaultMessage: "e.g. Preserve heading styles and leave company names untranslated.",
    id: "IbH+KBJEVh",
    description:
      "Placeholder for AI prompt when generating a translated Word file in CAT file view",
  },
  generatePromptPlaceholderXlsx: {
    defaultMessage: "e.g. Keep column headers formal and do not translate formula cells.",
    id: "Sgqu6sf3FE",
    description:
      "Placeholder for AI prompt when generating a translated spreadsheet in CAT file view",
  },
  generatePromptPlaceholderPptx: {
    defaultMessage: "e.g. Keep speaker notes concise and preserve slide layout.",
    id: "7F+nlF4WOX",
    description:
      "Placeholder for AI prompt when generating a translated presentation in CAT file view",
  },
  generatePromptPlaceholderDefault: {
    defaultMessage: "e.g. Add tone, terminology, or layout preferences for the model.",
    id: "VFu590psFB",
    description: "Fallback placeholder for AI prompt in CAT file view generate dialog",
  },
  generateFailed: {
    defaultMessage: "Couldn't generate the file",
    id: "bh/swl5LU5",
    description:
      "In the dialog that generates a translated file with AI, when it failed. The reason follows",
  },
  generateDialogCancel: {
    defaultMessage: "Cancel",
    id: "06WDA4hoab",
    description: "Cancel button in the CAT file view AI generate dialog",
  },
  saveEdits: {
    defaultMessage: "Save edits",
    id: "gXL7Y0+DUP",
    description: "Button to export Univer edits and upload the translated office file",
  },
  approve: {
    defaultMessage: "Approve",
    id: "NXryL5pUgk",
    description: "Primary action to approve the translated file in CAT File view",
  },
  previewUnsupported: {
    defaultMessage: "Preview is not available for this file type yet.",
    id: "x8Rt8oWLMk",
    description: "Empty state when CAT File view has no registered preview adapter",
  },
  sourceEmpty: {
    defaultMessage: "Source file unavailable",
    id: "1c3qg2u74K",
    description: "Empty state when the CAT File view source preview cannot be shown",
  },
  targetEmpty: {
    defaultMessage: "No translated file yet",
    id: "3wxYCVb3wu",
    description: "Empty state when the CAT File view target preview has no file",
  },
  targetUntranslatedHint: {
    defaultMessage:
      "No translated file yet, so this shows the source text as a starting point. Edit and save before approving.",
    id: "vgzH++XN6b",
    description:
      "Banner when a plain-text file has no translated target and the source text is prefilled",
  },
  documentLoadFailed: {
    defaultMessage: "Couldn't load the translated file",
    id: "WSz0hzjL5c",
    description: "Error when CAT document viewer fails to fetch an existing target file",
  },
  documentFrontmatter: {
    defaultMessage: "Document properties",
    id: "IBYpVWNrJA",
    description:
      "Heading for YAML metadata fields at the top of a Markdown/MDX document in CAT file view",
  },
  documentBody: {
    defaultMessage: "Body",
    id: "90JdQQe9zz",
    description: "Heading for the Markdown/MDX body editor in CAT document view",
  },
  documentEditorAria: {
    defaultMessage: "Translated document",
    id: "ooqPdhd9NW",
    description:
      "Accessible label for the raw Markdown/MDX document editor in Content Editor File view",
  },
  imageSourceAlt: {
    defaultMessage: "Source image",
    id: "86pJK6MuXF",
    description: "Alt text for the source image in CAT File view",
  },
  imageTargetAlt: {
    defaultMessage: "Translated image",
    id: "GWzwxQbAhe",
    description: "Alt text for the translated image in CAT File view",
  },
  previousFileAria: {
    defaultMessage: "Previous file",
    id: "tUQYErY0nj",
    description: "Accessible label for previous-file navigation in CAT File view",
  },
  nextFileAria: {
    defaultMessage: "Next file",
    id: "ShnGyATeRG",
    description: "Accessible label for next-file navigation in CAT File view",
  },
  showSource: {
    defaultMessage: "Show source",
    id: "PugY2uNCND",
    description: "Button to show the source file pane in CAT File view",
  },
  hideSource: {
    defaultMessage: "Hide source",
    id: "hGlGhqryiM",
    description: "Button to hide the source file pane in CAT File view",
  },
  showSourceAria: {
    defaultMessage: "Show source file",
    id: "VFeDyBNEpt",
    description: "Accessible label for showing the source pane in CAT File view",
  },
  hideSourceAria: {
    defaultMessage: "Hide source file",
    id: "U2RIqLyDQ1",
    description: "Accessible label for hiding the source pane in CAT File view",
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
  officeGroupPage: {
    defaultMessage: "Page {number}",
    id: "eoEHqDK2SZ",
    description: "Group heading for PDF text blocks on one page",
  },
  pdfBlock: {
    defaultMessage: "Block {number}",
    id: "B/d0rdoVJ/",
    description: "Label for one editable text block in a PDF file view",
  },
  pdfTargetNotReady: {
    defaultMessage: "No translated PDF yet. Showing the source file.",
    id: "Bmh0Lmd2wi",
    description: "Hint when the PDF preview falls back to the source file",
  },
  pdfOverflowWarning: {
    defaultMessage:
      "{count, plural, one {# block was shrunk or clipped to fit the layout.} other {# blocks were shrunk or clipped to fit the layout.}}",
    id: "JlI/Chw0Gc",
    description: "Warning when MarshalPDF could not fit some translated blocks",
  },
  pdfScriptUnsupported: {
    defaultMessage: "This PDF preview cannot render the target script yet.",
    id: "dwmJPhGlWT",
    description: "Error when the translated PDF uses an unsupported script",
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
});

export function contentEditorFileGeneratePromptPlaceholderMessage(
  viewerId: ContentEditorFileViewerId | null,
) {
  switch (viewerId) {
    case "image":
      return contentEditorFileViewMessages.generatePromptPlaceholderImage;
    case "video":
      return contentEditorFileViewMessages.generatePromptPlaceholderVideo;
    case "markdown":
      return contentEditorFileViewMessages.generatePromptPlaceholderDocument;
    case "html":
      return contentEditorFileViewMessages.generatePromptPlaceholderHtml;
    case "docx":
      return contentEditorFileViewMessages.generatePromptPlaceholderDocx;
    case "xlsx":
      return contentEditorFileViewMessages.generatePromptPlaceholderXlsx;
    case "pptx":
      return contentEditorFileViewMessages.generatePromptPlaceholderPptx;
    default:
      return contentEditorFileViewMessages.generatePromptPlaceholderDefault;
  }
}
