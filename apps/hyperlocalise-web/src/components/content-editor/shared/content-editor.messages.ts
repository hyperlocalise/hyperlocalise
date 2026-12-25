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

export const contentEditorWorkspaceMessages = defineMessages({
  tabEdit: {
    defaultMessage: "Edit",
    id: "HrB9mIwARt",
    description: "Compact CAT workspace tab for the translation editor",
  },
  tabQueue: {
    defaultMessage: "Queue",
    id: "jEsou0wF0/",
    description: "Compact CAT workspace tab for the segment queue",
  },
  tabAi: {
    defaultMessage: "AI",
    id: "X9FvsfXTfJ",
    description: "Compact CAT workspace tab for translation intelligence",
  },
});

export const contentEditorQueuePanelMessages = defineMessages({
  queueActionsAria: {
    defaultMessage: "Queue actions",
    id: "fDknk0nTC0",
    description: "Accessible label for the queue overflow actions button",
  },
  downloadFiltered: {
    defaultMessage: "Download",
    id: "kUl1Jpz/6B",
    description: "Button label to download the filtered CAT queue view",
  },
  downloadFilteredAria: {
    defaultMessage: "Download filtered view",
    id: "2B2vocYfiC",
    description: "Accessible label for downloading the filtered CAT queue",
  },
  downloadFilteredFormatLabel: {
    defaultMessage: "Format",
    id: "D/arw4JcTP",
    description: "Label above download format options in the CAT queue",
  },
  bulkSelectAll: {
    defaultMessage: "Select all visible",
    id: "1v2hbAXp/Y",
    description: "Bulk action to select every segment in the current queue view",
  },
  bulkSelectionSummary: {
    defaultMessage: "{count} selected",
    id: "uZnk0UoDEu",
    description: "Summary of how many CAT queue segments are selected for bulk actions",
  },
  showSelection: {
    defaultMessage: "Select",
    id: "LAx6QaaPwX",
    description: "Label for the toggle that shows bulk-selection checkboxes in the CAT queue list",
  },
  showSelectionAria: {
    defaultMessage: "Show bulk selection checkboxes",
    id: "oCFslUs6eA",
    description: "Accessible label for the CAT queue bulk selection mode toggle",
  },
});

export const contentEditorWorkspaceContainerMessages = defineMessages({
  saveFailedLabel: {
    defaultMessage: "Save failed",
    id: "JikjOnc0U+",
    description: "CAT format check label when saving a translation fails",
  },
  concordanceSearchLabel: {
    defaultMessage: "Concordance search",
    id: "7lj/bHhabs",
    description: "CAT format check label when glossary and TM lookup fails",
  },
  concordanceSearchFailed: {
    defaultMessage: "Couldn't search the glossary and TM.",
    id: "wDaeP75mYk",
    description: "Fallback error when glossary and translation memory lookup fails",
  },
  aiRecommendationLabel: {
    defaultMessage: "AI recommendation",
    id: "itUSZfLzOK",
    description: "CAT format check label when AI translation recommendation fails",
  },
  aiRecommendationFailed: {
    defaultMessage: "Couldn't generate the AI translation recommendation.",
    id: "9iDTq7S9hg",
    description: "Fallback error when AI translation recommendation generation fails",
  },
  contextLookupLabel: {
    defaultMessage: "Context lookup",
    id: "baKeJi7lvv",
    description: "CAT format check label when repository context lookup fails",
  },
  contextLookupFailed: {
    defaultMessage: "Couldn't look up the repository context.",
    id: "8pP9wVPs6T",
    description: "Fallback error when repository context lookup fails",
  },
  visualContextLoadFailed: {
    defaultMessage: "Couldn't load the in-context preview from the provider.",
    id: "orq/QuS79V",
    description: "Fallback error when TMS visual context preview fails to load",
  },
  unsavedPageNavigationTitle: {
    defaultMessage: "Leave page with unsaved changes?",
    id: "mctwKXU94p",
    description: "Title when leaving the CAT workspace with unsaved target text",
  },
  unsavedPageNavigationDescription: {
    defaultMessage: "Some segments have unsaved edits. Leave without saving?",
    id: "mmB/r+ohDb",
    description: "Body when leaving the CAT workspace with unsaved target text",
  },
  unsavedNavigationStay: {
    defaultMessage: "Stay",
    id: "+EhuajKQYW",
    description: "Cancel button for unsaved changes navigation guard",
  },
  unsavedNavigationDiscard: {
    defaultMessage: "Leave without saving",
    id: "VR+xvnXyUj",
    description: "Confirm button to navigate away without saving target edits",
  },
});

