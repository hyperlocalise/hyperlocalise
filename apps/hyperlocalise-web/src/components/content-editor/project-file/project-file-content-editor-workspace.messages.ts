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

export const projectFileCatWorkspaceMessages = defineMessages({
  bulkApproveDone: {
    defaultMessage: "Approved {approved, plural, one {# string} other {# strings}}.",
    id: "NyO7hE7LKs",
    description: "Confirmation after a bulk approve approved every ticked string",
  },
  bulkApprovePartial: {
    defaultMessage:
      "Approved {approved, plural, one {# string} other {# strings}}. Not approved: {untranslated} untranslated, {locked} locked, {failed} failed.",
    id: "Lx6WImnty7",
    description:
      "Warning after a bulk approve that left some ticked strings unapproved: empty ones, locked ones, and ones whose save was refused, such as by a QA check that must be fixed",
  },
  bulkApproveStopped: {
    defaultMessage:
      "Stopped. Approved {approved, plural, one {# string} other {# strings}}. The rest are still selected.",
    id: "/r5ccJQzUQ",
    description: "Toast after the person stops a bulk approve part way",
  },
  bulkApproveIncomplete: {
    defaultMessage: "Couldn't approve every string",
    id: "3/s6jlfFsV",
    description:
      "Above the string list, after a bulk approve left some ticked strings unapproved. The counts follow",
  },
  refreshFailed: {
    defaultMessage: "Couldn't refresh the strings",
    id: "IN4Lm5tKM7",
    description:
      "Above the string list, when it still shows the last loaded strings because reading them again failed. The reason follows",
  },
  noTagStringsTitle: {
    defaultMessage: "Couldn't edit tags",
    id: "Aqf961dqs3",
    description:
      "Above the string list, when none of the ticked rows can have tags. The reason follows",
  },
  noLimitStringsTitle: {
    defaultMessage: "Couldn't set a character limit",
    id: "lEJPeeyo52",
    description:
      "Above the string list, when none of the ticked rows can have a character limit. The reason follows",
  },
  noCommentStringsTitle: {
    defaultMessage: "Couldn't delete comments",
    id: "Eg8aD9YDHJ",
    description:
      "Above the string list, when none of the ticked rows is a string whose comments can be deleted. The reason follows",
  },
  noTaskStringsTitle: {
    defaultMessage: "Couldn't create the job",
    id: "rA6971DynL",
    description:
      "Above the string list, when none of the ticked rows can be in a job. The reason follows",
  },
  linkedStringNotOpened: {
    defaultMessage: "Couldn't open the linked string",
    id: "lWPAx5YKVL",
    description:
      "Above the string list, after opening a link to a string that is not in the file. The reason follows",
  },
  documentSegmentsNotUpdated: {
    defaultMessage: "Couldn't update the strings",
    id: "KDOqWmU0S+",
    description:
      "After an edited document was saved but its text could not be written to its segments. The reason follows",
  },
  bulkChangeFailed: {
    defaultMessage: "Couldn't save that change. The strings are still selected.",
    id: "2mhbUdUkX0",
    description:
      "Fallback error after hiding, unhiding, locking or unlocking the ticked strings fails",
  },
  bulkChangePartlySaved: {
    defaultMessage:
      "Stopped part way: {completed} of {total} strings were saved. They are all still selected.",
    id: "t+JXf1Rlz8",
    description:
      "Error after hiding, unhiding, locking or unlocking many ticked strings failed after the first ones were saved. The reason is shown below it",
  },
  stringsHidden: {
    defaultMessage:
      "{count, plural, =0 {Nothing changed. The selected strings were already hidden.} one {# string hidden.} other {# strings hidden.}}",
    id: "AO+I8RYlXP",
    description:
      "Confirmation after hiding the ticked strings. The count leaves out the ones that already were",
  },
  stringsUnhidden: {
    defaultMessage:
      "{count, plural, =0 {Nothing changed. The selected strings were not hidden.} one {# string shown again.} other {# strings shown again.}}",
    id: "7cNawtygtI",
    description:
      "Confirmation after unhiding the ticked strings. The count leaves out the ones that already were",
  },
  stringsLocked: {
    defaultMessage:
      "{count, plural, =0 {Nothing changed. The selected strings were already locked.} one {# string locked.} other {# strings locked.}}",
    id: "JM+4SjRytM",
    description:
      "Confirmation after locking the ticked strings. The count leaves out the ones that already were",
  },
  stringsUnlocked: {
    defaultMessage:
      "{count, plural, =0 {Nothing changed. The selected strings were not locked.} one {# string unlocked.} other {# strings unlocked.}}",
    id: "NkrYA4goLh",
    description:
      "Confirmation after unlocking the ticked strings. The count leaves out the ones that already were",
  },
  noTagStrings: {
    defaultMessage: "None of the selected rows is a string that can carry tags.",
    id: "vsvZiPc8Wx",
    description: "Error when the ticked rows are files or images, which have no tags",
  },
  tagsSaved: {
    defaultMessage: "Tags changed on {count, plural, one {# string} other {# strings}}.",
    id: "onLHhVdx2Q",
    description: "Confirmation after adding or removing tags on the ticked strings",
  },
  noLimitStrings: {
    defaultMessage: "None of the selected rows is a string that can have a character limit.",
    id: "JB9QPaiQ04",
    description: "Error when the ticked rows are files or images, which have no character limit",
  },
  limitSaved: {
    defaultMessage:
      "Character limit set to {limit, number} on {count, plural, one {# string} other {# strings}}.",
    id: "U4mmJapjrW",
    description: "Confirmation after setting one character limit on the ticked strings",
  },
  limitRemoved: {
    defaultMessage:
      "Character limit removed from {count, plural, one {# string} other {# strings}}.",
    id: "2gD9C+m1rj",
    description: "Confirmation after removing the character limit from the ticked strings",
  },
  noCommentStrings: {
    defaultMessage:
      "None of the selected rows is a string. Comments on files and images can't be deleted here.",
    id: "XS8I0P5OCE",
    description:
      "Error when the ticked rows are files or images, whose comments can't be deleted together",
  },
  commentsDeleted: {
    defaultMessage:
      "{count, plural, one {# comment} other {# comments}} deleted, replies included.",
    id: "M2o2MX81pt",
    description:
      "Confirmation after deleting the comments on the ticked strings. The count has the replies in it",
  },
  noCommentsToDelete: {
    defaultMessage: "The selected strings have no comments to delete.",
    id: "QkrWWZ9VHE",
    description: "Shown after deleting all comments on the ticked strings, when there were none",
  },
  noResolvedCommentsToDelete: {
    defaultMessage: "The selected strings have no resolved threads to delete.",
    id: "uAw+Sh6an2",
    description:
      "Shown after deleting the resolved comment threads on the ticked strings, when there were none",
  },
  noTaskStrings: {
    defaultMessage: "None of the selected rows is a string that can join a job.",
    id: "pF4NC7koSa",
    description: "Error when the ticked rows are files or images, which a key job can't hold",
  },
  qaBlockedSave: {
    defaultMessage: "Fix the QA errors before saving: {checks}",
    id: "hRTf2pYYrM",
    description:
      "Error shown when a translator declines to save past failing QA Error checks, or a bulk save hits them",
  },
  qaMustFixSave: {
    defaultMessage: "These QA checks must be fixed before saving: {checks}",
    id: "oUPiaWLA28",
    description:
      "Error shown when a save hits QA checks the project marks must fix, which a translator cannot save past",
  },
  qaValidationRequired: {
    defaultMessage: "QA validation is unavailable. Try saving again.",
    id: "4n7Lcs2Egh",
    description: "Error shown when QA rules cannot be checked before saving",
  },
  validationUnavailableLabel: {
    defaultMessage: "Validation unavailable",
    id: "Rp1ZcGydYx",
    description: "CAT format check label when segment validation service is unavailable",
  },
  cannotWriteTranslations: {
    defaultMessage: "Your role cannot write translations back.",
    id: "qGSAjtA2ao",
    description: "Error when the user tries to save or approve without write permission",
  },
  failedToApproveImage: {
    defaultMessage: "Couldn't approve the image",
    id: "2SS4EUi0Kr",
    description: "Fallback error when approving an image translation fails",
  },
  failedToApproveVideo: {
    defaultMessage: "Couldn't approve the video",
    id: "f6utzs8v0J",
    description: "Fallback error when approving a video translation fails",
  },
  cannotPostComments: {
    defaultMessage: "Your role cannot post comments to the provider.",
    id: "xsnuwmUnCV",
    description: "Error when the user tries to post a comment without write permission",
  },
  cannotResolveIssues: {
    defaultMessage: "Your role cannot resolve issues in the provider.",
    id: "FN9IFyAQ4Q",
    description: "Error when the user tries to resolve an issue without write permission",
  },
  linkedStringFilterCleared: {
    defaultMessage:
      "The linked string is not in the link's filtered list, so the filters were cleared.",
    id: "sNXrISLCF6",
    description:
      "Notice after opening a link to a string that the link's filter or search no longer shows, so the editor cleared them to show it",
  },
  linkedStringHidden: {
    defaultMessage:
      "The linked string is no longer in the file's latest version, so the list now shows hidden strings.",
    id: "lDHaAUOYIV",
    description:
      "Notice after opening a link to a string a newer version of the file left out: such strings are hidden, so the editor switched the list to hidden strings to show it",
  },
  linkedStringNotFound: {
    defaultMessage: "The linked string is no longer in this file. It may have been deleted.",
    id: "6Y08NDTjct",
    description: "Error after opening a link to a string that is not in the file any more",
  },
  segmentNotFound: {
    defaultMessage: "String not found.",
    id: "j1V7MatpfN",
    description: "Error when adding a missing segment to the issue sheet",
  },
  contextNeededIssueTitle: {
    defaultMessage: "Context needed: {key}",
    id: "FVAIUC0HI7",
    description: "Issue sheet title when requesting context for a CAT segment key",
  },
  openInContentEditorLinkLabel: {
    defaultMessage: "Open in Content Editor",
    id: "Zg7mAl/85b",
    description: "Link label on an issue sheet row pointing back to the Content Editor",
  },
  failedToAddToIssueSheet: {
    defaultMessage: "Couldn't add this to Queries",
    id: "vYloeyeK9y",
    description: "Fallback error when creating a Queries row from CAT fails",
  },
  addedToIssueSheet: {
    defaultMessage: "Added to Queries",
    id: "Z44SZamohK",
    description: "Toast confirmation after adding a CAT segment to Queries",
  },
  viewIssueSheetRow: {
    defaultMessage: "View row",
    id: "zf/XYl5KpE",
    description: "Toast action to open the issue sheet row that was just created",
  },
  failedToLookUpContext: {
    defaultMessage: "Couldn't look up the repository context",
    id: "xGLs7dk7yW",
    description: "Fallback error when repository string context lookup fails",
  },
  failedToSearchConcordance: {
    defaultMessage: "Couldn't search the glossary and TM",
    id: "bDA0Cioixp",
    description: "Fallback error when glossary and translation memory search fails",
  },
  failedToLoadVisualContext: {
    defaultMessage: "Couldn't load the in-context preview",
    id: "r5Kv5R+TEM",
    description: "Fallback error when in-context visual preview fails to load",
  },
  failedToGenerateRecommendation: {
    defaultMessage: "Couldn't generate the AI recommendation",
    id: "2nvNH9nC/+",
    description: "Fallback error when AI translation recommendation generation fails",
  },
  noTargetLocales: {
    defaultMessage: "No target languages are available for this file.",
    id: "z2dQUlVIsA",
    description: "Empty state when a project file has no target locales for CAT",
  },
  failedToLoadWorkspace: {
    defaultMessage: "Couldn't load the Content Editor.",
    id: "OMBgNVeOyC",
    description: "Fallback error when the Content Editor query fails without an Error instance",
  },
  targetLocaleLabel: {
    defaultMessage: "Target language",
    id: "S538KuIFzF",
    description: "Label above the target locale selector in the project file CAT workspace",
  },
  selectLocalePlaceholder: {
    defaultMessage: "Select language",
    id: "DomyHcwscI",
    description: "Placeholder for the target locale select in the project file CAT workspace",
  },
  localeCodeInParens: {
    defaultMessage: "({locale})",
    id: "d32z52fN10",
    description: "BCP-47 locale code shown in parentheses next to a locale display name",
  },
  documentDraftsSaved: {
    defaultMessage:
      "{count, plural, one {Saved # changed string as a draft.} other {Saved # changed strings as drafts.}}",
    id: "yRjDLm9Gsb",
    description:
      "Toast after a Markdown or HTML File view save writes edited paragraphs back to segments",
  },
  documentDraftsNotSaved: {
    defaultMessage:
      "Couldn't save {count, plural, one {# edit to its string} other {# edits to their strings}}",
    id: "GeyLnC8uMe",
    description: "Toast title when some File view edits could not be written back to segments",
  },
  documentDraftsNotSavedDetail: {
    defaultMessage:
      "Added, removed, or sentence-split paragraphs and edits blocked by QA keep only the file copy. Edit them in a string view: {keys}",
    id: "ULxc6xDCK/",
    description: "Toast detail listing the segment keys whose File view edits were not saved",
  },
  documentParseBackFailed: {
    defaultMessage: "The file was saved, but its edits couldn't be written back to strings.",
    id: "h/kcy+OHqH",
    description: "Toast when the edited document could not be parsed back into segments",
  },
});
