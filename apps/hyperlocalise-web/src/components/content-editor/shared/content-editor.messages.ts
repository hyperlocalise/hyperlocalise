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
  emptyQueue: {
    defaultMessage: "No segments in queue.",
    id: "WrdM0sMy06",
    description: "Empty state when the CAT translation queue has no segments",
  },
  extractingSegments: {
    defaultMessage: "Extracting segments…",
    id: "LSOvRPa3l7",
    description: "Empty CAT queue while source-file ingest is still extracting keys",
  },
  ingestFailed: {
    defaultMessage: "Segment extraction failed.",
    id: "UmTWkWzuia",
    description: "Empty CAT queue when source-file ingest failed without a stored error",
  },
  ingestFailedWithReason: {
    defaultMessage: "Segment extraction failed: {error}",
    id: "mmKO3H+Z1c",
    description: "Empty CAT queue when source-file ingest failed with a stored error",
  },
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
  queueTitle: {
    defaultMessage: "Queue",
    id: "EUZbcVhX5v",
    description: "Heading for the CAT segment queue panel",
  },
  loadingSegmentsAria: {
    defaultMessage: "Loading segments",
    id: "XUGFGcmuvI",
    description: "Accessible label while the CAT segment queue skeleton is shown",
  },

  filterQueueAria: {
    defaultMessage: "Filter queue",
    id: "qSH0vWKsTL",
    description: "Accessible label for the queue filter button",
  },
  queueActionsAria: {
    defaultMessage: "Queue actions",
    id: "fDknk0nTC0",
    description: "Accessible label for the queue overflow actions button",
  },
  searchPlaceholder: {
    defaultMessage: "Search key, source, or translation…",
    id: "extNy23p4p",
    description: "Placeholder for CAT queue search input",
  },
  searchAria: {
    defaultMessage: "Search segments by key, source text, or translation",
    id: "Kjim0yzISM",
    description: "Accessible label for CAT queue search input",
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
  emptySearchResults: {
    defaultMessage: "No segments match your search.",
    id: "ypyJIGOXrt",
    description: "Empty state when CAT queue search returns no segments",
  },
  paginationSummary: {
    defaultMessage: "{count, plural, one {# loaded} other {# loaded}}{more}",
    id: "s+9kMIBKb0",
    description: "Infinite-scroll summary for loaded CAT queue segments",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "4mrug10+v6",
    description: "Button label to load more CAT queue segments",
  },
  loadingMoreStrings: {
    defaultMessage: "Loading more strings",
    id: "2xWGGVcxgd",
    description:
      "Accessible status for the placeholder row at the end of the editor list while more strings can load",
  },
  unsavedChangesAria: {
    defaultMessage: "Unsaved changes",
    id: "CHs2ugz7iN",
    description: "Accessible label for queue row indicator when a segment has unsaved edits",
  },
  filterAll: {
    defaultMessage: "Show all",
    id: "aggh0s0fXQ",
    description: "CAT queue filter option showing every segment in file order",
  },
  filterUntranslated: {
    defaultMessage: "Untranslated",
    id: "Kdyh8ZKnlc",
    description: "CAT queue filter option for segments without a target translation",
  },
  filterNeedsReview: {
    defaultMessage: "Not approved",
    id: "rH4ldF4MqE",
    description: "CAT queue filter option for translated segments awaiting review",
  },
  filterReviewed: {
    defaultMessage: "Approved",
    id: "F6X8Sh27Q0",
    description: "CAT queue filter option for approved segments",
  },
  filterHasIssues: {
    defaultMessage: "With unresolved issues",
    id: "beHJ/K7bHj",
    description: "CAT queue filter option for segments with open issue comments",
  },
  filterSkipped: {
    defaultMessage: "Skipped",
    id: "75tLVTlfqV",
    description: "CAT queue filter option for skipped segments",
  },
  filterHidden: {
    defaultMessage: "Hidden",
    id: "FEprezMr/U",
    description: "CAT queue filter option for hidden source strings",
  },
  filterNotHidden: {
    defaultMessage: "Not hidden",
    id: "lhCQmBN6w4",
    description: "CAT queue filter option that excludes hidden source strings",
  },
  filterUnsaved: {
    defaultMessage: "Unsaved translations",
    id: "HxWBdm4nhz",
    description: "CAT queue filter option for segments with unsaved drafts in this session",
  },
  filterQaIssues: {
    defaultMessage: "QA issues",
    id: "a8SQvqjTx9",
    description: "CAT queue filter option for Crowdin strings with QA issues",
  },
  filterMachineTranslated: {
    defaultMessage: "Pre-translated",
    id: "IVW+tJJfb8",
    description: "CAT queue filter option for Crowdin pre-translated strings",
  },
  filterOrigin: {
    defaultMessage: "Text from",
    id: "8KajkZaGcf",
    description:
      "CAT queue filter: narrows strings by who wrote the translation's text. The value follows it, such as AI, Translation memory or Person",
  },
  filterTranslatedBy: {
    defaultMessage: "Translated by",
    id: "BlfMJIRMLW",
    description:
      "CAT queue filter: narrows strings to those whose current translation a chosen workspace member, the AI agent, or a job wrote",
  },
  filterSourceChanged: {
    defaultMessage: "Source changed",
    id: "KMpfocoJBP",
    description:
      "CAT queue filter option for translations whose source text changed after they were written or approved",
  },
  filterSourceReview: {
    defaultMessage: "Source to review",
    id: "JpDBvIi5Nz",
    description:
      "Content Editor queue filter option for strings whose source text waits for approval before translation",
  },
  filterChangedSinceSync: {
    defaultMessage: "New or changed since last sync",
    id: "4JkCpcKYhX",
    description:
      "CAT queue filter option for source strings that the last repository sync, or the last file upload, added or changed",
  },
  filterWithComments: {
    defaultMessage: "With comments",
    id: "DU3T9+E0+x",
    description: "CAT queue filter option for Crowdin strings that have comments",
  },
  sortQueueAria: {
    defaultMessage: "Sort queue",
    id: "F9y826AvJs",
    description: "Accessible label for the CAT queue sort menu",
  },
  sortFileOrder: {
    defaultMessage: "File order",
    id: "O3nJ0XBCbB",
    description: "CAT queue sort option that keeps file or key order",
  },
  sortFileOrderDesc: {
    defaultMessage: "Reverse file order",
    id: "D+vGmRxuAS",
    description: "CAT queue sort option that reverses file or key order",
  },
  sortUntranslatedFirst: {
    defaultMessage: "Untranslated first",
    id: "UWZ1G1FSvB",
    description: "CAT queue sort option that shows untranslated segments first",
  },
  sortKeyAsc: {
    defaultMessage: "Key (A–Z)",
    id: "o+QO1B+mRZ",
    description: "CAT queue sort option that sorts segments alphabetically by key A to Z",
  },
  sortKeyDesc: {
    defaultMessage: "Key (Z–A)",
    id: "7Hk6eE87HQ",
    description: "CAT queue sort option that sorts segments reverse-alphabetically by key Z to A",
  },
  sortSourceLengthAsc: {
    defaultMessage: "Shortest source first",
    id: "VyJLrxojwW",
    description: "CAT queue sort option that sorts segments by shortest source text first",
  },
  sortSourceLengthDesc: {
    defaultMessage: "Longest source first",
    id: "t4TOC8ol6C",
    description: "CAT queue sort option that sorts segments by longest source text first",
  },
  sortUpdatedDesc: {
    defaultMessage: "Recently updated",
    id: "xhbua3jYsa",
    description: "CAT queue sort option that sorts segments by most recently updated first",
  },
  sortUpdatedAsc: {
    defaultMessage: "Oldest updated",
    id: "ZtF4h9/ZA5",
    description: "CAT queue sort option that sorts segments by least recently updated first",
  },
  sortCreatedDesc: {
    defaultMessage: "Newest added",
    id: "juzRruFWDX",
    description: "CAT queue sort option that sorts segments by most recently created first",
  },
  sortCreatedAsc: {
    defaultMessage: "Oldest added",
    id: "vvkHMGcoso",
    description: "CAT queue sort option that sorts segments by earliest created first",
  },
  sortQaIssuesDesc: {
    defaultMessage: "Most QA issues",
    id: "flSad6ZP2u",
    description: "CAT queue sort option that sorts segments by open QA issue count descending",
  },
  emptyFilterResults: {
    defaultMessage: "No segments match this filter.",
    id: "oY/dfpDvR7",
    description: "Empty state when CAT queue status filter returns no segments",
  },
  bulkApprove: {
    defaultMessage: "Approve selected",
    id: "sPeeyibl9Y",
    description: "Bulk action to approve all selected CAT segments",
  },
  bulkSkip: {
    defaultMessage: "Skip selected",
    id: "zCn3UqvqWI",
    description: "Bulk action to skip all selected CAT segments",
  },
  bulkHide: {
    defaultMessage: "Hide selected",
    id: "wz/8hP0meZ",
    description: "Bulk action to hide selected native CAT source strings from translation jobs",
  },
  bulkUnhide: {
    defaultMessage: "Unhide selected",
    id: "/CNawd2WG2",
    description:
      "Bulk action to make selected native CAT source strings visible to translation jobs",
  },
  bulkLock: {
    defaultMessage: "Lock selected",
    id: "HazwWhJHjo",
    description: "Bulk action to lock selected CAT segments against accidental edits",
  },
  bulkUnlock: {
    defaultMessage: "Unlock selected",
    id: "RdS22zCv6k",
    description: "Bulk action to unlock selected CAT segments so they can be edited",
  },
  bulkApproveInLanguage: {
    defaultMessage: "Approve in {language}",
    id: "NM+znbA1FV",
    description:
      "Bulk action in the multilingual table: approve the selected strings' translations in one language, named by the toolbar's language picker",
  },
  bulkLockInLanguage: {
    defaultMessage: "Lock in {language}",
    id: "K+XUbo+2o8",
    description:
      "Bulk action in the multilingual table: lock the selected strings' translations in one language against edits",
  },
  bulkUnlockInLanguage: {
    defaultMessage: "Unlock in {language}",
    id: "MpFVCAtnHS",
    description:
      "Bulk action in the multilingual table: unlock the selected strings' translations in one language",
  },
  keyJobScope: {
    defaultMessage: "Showing the strings of one task",
    id: "ieniHtb4tT",
    description: "Notice above the queue when it is limited to a key job's strings",
  },
  newTaskHint: {
    defaultMessage: "Tick the strings for the new task, then choose More → Add to a task…",
    id: "cGEOyVkohh",
    description:
      "Notice above the queue when the editor was opened from the jobs page to make a task from strings",
  },
  newTaskHintDismiss: {
    defaultMessage: "Dismiss",
    id: "3Yr0O98xb/",
    description: "Hides the notice that explains how to make a task from strings",
  },
  keyJobShowAll: {
    defaultMessage: "Show all strings",
    id: "3utulgy/hh",
    description: "Leaves the key job view and shows every string of the project",
  },
  bulkEditTags: {
    defaultMessage: "Edit tags…",
    id: "RSwnlVqhIH",
    description: "Bulk action that adds or removes tags on the selected strings",
  },
  bulkCreateTask: {
    defaultMessage: "Add to a task…",
    id: "8DTgncaRKl",
    description: "Bulk action that puts the selected strings into a new or open task for people",
  },
  bulkSelectAll: {
    defaultMessage: "Select all visible",
    id: "1v2hbAXp/Y",
    description: "Bulk action to select every segment in the current queue view",
  },
  bulkClearSelection: {
    defaultMessage: "Clear selection",
    id: "whr/nciIbp",
    description: "Bulk action to clear the current segment selection",
  },
  bulkSelectionSummary: {
    defaultMessage: "{count} selected",
    id: "uZnk0UoDEu",
    description: "Summary of how many CAT queue segments are selected for bulk actions",
  },
  selectSegmentAria: {
    defaultMessage: "Select {key}",
    id: "Ygi+pnLdm5",
    description: "Accessible label for selecting a CAT queue segment for bulk actions",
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

export const contentEditorSegmentStatusMessages = defineMessages({
  pending: {
    defaultMessage: "Untranslated",
    id: "pmgrWye2G2",
    description: "CAT segment status label for segments without a target translation",
  },
  needsReview: {
    defaultMessage: "Needs review",
    id: "18VKZNqtbO",
    description: "CAT segment status label for translated segments awaiting review",
  },
  reviewed: {
    defaultMessage: "Approved",
    id: "kGM2czQvBa",
    description: "CAT segment status label for approved segments",
  },
  skipped: {
    defaultMessage: "Skipped",
    id: "9Pt2hFyO/v",
    description: "CAT segment status label for skipped segments",
  },
  statusDotAria: {
    defaultMessage: "Status: {status}",
    id: "ecBrADENW6",
    description: "Accessible label for segment status indicator dot in the CAT queue",
  },
});

export const contentEditorHiddenStringMessages = defineMessages({
  hidden: {
    defaultMessage: "Hidden",
    id: "/d/gbp0E4g",
    description: "Badge shown when a TMS source string is hidden from translators",
  },
});

export const contentEditorSourceChangedMessages = defineMessages({
  badge: {
    defaultMessage: "Source changed",
    id: "L7+Dj9jnqz",
    description:
      "Badge on a CAT segment whose source text changed after its translation was written or approved",
  },
  tooltip: {
    defaultMessage:
      "The source text changed after this translation was written. Check it, then save or approve it again.",
    id: "YaLYVZm1d5",
    description: "Tooltip on the CAT segment badge for a translation whose source text changed",
  },
  fileTooltip: {
    defaultMessage:
      "The source file changed after this translation was made. Check it, then replace it or approve it again.",
    id: "40w0XWIx8F",
    description:
      "Tooltip on the badge of a translated image or video whose source image or video changed",
  },
});

export const contentEditorLockedStringMessages = defineMessages({
  locked: {
    defaultMessage: "Locked",
    id: "jZwDGjK7RL",
    description: "Badge shown when a CAT segment is locked against edits",
  },
  lock: {
    defaultMessage: "Lock",
    id: "fQ1jKCCGwH",
    description: "Button to lock the current CAT segment against edits",
  },
  unlock: {
    defaultMessage: "Unlock",
    id: "uG9evF+2Fa",
    description: "Button to unlock the current CAT segment so it can be edited",
  },
  lockedBanner: {
    defaultMessage: "This string is locked. Unlock it to edit.",
    id: "BLCf0utxhq",
    description: "Banner shown in the CAT editor when the current string is locked",
  },
  lockTooltip: {
    defaultMessage: "Lock string to prevent edits",
    id: "IpKvraNyFr",
    description: "Tooltip and accessible label for the button that locks the current string",
  },
  unlockTooltip: {
    defaultMessage: "Unlock string to allow edits",
    id: "EyL7n26FZN",
    description: "Tooltip and accessible label for the button that unlocks the current string",
  },
  lockFailed: {
    defaultMessage: "Couldn't lock this string. Try again.",
    id: "RE4JE9tfGh",
    description: "Toast shown when locking a string fails",
  },
  unlockFailed: {
    defaultMessage: "Couldn't unlock this string. Try again.",
    id: "+LIrBrTL+B",
    description: "Toast shown when unlocking a string fails",
  },
});

export const contentEditorOutsideTaskMessages = defineMessages({
  badge: {
    defaultMessage: "Not in your task",
    id: "mcIQi7Jypl",
    description:
      "Badge on a string a translator can read but not edit, because no open task of theirs covers it in this language",
  },
  banner: {
    defaultMessage: "This string isn't in your task for this language, so you can only read it.",
    id: "IdbuHCnHFl",
    description:
      "Note under a read-only string in the CAT editor, shown to a translator whose open tasks do not cover it in this language",
  },
});

export const contentEditorSourceReviewMessages = defineMessages({
  badge: {
    defaultMessage: "Source to review",
    id: "bgsIIKUnk2",
    description: "Badge on a string whose source text waits for approval before translation",
  },
  banner: {
    defaultMessage: "The source text waits for review. You can translate it once it's approved.",
    id: "jlLX7ZZ7vD",
    description:
      "Note under a string that cannot be translated yet because its source text is not approved",
  },
  approve: {
    defaultMessage: "Approve source",
    id: "1EkxWPlE00",
    description: "Button that approves a string's source text, so the string can be translated",
  },
  approved: {
    defaultMessage:
      "{count, plural, =0 {Nothing changed. The source text was already approved.} one {Source text of # string approved.} other {Source text of # strings approved.}}",
    id: "xrA8PTouLB",
    description:
      "Confirmation after approving source text. The count leaves out strings that were already approved",
  },
  incomplete: {
    defaultMessage: "Couldn't approve every source text",
    id: "j56GdKCx/q",
    description:
      "After approving source text, when some of it had just changed and still waits. How many follows",
  },
  changedMeanwhile: {
    defaultMessage:
      "{count, plural, one {# string wasn't approved, because its source text just changed. Read it again.} other {# strings weren't approved, because their source text just changed. Read them again.}}",
    id: "FK+k4AqZ2v",
    description:
      "Warning after approving source text when someone changed it before the approval arrived, so those strings still wait",
  },
  undo: {
    defaultMessage: "Undo",
    id: "el0hWjLI/0",
    description: "Button in the confirmation that takes back the approval of source text",
  },
  failed: {
    defaultMessage: "Couldn't save the source review. Try again.",
    id: "Of7ZJJo6iI",
    description: "Error when approving source text, or taking the approval back, fails",
  },
});

export const contentEditorGlossaryChecksMessages = defineMessages({
  complianceLabel: {
    defaultMessage: "Glossary compliance",
    id: "8BeERYABTz",
    description: "CAT format check label for glossary compliance summary",
  },
  compliancePassMessage: {
    defaultMessage: "Approved glossary terms are used correctly and forbidden terms are absent.",
    id: "irDjU9PSS4",
    description: "CAT format check message when glossary terms pass validation",
  },
  forbiddenTermLabel: {
    defaultMessage: "Forbidden glossary term",
    id: "8OHSn5eQCa",
    description: "CAT format check label when a forbidden glossary term appears in the target",
  },
  forbiddenTermMessage: {
    defaultMessage: 'Forbidden term "{term}" appears in the target translation.',
    id: "ivdHFzfBNo",
    description: "CAT format check message when a forbidden glossary term appears in the target",
  },
  missingTermLabel: {
    defaultMessage: "Glossary term mismatch",
    id: "lN7mrKGBHB",
    description: "CAT format check label when a required glossary rendering is missing",
  },
  missingTermMessage: {
    defaultMessage:
      'Source term "{sourceTerm}" should be translated as "{targetTerm}" per the glossary.',
    id: "nG1gispZFL",
    description: "CAT format check message when a required glossary rendering is missing",
  },
});

export const contentEditorFormatChecksMessages = defineMessages({
  emptyChecks: {
    defaultMessage: "No format or QA checks for this segment yet.",
    id: "UAby6HY7Nw",
    description: "Empty state when a CAT segment has no format or QA checks",
  },
  statusPass: {
    defaultMessage: "Passed",
    id: "pV6OSYt6fC",
    description: "Label for a CAT format check that passed",
  },
  statusWarn: {
    defaultMessage: "Check",
    id: "92YYrAXEnO",
    description: "Label for a CAT format check that needs attention",
  },
  statusFail: {
    defaultMessage: "Issue",
    id: "deD7TAf/DJ",
    description: "Label for a CAT format check that failed",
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
  saveTranslationFailed: {
    defaultMessage: "Couldn't save the translation.",
    id: "V50ircXRip",
    description: "Fallback error when approving or saving a CAT translation fails",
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

export const contentEditorTargetEditorMessages = defineMessages({
  icuStructure: {
    defaultMessage: "ICU structure",
    id: "J6dfku2qcD",
    description: "Heading for ICU plural/select structure summary below the CAT target editor",
  },
  targetTranslationAria: {
    defaultMessage: "Target translation",
    id: "7qpCwZIaq2",
    description: "Accessible label for the CAT target translation editor",
  },
  targetPlaceholder: {
    defaultMessage: "Enter translation...",
    id: "3vrwpYmV2v",
    description: "Placeholder for the CAT target translation editor",
  },
  requiredTokens: {
    defaultMessage: "Required tokens",
    id: "zVk2EFJa3O",
    description: "Label for required ICU and placeholder tokens below the CAT target editor",
  },
  characterCountShort: {
    defaultMessage: "{count, number} / {maxLength, number}",
    id: "9/PFqe5ska",
    description:
      "Characters used out of the most allowed, beside a label that says it is a character limit",
  },
  characterCount: {
    defaultMessage: "{count} / {maxLength} characters",
    id: "m6jiE/qhjy",
    description: "Live character count for the CAT target translation against a max length limit",
  },
  characterMeterWithinLimit: {
    defaultMessage: "Within limit",
    id: "UoGzrmcHW5",
    description: "Character meter status when the CAT target translation fits its character limit",
  },
  characterMeterNearLimit: {
    defaultMessage: "Near limit",
    id: "QsoKChySj6",
    description:
      "Character meter status when the CAT target translation is close to its character limit",
  },
  characterMeterOverLimit: {
    defaultMessage: "{count} over limit",
    id: "UiifS496oN",
    description:
      "Character meter status when the CAT target translation exceeds its character limit by count characters",
  },
  characterMeterNoLimit: {
    defaultMessage: "No limit",
    id: "bD+BiR3Yjm",
    description: "Character meter status when the CAT segment has no character limit",
  },
  characterCountOnly: {
    defaultMessage: "{count, plural, one {# character} other {# characters}}",
    id: "ugnDWUHM3a",
    description: "Live character count for the CAT target translation when no max length is set",
  },
  characterCountAria: {
    defaultMessage: "{count} of {maxLength} characters used",
    id: "+jUwPCSypy",
    description: "Accessible label for the CAT target translation character counter",
  },
  characterCountOnlyAria: {
    defaultMessage: "{count, plural, one {# character used} other {# characters used}}",
    id: "m+/kpHLIY7",
    description: "Accessible label for the CAT target character counter without a max length",
  },
  icuBlockSummary: {
    defaultMessage: "{arg} · {type}",
    id: "iXddAxYfyx",
    description: "ICU plural/select block argument and type summary in the CAT target editor",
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
  maxLengthTitle: {
    defaultMessage: "Character limit",
    id: "RS4pbTA1Mq",
    description: "Section heading for the native segment max length constraint",
  },
  maxLengthDescription: {
    defaultMessage: "Set the maximum number of characters allowed in the translation.",
    id: "+tsNE73Ud/",
    description: "Helper text for the native segment max length editor",
  },
  maxLengthPlaceholder: {
    defaultMessage: "No limit",
    id: "hZ7gIyvYMF",
    description: "Placeholder when a native segment has no max length set",
  },
  maxLengthInputPlaceholder: {
    defaultMessage: "e.g. 32",
    id: "FF6zP5y7+0",
    description: "Placeholder inside the native segment max length input",
  },
  maxLengthUnit: {
    defaultMessage: "characters",
    id: "Dli/TBmkEI",
    description: "Unit label beside the native segment max length input",
  },
  maxLengthUsed: {
    defaultMessage: "{count} used",
    id: "0wuiRIf04R",
    description: "Current translation character count beside the max length input",
  },
  maxLengthSave: {
    defaultMessage: "Save",
    id: "+qqz/QE1GR",
    description: "Button label to save a native segment max length",
  },
  maxLengthHint: {
    defaultMessage: "Enter to save, Esc to cancel.",
    id: "iP/dpEyskF",
    description: "Keyboard hint under the inline field for a string's character limit",
  },
  maxLengthClear: {
    defaultMessage: "Clear",
    id: "DbdjwrPI01",
    description: "Button label to clear a native segment max length",
  },
  maxLengthInvalid: {
    defaultMessage: "Enter a whole number from 1 to 100,000.",
    id: "AWCVIFfr/k",
    description: "Validation error when the max length input is not a positive integer",
  },
  maxLengthSaveFailed: {
    defaultMessage: "Couldn't save the character limit. Try again.",
    id: "3+Rqf3cCW7",
    description: "Error shown when saving a native segment max length fails",
  },
  maxLengthCurrent: {
    defaultMessage: "Limit: {maxLength} characters",
    id: "k5etBkEqlB",
    description: "Read-only summary of the current native segment max length",
  },
  maxLengthEdit: {
    defaultMessage: "Set character limit",
    id: "OVfiZrnuvM",
    description: "Icon button that opens the native segment character limit editor",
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
  agentContextTitle: {
    defaultMessage: "Context found by AI",
    id: "ubUnIApAec",
    description: "Section heading for repository context discovered by an agent",
  },
  agentContextAria: {
    defaultMessage: "Agent context",
    id: "4lhHg5n2pX",
    description: "Accessible label for agent-discovered context markdown content",
  },
  translationIntentAria: {
    defaultMessage: "Translation intent",
    id: "cQwXYuUd6c",
    description: "Accessible label for translation intent markdown content",
  },
  noRepositoryContext: {
    defaultMessage: "No repository context was found for this string.",
    id: "30EiG+BWcI",
    description: "Empty state when agent repository context lookup returns nothing",
  },
  glossaryGuidance: {
    defaultMessage: "Glossary guidance",
    id: "ee60kiAN7Z",
    description: "Section heading for glossary term guidance in the intelligence panel",
  },
  glossaryGuidanceDescription: {
    defaultMessage: "Matched concepts from the project glossary.",
    id: "h6wm+58u19",
    description: "Description for the glossary guidance dialog",
  },
  glossaryGuidanceLoading: {
    defaultMessage: "Checking the glossary for matches",
    id: "5E00egt9p4",
    description: "Accessible label for the loading state of the glossary guidance panel",
  },
  glossaryGuidanceClose: {
    defaultMessage: "Close glossary guidance",
    id: "pQttDyq4Mr",
    description: "Accessible label for closing the glossary guidance panel",
  },
  glossaryGuidanceEmptyTitle: {
    defaultMessage: 'No glossary matches for "{source}"',
    id: "+KL8RSQ32r",
    description: "Empty state title naming the CAT source text when no glossary concepts match",
  },
  glossaryGuidanceEmptyDescription: {
    defaultMessage: 'No project glossary concepts match "{source}".',
    id: "9dnrQOGzUr",
    description:
      "Empty state description naming the CAT source text when no glossary concepts match",
  },
  glossaryGuidanceEmptyTitleUnnamed: {
    defaultMessage: "No glossary matches",
    id: "fdAK5CKbNL",
    description: "Empty state title for the glossary guidance panel",
  },
  glossaryGuidanceEmptyDescriptionUnnamed: {
    defaultMessage: "No project glossary concepts match this string.",
    id: "4DQSOq1CB0",
    description: "Empty state description for the glossary guidance panel",
  },
  addToGlossaryTitle: {
    defaultMessage: "Add concept",
    id: "yHzpNMhujK",
    description: "Heading for adding a CAT segment as a team glossary concept",
  },
  addToGlossaryNote: {
    defaultMessage: "Shared with {teamName}.",
    id: "0P74I0pkYn",
    description: "Helper note that CAT glossary concepts are shared with the project team",
  },
  addToGlossarySharedWithTeam: {
    defaultMessage: "Shared with {teamName}.",
    id: "lqlgwfZWDU",
    description: "Default team glossary name and helper copy when adding from CAT",
  },
  addToGlossaryNoteFallback: {
    defaultMessage: "Shared with teammates.",
    id: "HdldZ1uNLS",
    description: "Fallback CAT add-concept note when the project has no team name",
  },
  addToGlossaryBack: {
    defaultMessage: "Back to glossary guidance",
    id: "lWnvtdmY79",
    description: "Accessible label to leave the CAT add-concept panel",
  },
  addToGlossaryPickerLabel: {
    defaultMessage: "Team glossary",
    id: "eAP4Lzg+22",
    description: "Label for choosing which attached team glossary receives the new concept",
  },
  addToGlossaryPrimaryLabel: {
    defaultMessage: "Primary term",
    id: "4NxMcshAkK",
    description: "Label for the concept primary term when adding from CAT",
  },
  addToGlossaryDefinitionLabel: {
    defaultMessage: "Definition",
    id: "5jQYM3pK9b",
    description: "Label for the concept definition when adding from CAT",
  },
  addToGlossaryTranslatableLabel: {
    defaultMessage: "Translatable",
    id: "H8w9IQ1LTK",
    description: "Label for whether the CAT glossary concept can have target-language terms",
  },
  addToGlossaryTargetLabel: {
    defaultMessage: "Target term",
    id: "wXVgCxM5O7",
    description: "Label for the target-language term on a CAT glossary concept",
  },
  addToGlossaryAction: {
    defaultMessage: "Add concept",
    id: "se+wYPhHUq",
    description: "Button that creates a draft glossary concept from CAT",
  },
  addToGlossaryEmpty: {
    defaultMessage: "Attach a team glossary to this project.",
    id: "InXVW1Cy4C",
    description: "Hint next to Add concept when this team has no glossary attached to the project",
  },
  addToGlossarySuccess: {
    defaultMessage: "Concept added to the team glossary",
    id: "VKgVfj+ht+",
    description: "Toast after a CAT concept is added to a team glossary",
  },
  addToGlossaryFailed: {
    defaultMessage: "Couldn't add the concept to the glossary",
    id: "V6TMksdoGE",
    description: "Fallback error when CAT add-to-glossary fails",
  },
  addToGlossaryUnavailable: {
    defaultMessage: "No team glossary is available for this project",
    id: "OcefiTvR3e",
    description: "Error when CAT add-to-glossary is missing a glossary target",
  },
  addToGlossaryTeamEmpty: {
    defaultMessage: "No matching terms for {teamName}.",
    id: "sjTUZFh0+J",
    description: "Empty state when a team section has no matching glossary concepts",
  },
  addToGlossaryLocked: {
    defaultMessage: "This string is locked. Unlock it to add a concept.",
    id: "lYqWI3Hv5b",
    description: "Tooltip on a disabled CAT Add concept button when the current string is locked",
  },
  addToGlossaryPickerPlaceholder: {
    defaultMessage: "Select team glossary",
    id: "gjz2sY/l+i",
    description: "Placeholder on the CAT team glossary picker when none is selected",
  },
  addToGlossaryPickerSearchPlaceholder: {
    defaultMessage: "Search team glossaries...",
    id: "dZjmTiak7a",
    description: "Search placeholder in the CAT team glossary picker",
  },
  addToGlossaryPickerEmpty: {
    defaultMessage: "No team glossaries found.",
    id: "bEDQLfblvP",
    description: "Empty search result in the CAT team glossary picker",
  },
  addToGlossaryCreateDialogTitle: {
    defaultMessage: "Create team glossary",
    id: "TmRQa9i4X5",
    description: "Title of the CAT dialog that creates a team glossary",
  },
  addToGlossaryCreateOption: {
    defaultMessage: "Create new",
    id: "fJMsDnWedi",
    description: "Picker option to create a team glossary from CAT",
  },
  addToGlossaryCreateNameLabel: {
    defaultMessage: "Glossary name",
    id: "+iTCqdA5ec",
    description: "Accessible label for the new team glossary name in CAT",
  },
  addToGlossaryCreateAction: {
    defaultMessage: "Create",
    id: "2hGlbn4iZa",
    description: "Button that creates a team glossary from CAT",
  },
  addToGlossaryCreateCancel: {
    defaultMessage: "Cancel",
    id: "520zX1ohk1",
    description: "Button that closes the CAT create-team-glossary field",
  },
  addToGlossaryCreateSuccess: {
    defaultMessage: "Team glossary created",
    id: "MqGC1CaGM9",
    description: "Toast after a team glossary is created from CAT",
  },
  addToGlossaryCreateFailed: {
    defaultMessage: "Couldn't create the team glossary",
    id: "kKeFiZ0v0W",
    description: "Fallback error when CAT cannot create a team glossary",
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
  translationMemoryShowMore: {
    defaultMessage: "Show {count, plural, one {# more match} other {# more matches}}",
    id: "ycOxkP3sSp",
    description:
      "Button under the collapsed Translation Memory list that reveals the remaining matches",
  },
  translationMemoryShowLess: {
    defaultMessage: "Show fewer matches",
    id: "U9SOHsLtV2",
    description:
      "Button under the expanded Translation Memory list that collapses it back to the top matches",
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
  matchPercentShort: {
    defaultMessage: "{matchPercent}%",
    id: "ANd4Aj25jq",
    description:
      "Chip on a translation memory match showing how close it is, coloured by band; {matchPercent} is a whole number",
  },
  matchPenalty: {
    defaultMessage: "{penalty}% penalty",
    id: "1KwlJj3f8R",
    description:
      "Beside a translation memory match's score, when the project's match penalty for the memory lowered it; {penalty} is the percentage points taken off",
  },
  matchLocale: {
    defaultMessage: "From {language}",
    id: "quD58Iw1Ow",
    description:
      "Beside a translation memory match borrowed from a related language, because the string's own language has none; {language} is a language name such as French (France)",
  },
  tmMatchAdapted: {
    defaultMessage: "Numbers and tags updated",
    id: "BfOJqrQyOV",
    description:
      "Beside a translation memory match's score, when the match differs from the string only in numbers, tags, placeholders or links and the string's own were put into the translation",
  },
  tmFragmentsTitle: {
    defaultMessage: "Parts of this string",
    id: "LRQeUfmsPg",
    description:
      "Heading above translation memory entries that translate only a part of the string, in the Translation memory section",
  },
  tmFragmentInsert: {
    defaultMessage: "Insert",
    id: "FvGvoU92B/",
    description:
      "Button that puts the translation of a part of the string at the cursor in the target field",
  },
  tmFragmentInsertAria: {
    defaultMessage: "Insert the translation of “{part}”",
    id: "/TjIrYyXBw",
    description:
      "Accessible name of the Insert button for the translation of a part of the string; {part} is that part of the source text",
  },
  tmMatchShowMore: {
    defaultMessage: "Show more",
    id: "MO6eEwVkO9",
    description: "Link under a long translation memory match that shows its full text",
  },
  tmMatchShowLess: {
    defaultMessage: "Show less",
    id: "ekybrC8wWu",
    description:
      "Link under an expanded translation memory match that clamps it to two lines again",
  },
  bestTmMatchLabel: {
    defaultMessage: "Translation memory",
    id: "t+oFsbXP9M",
    description:
      "Accessible label of the best translation memory match shown inline in a side-by-side row",
  },
  matchKindExact: {
    defaultMessage: "100% match",
    id: "hhrYYWvHkj",
    description: "Badge label for an exact translation memory match",
  },
  matchKindContext: {
    defaultMessage: "Context match",
    id: "5H+UdOBSV9",
    description: "Badge label for a context translation memory match",
  },
  matchKindFuzzy: {
    defaultMessage: "Fuzzy match",
    id: "ReZgZHvqUS",
    description: "Badge label for a fuzzy translation memory match",
  },
  useTmMatch: {
    defaultMessage: "Use",
    id: "rHDcSl4Kt4",
    description: "Button to apply a translation memory match to the target field",
  },
  editTmSegment: {
    defaultMessage: "Edit TM segment",
    id: "jEjjYeEzuW",
    description: "Button and dialog title for editing a translation memory unit",
  },
  editTmSegmentSave: {
    defaultMessage: "Save",
    id: "33oBuvwkTx",
    description: "Save button on the edit TM segment dialog",
  },
  editTmSegmentCancel: {
    defaultMessage: "Cancel",
    id: "ltNQ+N6Q+g",
    description: "Cancel button on the edit TM segment dialog",
  },
  editTmSegmentSaved: {
    defaultMessage: "TM segment saved",
    id: "cqINPDvh7d",
    description: "Toast after a TM segment is saved from the content editor",
  },
  editTmSegmentSaveFailed: {
    defaultMessage: "Couldn't save the TM segment",
    id: "agYsALmWri",
    description: "Fallback error when saving a TM segment from the content editor fails",
  },
  editTmSegmentLoadFailed: {
    defaultMessage: "Couldn't load the TM segment",
    id: "2IbtZFOGsC",
    description: "Error when the edit TM segment dialog cannot load locale variants",
  },
  editTmSegmentSourceRequired: {
    defaultMessage: "Source text is required",
    id: "Ctyr+N+gMR",
    description: "Validation error when the TM source locale field is empty",
  },
  editTmSegmentTargetLocale: {
    defaultMessage: "Language",
    id: "dNHH1fTCnU",
    description: "Label for the language picker on the edit TM segment dialog",
  },
  deleteTmLocale: {
    defaultMessage: "Delete locale",
    id: "BtlJ9IYjPk",
    description: "Accessible label for deleting one locale from a TM segment",
  },
  deleteTmLocaleTitle: {
    defaultMessage: "Delete this locale from the TM?",
    id: "T0qDIxKkjq",
    description: "Confirmation title before deleting one locale from a TM segment",
  },
  deleteTmLocaleDescription: {
    defaultMessage:
      "This removes the {locale} text from the translation memory. It does not change the current segment.",
    id: "OM0OXDv6BN",
    description: "Confirmation body before deleting one locale from a TM segment",
  },
  deleteTmLocaleConfirm: {
    defaultMessage: "Delete",
    id: "kEyZj9At7C",
    description: "Confirm button for deleting one locale from a TM segment",
  },
  deleteTmLocaleDeleted: {
    defaultMessage: "Locale removed from the TM",
    id: "ocmWKpLcUN",
    description: "Toast after a TM locale is deleted from the content editor",
  },
  deleteTmLocaleFailed: {
    defaultMessage: "Couldn't delete this locale from the TM",
    id: "dp+pz60G2T",
    description: "Fallback error when deleting a TM locale from the content editor fails",
  },
  copyGlossaryTerm: {
    defaultMessage: "Copy",
    id: "Rw5WXF50Q2",
    description: "Button to copy an approved glossary target term to the clipboard",
  },
  glossaryTermCopied: {
    defaultMessage: "Copied",
    id: "K+AvrhTOJl",
    description: "Button label after a glossary target term was copied to the clipboard",
  },
  glossaryTermCopyFailed: {
    defaultMessage: "Copy failed",
    id: "Ya0t4KyDVG",
    description: "Button label when copying a glossary target term fails",
  },
  glossaryPreferred: {
    defaultMessage: "Preferred",
    id: "h1gQeaJchd",
    description: "Status badge for a preferred glossary term",
  },
  glossaryNotRecommended: {
    defaultMessage: "Not recommended",
    id: "Q/u6jDht8H",
    description: "Status badge for a discouraged glossary term",
  },
  glossaryAdmitted: {
    defaultMessage: "Admitted",
    id: "T03AFW0QvU",
    description: "Status badge for an admitted glossary term",
  },
  glossaryDraft: {
    defaultMessage: "Draft",
    id: "8bfW3Jqg2b",
    description: "Status badge for a draft glossary term",
  },
  glossaryObsolete: {
    defaultMessage: "Obsolete",
    id: "+pwP0Po+Io",
    description: "Status badge for an obsolete glossary term",
  },
  glossaryUntranslatable: {
    defaultMessage: "Untranslatable",
    id: "IKexpxBOZ5",
    description: "Status badge for a glossary concept marked as untranslatable",
  },
  projectGlossary: {
    defaultMessage: "Project Glossary",
    id: "SLnLYAC4Ib",
    description: "Link to the source glossary for a CAT concept",
  },
  openGlossary: {
    defaultMessage: "Open glossary",
    id: "oa7ed0lrAe",
    description: "Link to the in-app glossary detail page from glossary guidance",
  },
  openConcept: {
    defaultMessage: "Open concept",
    id: "6Lm9EGksM9",
    description: "Link to the in-app glossary concept detail page from glossary guidance",
  },
  lowMatchConfirmTitle: {
    defaultMessage: "Apply low-quality TM match?",
    id: "nojhrDNSfO",
    description: "Title for confirmation dialog when applying a TM match below 70%",
  },
  lowMatchConfirmDescription: {
    defaultMessage:
      "This match is only {matchPercent}% similar. Applying it may introduce errors. Continue?",
    id: "R+eufhiwar",
    description: "Body for confirmation dialog when applying a low-quality TM match",
  },
  lowMatchConfirmAction: {
    defaultMessage: "Apply anyway",
    id: "y/0rjxqRwk",
    description: "Confirm button for applying a low-quality TM match",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "Eecec2KI1k",
    description: "Cancel button for low-quality TM match confirmation",
  },
});

export const contentEditorEditorPanelMessages = defineMessages({
  previousSegmentAria: {
    defaultMessage: "Previous segment",
    id: "fXIJvHCrL6",
    description: "Accessible label for the previous segment navigation button",
  },
  nextSegmentAria: {
    defaultMessage: "Next segment",
    id: "7+I/+6Aeqq",
    description: "Accessible label for the next segment navigation button",
  },
  previousSegmentTitle: {
    defaultMessage: "Previous segment ({shortcut})",
    id: "VGayu+ZFkL",
    description: "Tooltip for the previous segment navigation button",
  },
  nextSegmentTitle: {
    defaultMessage: "Next segment ({shortcut})",
    id: "kHLqanH9yi",
    description: "Tooltip for the next segment navigation button",
  },
  sourceHeading: {
    defaultMessage: "Source ({locale})",
    id: "wnYoaQhT6i",
    description: "Section heading for the source string with locale code",
  },
  treatAsImage: {
    defaultMessage: "Treat as image",
    id: "ZkAl1q2it8",
    description: "Button to treat a URL source string as a localizable image",
  },
  treatAsText: {
    defaultMessage: "Treat as text",
    id: "ismdmCNJ+n",
    description: "Button to stop treating a URL source string as an image",
  },
  treatAsImageTitle: {
    defaultMessage: "Preview and localize this URL as an image",
    id: "vdOK0pRPUg",
    description: "Tooltip for the treat-as-image toggle in CAT",
  },
  treatAsVideo: {
    defaultMessage: "Treat as video",
    id: "yxHGupHq+k",
    description: "Button to treat a URL source string as a localizable video",
  },
  treatAsVideoTitle: {
    defaultMessage: "Preview and localize this URL as a video",
    id: "z0uvvDTD9z",
    description: "Tooltip for the treat-as-video toggle in CAT",
  },
  regenerateImage: {
    defaultMessage: "Regenerate image",
    id: "zA2ZC7UBbt",
    description: "Button to regenerate a localized image with the agent",
  },
  uploadImage: {
    defaultMessage: "Upload image",
    id: "SUoQN+pj+e",
    description: "Button to upload a replacement localized image",
  },
  imageSourceAlt: {
    defaultMessage: "Source image",
    id: "cHvtlHrefQ",
    description: "Alt text for the CAT source image preview",
  },
  imageTargetAlt: {
    defaultMessage: "Target image",
    id: "dv6HEp4mGP",
    description: "Alt text for the CAT target image preview",
  },
  imageSourceEmpty: {
    defaultMessage: "Source image unavailable",
    id: "gInelMBn+I",
    description: "Empty state when the CAT source image cannot be shown",
  },
  imageTargetEmpty: {
    defaultMessage: "No localized image yet",
    id: "V04dsqCSZQ",
    description: "Empty state when the CAT target image has not been created",
  },
  imageEmpty: {
    defaultMessage: "No image yet",
    id: "aMf9NbDyem",
    description: "Fallback empty state when a CAT image preview has no source URL",
  },
  regenerateVideo: {
    defaultMessage: "Regenerate video",
    id: "PgliwXORHi",
    description: "Button to regenerate a localized video with the agent",
  },
  uploadVideo: {
    defaultMessage: "Upload video",
    id: "fCirHpiRXz",
    description: "Button to upload a replacement localized video",
  },
  videoSourceEmpty: {
    defaultMessage: "Source video unavailable",
    id: "k6wO1BhuBw",
    description: "Empty state when the CAT source video cannot be shown",
  },
  videoTargetEmpty: {
    defaultMessage: "No localized video yet",
    id: "24tcVtmHO9",
    description: "Empty state when the CAT target video has not been created",
  },
  videoEmpty: {
    defaultMessage: "No video yet",
    id: "0Y2PNYvVoj",
    description: "Fallback empty state when a CAT video preview has no source URL",
  },
  segmentPosition: {
    defaultMessage: "{position} / {total}",
    id: "uadZLjPGYZ",
    description: "Current segment index and total count in the CAT editor header",
  },
  targetHeading: {
    defaultMessage: "Target ({locale})",
    id: "1PcszZ/Z93",
    description: "Section heading for the target translation with locale code",
  },
  approve: {
    defaultMessage: "Approve",
    id: "0+GXVlndL6",
    description: "Primary action to approve the current CAT translation",
  },
  saveAsDraft: {
    defaultMessage: "Save draft",
    id: "/entAaFkYZ",
    description: "Secondary action to save the current translation without approving it",
  },
  findContextTitle: {
    defaultMessage: "Look up where this string appears in the connected repository",
    id: "BnZ3uPwDP7",
    description: "Tooltip for the find repository context button when available",
  },
  findContextUnavailableTitle: {
    defaultMessage: "Repository context lookup is not available",
    id: "jSRe68HWab",
    description: "Tooltip for the find repository context button when unavailable",
  },
  findContextNoRepositoryTitle: {
    defaultMessage:
      "This project has no code repository. Connect one in the project settings to look up where strings appear.",
    id: "8tHdSQcZWB",
    description:
      "Tooltip for the disabled find repository context button when the project has no connected repository",
  },
  findingContext: {
    defaultMessage: "Finding context…",
    id: "rjJJmHDMJh",
    description: "Loading label while repository context is being looked up",
  },
  findContext: {
    defaultMessage: "Find context",
    id: "/MBsvL6JVH",
    description: "Button to look up repository context for the current string",
  },
  addToIssueSheet: {
    defaultMessage: "Manage queries",
    id: "8RLL1pvpVI",
    description: "Button to open Queries for the current CAT segment",
  },
  refreshContextTitle: {
    defaultMessage: "Re-run repository context lookup for this string",
    id: "746kT0UVrs",
    description: "Tooltip for refreshing repository context for the current string",
  },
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
  aiRecommendation: {
    defaultMessage: "AI recommendation",
    id: "nkxYJYYDTw",
    description: "Heading for the AI translation recommendation panel",
  },
  use: {
    defaultMessage: "Use",
    id: "fp+BAxQben",
    description: "Button to apply the AI recommendation to the target translation",
  },
  regenerate: {
    defaultMessage: "Regenerate",
    id: "oghE756t99",
    description: "Button to regenerate an existing AI translation recommendation",
  },
  getRecommendation: {
    defaultMessage: "Get recommendation",
    id: "MN2GW5Szxo",
    description: "Button to request an AI translation recommendation",
  },
  generateAiSuggestion: {
    defaultMessage: "Generate AI suggestion",
    id: "uvpc5HKX9c",
    description: "Compact action to request an AI translation suggestion in side-by-side review",
  },
  useAiSuggestion: {
    defaultMessage: "Use AI suggestion",
    id: "CGYIg0J4PD",
    description:
      "Menu item on a content editor string that puts the generated AI suggestion into the translation",
  },
  generatingAiSuggestion: {
    defaultMessage: "Generating…",
    id: "8DoP8wQIRZ",
    description: "Loading label while an AI translation suggestion is generated",
  },
  draftAction: {
    defaultMessage: "Save draft",
    id: "4FiXJbyF1T",
    description: "Secondary action to save the current translation as a draft",
  },
  queryAction: {
    defaultMessage: "Manage queries",
    id: "Pn9lHJsKF0",
    description: "Secondary action to manage queries for the current CAT segment",
  },
  aiReasoning: {
    defaultMessage: "<b>Reasoning:</b> {reasoning}",
    id: "TE3bLZyBSZ",
    description: "AI recommendation reasoning with bold label prefix; b wraps the label",
  },
  aiSuggestionEmpty: {
    defaultMessage: "Generate a translation suggestion for this string.",
    id: "8yJ9TkhoZy",
    description: "Empty state when no AI recommendation has been generated yet",
  },
  formatQaChecks: {
    defaultMessage: "Format & QA checks",
    id: "ubk8Jr6n+B",
    description: "Section heading for format and quality assurance checks",
  },
  comments: {
    defaultMessage: "Comments",
    id: "3bgw2z94hj",
    description: "Section heading for reviewer comments on the current segment",
  },
  noComments: {
    defaultMessage: "No comments yet. Add a note for reviewers or translators.",
    id: "EQ94/v/KcI",
    description: "Empty state for the segment comments section",
  },
  commentPlaceholder: {
    defaultMessage: "Add a comment...",
    id: "9bSARO1BLR",
    description: "Placeholder for the segment comment input",
  },
  addComment: {
    defaultMessage: "Add comment",
    id: "Iv9Zw2Kz/I",
    description: "Button to submit a new segment comment",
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
  commentIssueLabel: {
    defaultMessage: "Issue",
    id: "rfurrkqR11",
    description: "Badge label for an unresolved TMS issue on a segment",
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
  postingComment: {
    defaultMessage: "Posting…",
    id: "j+ggKPYEzH",
    description: "Button label while a segment comment is being posted to the TMS",
  },
  commentTypeComment: {
    defaultMessage: "Comment",
    id: "yn7Eufu4t+",
    description: "Toggle option to post a plain comment to Crowdin",
  },
  commentTypeIssue: {
    defaultMessage: "Issue",
    id: "qHwoyBJJm0",
    description: "Toggle option to raise a Crowdin issue on the current segment",
  },
  addIssue: {
    defaultMessage: "Raise issue",
    id: "cIUvYdnnCL",
    description: "Button to submit a new Crowdin issue on the current segment",
  },
  resolveIssue: {
    defaultMessage: "Resolve",
    id: "gOG3lApYkM",
    description: "Button to mark a Crowdin issue comment as resolved",
  },
  resolvingIssue: {
    defaultMessage: "Resolving…",
    id: "E8rEmEqTpX",
    description: "Button label while a Crowdin issue is being resolved",
  },
  issueTypeLabel: {
    defaultMessage: "Issue type",
    id: "t/OSX7F5nd",
    description: "Label for the Crowdin issue type selector",
  },
  unsavedChanges: {
    defaultMessage: "Unsaved",
    id: "RSN+J7hbqE",
    description: "Badge shown when the current segment has unsaved target edits",
  },
  copySource: {
    defaultMessage: "Copy source",
    id: "JERGbk68rN",
    description: "Button to copy the source string into the target translation field",
  },
  clearTarget: {
    defaultMessage: "Clear target",
    id: "5/hlw6iDag",
    description: "Button to clear the target translation field",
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

export const contentEditorLottieContextPanelMessages = defineMessages({
  title: {
    defaultMessage: "Animation preview",
    id: "RxnCQxP9ZO",
    description: "Section heading for Lottie animation preview in the CAT intelligence panel",
  },
  description: {
    defaultMessage:
      "Live preview of the source file with your current translations applied to text layers.",
    id: "R3s4z9CFzm",
    description: "Supporting copy for Lottie animation preview in the CAT intelligence panel",
  },
  sourcePreview: {
    defaultMessage: "Source ({locale})",
    id: "TEuqfRTlCy",
    description: "Label for the source-locale Lottie preview",
  },
  targetPreview: {
    defaultMessage: "Draft ({locale})",
    id: "YcN/e0CkeC",
    description: "Label for the target-locale Lottie preview with draft translations",
  },
  previewUnavailable: {
    defaultMessage: "Couldn't load the preview.",
    id: "LrdvDkin4+",
    description: "Empty state when the Lottie animation preview fails to load",
  },
});

export const contentEditorVisualContextPanelMessages = defineMessages({
  editTags: {
    defaultMessage: "Edit tags",
    id: "r42OQTPe4I",
    description:
      "Link on a screenshot in the Content Editor that opens it in edit mode on the project Screenshots page, shown to people who may upload screenshots",
  },
  addScreenshot: {
    defaultMessage: "Add screenshot",
    id: "q4ulAi2t5t",
    description:
      "One-line button in the Content Editor Details tab, shown when a string has no screenshot, that opens a file picker or takes a dropped image",
  },
  emptyShort: {
    defaultMessage: "No screenshot",
    id: "5CYdTODMW5",
    description:
      "One-line note in the Content Editor Details tab when a string has no screenshot and the viewer cannot add one",
  },
  title: {
    defaultMessage: "Visual Context",
    id: "yg5wvpMvk6",
    description: "Section heading for screenshot context in the CAT intelligence panel",
  },
  description: {
    defaultMessage: "Screenshots that show where this string appears.",
    id: "oHvAH+qWap",
    description: "Supporting copy for screenshot context in the CAT intelligence panel",
  },
  empty: {
    defaultMessage: "No screenshots are attached to this string.",
    id: "YSEvWFKZ+S",
    description: "Empty state when a string has no screenshot context",
  },
  screenshotAltFallback: {
    defaultMessage: "Screenshot context for this string",
    id: "2/f6DOJ16h",
    description: "Accessible fallback label for a screenshot preview image",
  },
  openInFigma: {
    defaultMessage: "Open in Figma",
    id: "KNtGEEzfY/",
    description: "Link from a visual context screenshot to the Figma frame it was synced from",
  },
  upload: {
    defaultMessage: "Upload screenshot",
    id: "kWMaY8JWYA",
    description: "Button label for uploading a visual context screenshot",
  },
  uploading: {
    defaultMessage: "Uploading screenshot…",
    id: "7pcrbzwv6o",
    description: "Status shown while a visual context screenshot is uploading",
  },
  uploadFailed: {
    defaultMessage: "Couldn't upload the screenshot.",
    id: "xPGrnuHp0d",
    description: "Error when a visual context screenshot upload fails",
  },
  invalidFile: {
    defaultMessage: "Screenshots must be PNG, JPEG, or WebP.",
    id: "HmiZVn+TeY",
    description: "Error when an unsupported visual context screenshot type is selected",
  },
  fileTooLarge: {
    defaultMessage: "Screenshots must be 10 MB or smaller.",
    id: "QRPmcpjd59",
    description: "Error when a visual context screenshot exceeds the upload size limit",
  },
  dropIdle: {
    defaultMessage: "Drag a screenshot here",
    id: "3OmQiHHUCs",
    description: "Idle label for the visual context screenshot dropzone",
  },
  dropOver: {
    defaultMessage: "Drop to upload",
    id: "9ho74TKeF3",
    description: "Hover label when a screenshot is held over the visual context dropzone",
  },
  dropHint: {
    defaultMessage: "PNG, JPEG, or WebP · up to 10 MB",
    id: "JgOQxBC9to",
    description: "Accepted types and size limit under the visual context dropzone",
  },
});

export const contentEditorUnicodePanelMessages = defineMessages({
  title: {
    defaultMessage: "Unicode table",
    id: "PpU1kY1S8O",
    description: "Section heading for the CAT unicode character table",
  },
  category: {
    defaultMessage: "Commonly used",
    id: "MFyr6tzoKS",
    description: "Category label for translator-essential unicode characters",
  },
  searchPlaceholder: {
    defaultMessage: "Search symbols",
    id: "JXQ6OP7JfI",
    description: "Placeholder for filtering the CAT unicode character table",
  },
  searchAria: {
    defaultMessage: "Search unicode symbols",
    id: "aQyJu30/D6",
    description: "Accessible label for the CAT unicode character search field",
  },
  emptySearch: {
    defaultMessage: "No symbols match “{query}”.",
    id: "fzFR5CZA1L",
    description: "Empty state when unicode character search has no matches",
  },
  insertAria: {
    defaultMessage: "Insert {name}, {code}",
    id: "bHNXIi2X6c",
    description: "Accessible label for a unicode character button in the CAT table",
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
  noTranslation: {
    defaultMessage: "No translation yet",
    id: "2JTdlEzKQS",
    description: "Placeholder shown in a locked side-by-side row that has no translation",
  },
  segmentNumberColumn: {
    defaultMessage: "Segment number",
    id: "LuhXF4FQ5O",
    description:
      "Screen reader name of the # column heading, which shows each segment's number in side-by-side CAT view",
  },
  statusColumn: {
    defaultMessage: "Status",
    id: "02MXJJxV6e",
    description: "Column heading for segment status in side-by-side CAT view",
  },
  matchColumn: {
    defaultMessage: "Match",
    id: "mNyCPVMVmd",
    description:
      "Column heading for each string's best translation memory match percentage in side-by-side CAT view",
  },
  keyColumn: {
    defaultMessage: "Key & context",
    id: "o2DtmdIldt",
    description: "Column heading for string keys and file paths in side-by-side CAT view",
  },
  sourceColumn: {
    defaultMessage: "Source",
    id: "fD0M5CBs5I",
    description: "Column heading for source strings in side-by-side CAT view",
  },
  stringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "mV5y3xzAdJ",
    description: "Number of strings in the current file, shown next to the file name",
  },
  previousString: {
    defaultMessage: "Previous string",
    id: "kXSIqlVgAT",
    description: "Pager button that focuses the previous string in side-by-side CAT view",
  },
  nextString: {
    defaultMessage: "Next string",
    id: "c7wP+cCtlF",
    description: "Pager button that focuses the next string in side-by-side CAT view",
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
  translationColumn: {
    defaultMessage: "Translation",
    id: "uuXWiAkNhO",
    description: "Column heading for translations in side-by-side CAT view",
  },
  intelligencePanelTitle: {
    defaultMessage: "Translation intelligence",
    id: "8Tp9Y/Dgx2",
    description: "Heading for the bottom intelligence panel in side-by-side CAT view",
  },
  segmentPosition: {
    defaultMessage: "{position} / {total}",
    id: "gLK1qAKU2c",
    description: "Current segment position in side-by-side CAT view footer",
  },
  clickToLocalizeImage: {
    defaultMessage: "Click to localize image",
    id: "Ga0sjgCRoD",
    description: "Placeholder when a side-by-side image row has no localized image yet",
  },
  clickToLocalizeVideo: {
    defaultMessage: "Click to localize video",
    id: "mz+/0gx1Ho",
    description: "Placeholder when a side-by-side video row has no localized video yet",
  },
  formatCheckFail: {
    defaultMessage: "Format & QA failed: {count, plural, one {# issue} other {# issues}}",
    id: "UuLGfkwp2R",
    description: "Accessible label for side-by-side format check failure icon",
  },
  formatCheckWarn: {
    defaultMessage: "Format & QA warning: {count, plural, one {# issue} other {# issues}}",
    id: "cdDl4Pymz/",
    description: "Accessible label for side-by-side format check warning icon",
  },
  formatCheckLoading: {
    defaultMessage: "Checking format & QA",
    id: "StSqQpNlpj",
    description: "Accessible label while side-by-side format checks are loading",
  },
  qaStatusClear: {
    defaultMessage: "No QA issues",
    id: "l5Sl5JTMnt",
    description: "Accessible label when a side-by-side row has no QA issues",
  },
  qaIssueSuggested: {
    defaultMessage: "Suggested: “{suggestion}”",
    id: "opC1K5h0/W",
    description: "Inline suggested replacement for the first QA issue",
  },
  qaIssueFix: {
    defaultMessage: "Fix",
    id: "uuh4ULLgCz",
    description: "Button to apply the suggested QA replacement",
  },
});