export const contentEditorIntelligencePanelMessages = defineMessages({
  panelTitle: {
    defaultMessage: "Translation Intelligence",
    id: "uR9VI1Hsnk",
    description: "Heading for the CAT translation intelligence side panel",
  },
  panelDescription: {
    defaultMessage: "Context and terminology for this string.",
    id: "bzdmXkD3a+",
    description: "Supporting copy below the CAT translation intelligence panel heading",
  },
  fileContextTitle: {
    defaultMessage: "Context attached in the file",
    id: "HZtAltEBuQ",
    description: "Section heading for developer context attached in the source file",
  },
  fileContextAria: {
    defaultMessage: "File context",
    id: "9RkSMcYnN2",
    description: "Accessible label for file-attached context markdown content",
  },
  noFileContext: {
    defaultMessage: "No context is attached to this string in the source file.",
    id: "H3PhSgBYwu",
    description: "Empty state when no developer context is attached in the source file",
  },
  noRepositoryContext: {
    defaultMessage: "No repository context was found for this string.",
    id: "30EiG+BWcI",
    description: "Empty state when agent repository context lookup returns nothing",
  },
  translationMemory: {
    defaultMessage: "Translation memory",
    id: "okYWXGLSBl",
    description: "Section heading for translation memory matches in the intelligence panel",
  },
  translationMemoryMatchCount: {
    defaultMessage: "{count, plural, one {# match} other {# matches}}",
    id: "7IPdyrPeiO",
    description: "Badge on the Translation Memory section showing how many matches were found",
  },
  approvedAria: {
    defaultMessage: "Approved",
    id: "jGuaDovXli",
    description: "Accessible label for an approved glossary term",
  },
  forbiddenInTargetAria: {
    defaultMessage: "Forbidden term used in translation",
    id: "gEtNXv9OoK",
    description: "Accessible label when a forbidden glossary term appears in the target text",
  },
  matchPercent: {
    defaultMessage: "{matchPercent}% match",
    id: "c8ULJQ9Qs8",
    description: "Translation memory match quality badge",
  },
  matchKindExact: {
    defaultMessage: "100% match",
    id: "hhrYYWvHkj",
    description: "Badge label for an exact translation memory match",
  },
  projectGlossary: {
    defaultMessage: "Project Glossary",
    id: "SLnLYAC4Ib",
    description: "Link to the source glossary for a CAT concept",
  },
});

export const contentEditorEditorPanelMessages = defineMessages({
  previous: {
    defaultMessage: "Previous",
    id: "tTTsndxkMz",
    description: "Desktop navigation button to the previous segment",
  },
  next: {
    defaultMessage: "Next",
    id: "4R0gB8zCuT",
    description: "Desktop navigation button to the next segment",
  },
  queryAction: {
    defaultMessage: "Manage queries",
    id: "Pn9lHJsKF0",
    description: "Secondary action to manage queries for the current CAT segment",
  },
  commentAuthorReviewer: {
    defaultMessage: "Reviewer",
    id: "dLflEs1D1h",
    description: "Default author name for locally added segment comments",
  },
  commentCreatedJustNow: {
    defaultMessage: "Just now",
    id: "LOKE6DdX5z",
    description: "Timestamp label for a comment added moments ago",
  },
  commentPostFailed: {
    defaultMessage: "Couldn't post the comment. Try again.",
    id: "w7AwnxQzCY",
    description: "Error message when posting a segment comment to the TMS fails",
  },
  commentResolveFailed: {
    defaultMessage: "Couldn't resolve the issue. Try again.",
    id: "9cgm8s1Wvy",
    description: "Error message when resolving a Crowdin issue comment fails",
  },
  shareSegment: {
    defaultMessage: "Copy link",
    id: "H7+t0VoSpu",
    description: "Button to copy a shareable link to the current CAT segment",
  },
  shareSegmentCopied: {
    defaultMessage: "Link copied",
    id: "0YoaNbe8v4",
    description: "Tooltip after a CAT segment share link is copied to the clipboard",
  },
  shareSegmentFailed: {
    defaultMessage: "Couldn't copy the link",
    id: "MSOJ1d2xGx",
    description: "Tooltip when copying a CAT segment share link fails",
  },
  shareSegmentAria: {
    defaultMessage: "Copy link to this segment",
    id: "CqDUHu+YvU",
    description: "Accessible label for the CAT segment share link button",
  },
});

export const contentEditorPanelErrorBoundaryMessages = defineMessages({
  queuePanelTitle: {
    defaultMessage: "Couldn't load the queue panel",
    id: "+6zDvavi/X",
    description: "Error boundary title when the CAT queue panel crashes",
  },
  editorPanelTitle: {
    defaultMessage: "Couldn't load the editor panel",
    id: "Ds0FuFpWtQ",
    description: "Error boundary title when the CAT editor panel crashes",
  },
  intelligencePanelTitle: {
    defaultMessage: "Couldn't load the intelligence panel",
    id: "xkaxWecWeC",
    description: "Error boundary title when the CAT intelligence panel crashes",
  },
  filesPanelTitle: {
    defaultMessage: "Couldn't load the files panel",
    id: "Aay+/AlhMQ",
    description: "Error boundary title when the Content Editor files sidebar crashes",
  },
  workspaceTitle: {
    defaultMessage: "Couldn't load the Content Editor",
    id: "k/VsWigM5y",
    description: "Error boundary title when the full Content Editor crashes",
  },
  description: {
    defaultMessage:
      "Something went wrong in this part of the tool. You can retry or keep working in the other panels.",
    id: "e7p8bFrcw5",
    description: "Error boundary description shown when a CAT panel crashes",
  },
  retry: {
    defaultMessage: "Try again",
    id: "27qrEmB3yO",
    description: "Button label to retry rendering a crashed CAT panel",
  },
  sectionDescription: {
    defaultMessage: "Couldn't load this section. The rest of the editor still works.",
    id: "qCJfWwvlpO",
    description: "Inline error shown when one section inside a CAT panel crashes",
  },
});

export const contentEditorWorkspaceViewModeMessages = defineMessages({
  multilingualView: {
    defaultMessage: "Multilingual",
    id: "vB15JCGjFn",
    description: "CAT view with a column for each language",
  },
  viewModeAria: {
    defaultMessage: "Content Editor view mode",
    id: "TEw3QR5zHs",
    description: "Accessible label for the Content Editor view mode switcher",
  },
  sideBySideView: {
    defaultMessage: "Side by side",
    id: "EkIRMNMq59",
    description: "CAT workspace view mode with source and translation columns",
  },
  fileView: {
    defaultMessage: "File view",
    id: "aHtGik8gUy",
    description: "CAT workspace view mode that previews source and translated files side by side",
  },
});

export const contentEditorSideBySidePanelMessages = defineMessages({
  keyColumn: {
    defaultMessage: "Key & context",
    id: "o2DtmdIldt",
    description: "Column heading for string keys and file paths in side-by-side CAT view",
  },
  keyField: {
    defaultMessage: "Key",
    id: "5ug+haPHOx",
    description: "Label for the string key in the CAT details panel",
  },
  locationField: {
    defaultMessage: "Location",
    id: "2ACZd8DTJY",
    description: "Label for the file path of a string in the CAT details panel",
  },
  statusField: {
    defaultMessage: "Status",
    id: "g47ng636tH",
    description: "Label for the review status of a string in the CAT details panel",
  },
  sourceTextField: {
    defaultMessage: "Source text",
    id: "fehpmLPnhK",
    description: "Label for the source text of a string in the CAT details panel",
  },
  translationField: {
    defaultMessage: "Translation ({locale})",
    id: "Zrl4duXBNI",
    description: "Label for the translated text of a string in the CAT details panel",
  },
  panelLocaleNote: {
    defaultMessage: "Showing {language}",
    id: "Z3n9AzmQIr",
    description:
      "Line at the top of a CAT editor tool panel when it shows the language of the cell clicked in the all-languages table, not the file's language",
  },
  noTmMatches: {
    defaultMessage: "No translation memory matches for this string.",
    id: "Xduo9ENAfV",
    description: "Empty state for the TM tab in the CAT editor when the string has no matches",
  },
  tmLookupFailed: {
    defaultMessage: "Couldn't load translation memory matches for this string.",
    id: "QQ7EqKm0no",
    description:
      "Error state for the TM tab in the CAT editor when looking up the string's translation memory and glossary matches failed",
  },
  tmLookupRetry: {
    defaultMessage: "Try again",
    id: "AH2lEs+F5+",
    description:
      "Button in the CAT editor's TM tab that looks up the string's translation memory and glossary matches again after a failure",
  },
  noQaChecks: {
    defaultMessage: "No QA checks for this string.",
    id: "qN0wGv1fCg",
    description: "Empty state for the QA checks tab in the CAT details panel",
  },
  intelligencePanelTitle: {
    defaultMessage: "Translation intelligence",
    id: "8Tp9Y/Dgx2",
    description: "Heading for the bottom intelligence panel in side-by-side CAT view",
  },
});
