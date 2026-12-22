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

export const projectScreenshotsPageContentMessages = defineMessages({
  title: {
    defaultMessage: "Screenshots",
    id: "aNKMF1bkIn",
    description: "Heading of the project Screenshots page",
  },
  description: {
    defaultMessage:
      "Screenshots show translators where each string appears. Upload them here, then match them to strings.",
    id: "s2tc2vtPuM",
    description: "Intro text on the project Screenshots page",
  },
  viewOnly: {
    defaultMessage: "View only",
    id: "+GKhE92ki+",
    description:
      "Button on the Screenshots page for people who cannot upload; opens an explanation of what they can do",
  },
  readOnlyNotice: {
    defaultMessage: "You can view screenshots. Ask a project manager to upload or change them.",
    id: "rf9TAE4cgJ",
    description: "Notice on the Screenshots page for people who cannot upload screenshots",
  },
  providerUnavailable: {
    defaultMessage: "Screenshots are only available in Hyperlocalise projects.",
    id: "6bFw+EJ1vU",
    description: "Shown on the Screenshots page of a project connected to another TMS",
  },
  loadFailed: {
    defaultMessage: "Couldn't load screenshots. Try again.",
    id: "zpNNXovNUM",
    description: "Error when the project screenshots list fails to load",
  },
  retry: {
    defaultMessage: "Try again",
    id: "B8IwxYS6P1",
    description: "Button that reloads the screenshots list after an error",
  },
  uploadButton: {
    defaultMessage: "Upload screenshots",
    id: "NQV2u5OzsE",
    description: "Button that opens the file picker for screenshot uploads",
  },
  dropTitle: {
    defaultMessage: "Drop images to upload",
    id: "h3L8lm2372",
    description: "Title of the drop area for screenshot uploads",
  },
  dropHint: {
    defaultMessage: "PNG, JPEG or WebP, up to 10 MB each.",
    id: "gR2m5Uxycv",
    description: "Hint under the screenshot drop area about allowed files",
  },
  matchAfterUpload: {
    defaultMessage: "Match strings after upload",
    id: "CdrRdN+PDL",
    description: "Checkbox that starts automatic string matching once screenshots are uploaded",
  },
  uploadsTitle: {
    defaultMessage: "{done} of {total} uploaded",
    id: "993XUIJbpZ",
    description: "Summary of a bulk screenshot upload in progress",
  },
  uploadsFailedCount: {
    defaultMessage: "{failed, plural, one {# failed} other {# failed}}",
    id: "k4j2gySSNF",
    description: "How many files of a bulk screenshot upload failed",
  },
  uploadQueued: {
    defaultMessage: "Waiting",
    id: "omlJUz7M4K",
    description: "Status of a screenshot file waiting to upload",
  },
  uploadUploading: {
    defaultMessage: "Uploading",
    id: "4kJnTKpdpU",
    description: "Status of a screenshot file that is uploading",
  },
  uploadDone: {
    defaultMessage: "Uploaded",
    id: "6ybZglJfea",
    description: "Status of a screenshot file that finished uploading",
  },
  uploadFailed: {
    defaultMessage: "Failed",
    id: "pL5baED22K",
    description: "Status of a screenshot file that failed to upload",
  },
  uploadTooLarge: {
    defaultMessage: "Larger than 10 MB",
    id: "BiohhC+gYO",
    description: "Why a screenshot file was not uploaded",
  },
  uploadInvalidType: {
    defaultMessage: "Not a PNG, JPEG or WebP image",
    id: "AuKsB8+Azo",
    description: "Why a screenshot file was not uploaded",
  },
  uploadGenericError: {
    defaultMessage: "Upload failed",
    id: "j/vtTwKoZl",
    description: "Fallback reason a screenshot file failed to upload",
  },
  clearUploads: {
    defaultMessage: "Clear",
    id: "Lt2rOo8OL3",
    description: "Button that hides the finished screenshot upload list",
  },
  searchPlaceholder: {
    defaultMessage: "Search by name, string or key",
    id: "TIp30YZ5zP",
    description: "Placeholder of the screenshot search field",
  },
  searchLabel: {
    defaultMessage: "Search screenshots",
    id: "7bOARqhz06",
    description: "Accessible label of the screenshot search field",
  },
  sortLabel: {
    defaultMessage: "Sort",
    id: "w7VmUbNBaE",
    description: "Accessible label of the screenshot sort menu",
  },
  sortNewest: {
    defaultMessage: "Newest first",
    id: "aZhR+uJord",
    description: "Screenshot sort option",
  },
  sortOldest: {
    defaultMessage: "Oldest first",
    id: "ev2bLKAtQB",
    description: "Screenshot sort option",
  },
  sortName: {
    defaultMessage: "Name",
    id: "Lu/Hkszk84",
    description: "Screenshot sort option",
  },
  sortMostStrings: {
    defaultMessage: "Most strings",
    id: "JW/8BOHoOM",
    description: "Screenshot sort option: most strings bound first",
  },
  sortFewestStrings: {
    defaultMessage: "Fewest strings",
    id: "j3m0A/s6cW",
    description: "Screenshot sort option: fewest strings bound first",
  },
  filterLabel: {
    defaultMessage: "Show",
    id: "vHYE3GC6Xl",
    description: "Accessible label of the screenshot binding filter",
  },
  filterAll: {
    defaultMessage: "All screenshots",
    id: "+H3qVflmJO",
    description: "Screenshot filter option that shows every screenshot",
  },
  filterUnbound: {
    defaultMessage: "No strings",
    id: "/yFjO//I45",
    description: "Screenshot filter option: screenshots with no strings",
  },
  filterAutoMatches: {
    defaultMessage: "Automatic matches to review",
    id: "1fDMxfhH9o",
    description: "Screenshot filter option: screenshots with automatically matched strings",
  },
  sourceLabel: {
    defaultMessage: "Source",
    id: "rb9cFuKdPT",
    description: "Accessible label of the screenshot source filter",
  },
  sourceAll: {
    defaultMessage: "All sources",
    id: "8VdTJi4Xw1",
    description: "Screenshot source filter option that shows every source",
  },
  sourceUpload: {
    defaultMessage: "Upload",
    id: "xQ+1eLgKpE",
    description: "Screenshot source: uploaded in the web app",
  },
  sourceFigma: {
    defaultMessage: "Figma",
    id: "BzQiTR2Sq+",
    description: "Screenshot source: synced from Figma",
  },
  sourceApi: {
    defaultMessage: "API",
    id: "2X/7AR8WGG",
    description: "Screenshot source: created through the API",
  },
  sourceCapture: {
    defaultMessage: "Capture",
    id: "Zqnf16UW64",
    description: "Screenshot source: a screen capture",
  },
  fileLabel: {
    defaultMessage: "File",
    id: "SBX/yBFhJH",
    description: "Accessible label of the screenshot file filter",
  },
  fileAll: {
    defaultMessage: "All files",
    id: "t0B2qLAB6q",
    description: "Screenshot file filter option that shows every file",
  },
  total: {
    defaultMessage: "{count, plural, one {# screenshot} other {# screenshots}}",
    id: "GVkpKa5i6Z",
    description: "Number of screenshots that match the current filters",
  },
  selectAll: {
    defaultMessage: "Select all on this page",
    id: "wjtB2HFGA3",
    description: "Checkbox that selects every screenshot on the current page",
  },
  selectScreenshot: {
    defaultMessage: "Select {name}",
    id: "bhzcM1bpb0",
    description: "Accessible label of the checkbox on a screenshot card",
  },
  selected: {
    defaultMessage: "{count, plural, one {# selected} other {# selected}}",
    id: "Ng/9pEe4bn",
    description: "Number of selected screenshots",
  },
  clearSelection: {
    defaultMessage: "Clear selection",
    id: "aj3XtMjue3",
    description: "Button that clears the screenshot selection",
  },
  matchSelected: {
    defaultMessage: "Match strings",
    id: "oswDAo0deM",
    description: "Bulk action that matches strings to the selected screenshots",
  },
  downloadSelected: {
    defaultMessage: "Download .zip",
    id: "C9cSEyY4YM",
    description: "Bulk action that downloads the selected screenshots as a zip file",
  },
  downloadTooMany: {
    defaultMessage: "Select up to {max} screenshots to download at once.",
    id: "WYyehvyLZp",
    description: "Error when too many screenshots are selected for a zip download",
  },
  downloadFailed: {
    defaultMessage: "Couldn't download the screenshots. Try again.",
    id: "E1gJseddyy",
    description: "Error when the screenshot zip download fails",
  },
  deleteSelected: {
    defaultMessage: "Delete",
    id: "yLcSvifDU3",
    description: "Bulk action that deletes the selected screenshots",
  },
  manualCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "WcAm/OkG+N",
    description: "Number of strings bound to a screenshot by hand",
  },
  autoCount: {
    defaultMessage: "{count, plural, one {# automatic} other {# automatic}}",
    id: "ONoEaEzwhi",
    description: "Number of strings bound to a screenshot by automatic matching",
  },
  noStrings: {
    defaultMessage: "No strings",
    id: "hZ+WTBaYjM",
    description: "Shown on a screenshot card with no strings bound",
  },
  addedBy: {
    defaultMessage: "Added by {name} {date}",
    id: "I7S2e/nYUS",
    description: "Who added a screenshot and when, for example 'Added by Ada 3 days ago'",
  },
  addedAt: {
    defaultMessage: "Added {date}",
    id: "9lKxy9/67i",
    description: "When a screenshot was added, when who added it is unknown",
  },
  statusReady: {
    defaultMessage: "Ready",
    id: "4ZC8/R2t0j",
    description: "Status of a screenshot with no match running",
  },
  statusMatchQueued: {
    defaultMessage: "Match queued",
    id: "zrOMk1oBNX",
    description: "Status of a screenshot whose string match is waiting to start",
  },
  statusMatching: {
    defaultMessage: "Matching strings",
    id: "fRACb0zErU",
    description: "Status of a screenshot whose string match is running",
  },
  matchFinished: {
    defaultMessage:
      "{count, plural, one {Matched # string to {name}} other {Matched # strings to {name}}}",
    id: "lmbmG1Logy",
    description: "Toast after an automatic string match finishes",
  },
  matchFailed: {
    defaultMessage: "Couldn't match strings to {name}.",
    id: "B9ZGHoJCi6",
    description: "Toast after an automatic string match fails",
  },
  matchStartFailed: {
    defaultMessage:
      "{count, plural, one {Couldn't start matching for # screenshot.} other {Couldn't start matching for # screenshots.}}",
    id: "9I8do2c2jM",
    description: "Toast when some match runs could not start",
  },
  matchStartingLabel: {
    defaultMessage: "Starting matching",
    id: "nAhGERO3iW",
    description: "Label beside the count while match runs start for the selected screenshots",
  },
  matchStartPartial: {
    defaultMessage:
      "Matching started for {succeeded, number} of {total, plural, one {# screenshot} other {# screenshots}}. The rest are still selected.",
    id: "odr+fzbBkf",
    description: "Toast when match runs started for only some of the selected screenshots",
  },
  matchStartStopped: {
    defaultMessage:
      "Stopped. Matching started for {succeeded, number} of {total, plural, one {# screenshot} other {# screenshots}}.",
    id: "ZJw12sNdFy",
    description: "Toast after the person stops starting match runs part way",
  },
  matchStarted: {
    defaultMessage:
      "{count, plural, one {Matching strings for # screenshot.} other {Matching strings for # screenshots.}}",
    id: "eoUr7VaC03",
    description: "Toast after match runs start",
  },
  actionsFor: {
    defaultMessage: "Actions for {name}",
    id: "4IxVVAvHUv",
    description: "Accessible label of the menu button on a screenshot card",
  },
  rename: {
    defaultMessage: "Rename",
    id: "aG3pZQZjeU",
    description: "Screenshot card menu item that renames the screenshot",
  },
  matchOne: {
    defaultMessage: "Match strings",
    id: "5TgpTR3Fx0",
    description: "Screenshot card menu item that matches strings to this screenshot",
  },
  openImage: {
    defaultMessage: "Open image",
    id: "7uF3cRYyKu",
    description: "Screenshot card menu item that opens the full image in a new tab",
  },
  openInFigma: {
    defaultMessage: "Open in Figma",
    id: "j4hVrDdCQI",
    description: "Screenshot card menu item that opens the source Figma frame",
  },
  deleteOne: {
    defaultMessage: "Delete",
    id: "z20In/xczF",
    description: "Screenshot card menu item that deletes the screenshot",
  },
  renameTitle: {
    defaultMessage: "Rename screenshot",
    id: "QzZT57Ajva",
    description: "Title of the rename screenshot dialog",
  },
  renameLabel: {
    defaultMessage: "Name",
    id: "ZcyYy+S0Zt",
    description: "Label of the screenshot name field",
  },
  renameSave: {
    defaultMessage: "Save",
    id: "9TkCgl6j8C",
    description: "Button that saves a screenshot's new name",
  },
  renameFailed: {
    defaultMessage: "Couldn't rename the screenshot. Try again.",
    id: "nMdkAiAcsZ",
    description: "Error when renaming a screenshot fails",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "SCTZqkdyvD",
    description: "Button that closes a screenshot dialog without changes",
  },
  deleteTitle: {
    defaultMessage: "{count, plural, one {Delete # screenshot?} other {Delete # screenshots?}}",
    id: "8sjcfy3YOP",
    description: "Title of the delete screenshots confirmation",
  },
  deleteDescription: {
    defaultMessage:
      "{bindings, plural, =0 {No strings are bound to them. This can't be undone.} one {# string binding will be removed with them. This can't be undone.} other {# string bindings will be removed with them. This can't be undone.}}",
    id: "ITSHdzCuy2",
    description:
      "Body of the delete screenshots confirmation, saying how many string bindings go with them",
  },
  deleteConfirm: {
    defaultMessage: "Delete",
    id: "ozbZNHi2Qb",
    description: "Button that confirms deleting screenshots",
  },
  deleteFinished: {
    defaultMessage: "{count, plural, one {Deleted # screenshot.} other {Deleted # screenshots.}}",
    id: "lcwwCq3iaC",
    description: "Toast after screenshots are deleted",
  },
  deletingLabel: {
    defaultMessage: "Deleting screenshots",
    id: "yB4/BSSK3S",
    description: "Label beside the count while selected screenshots are being deleted",
  },
  deletePartial: {
    defaultMessage:
      "{succeeded, number} of {total, plural, one {# screenshot} other {# screenshots}} deleted. The rest are still selected.",
    id: "WLumUItaAt",
    description: "Toast when only some of the selected screenshots could be deleted",
  },
  deleteStopped: {
    defaultMessage:
      "Stopped. {succeeded, number} of {total, plural, one {# screenshot} other {# screenshots}} deleted.",
    id: "iK3gt8IeEb",
    description: "Toast after the person stops deleting screenshots part way",
  },
  deleteFailed: {
    defaultMessage:
      "{count, plural, one {Couldn't delete # screenshot.} other {Couldn't delete # screenshots.}}",
    id: "jcekxpnXRj",
    description: "Toast when some screenshots could not be deleted",
  },
  emptyTitle: {
    defaultMessage: "No screenshots yet",
    id: "4d+mQesC/s",
    description: "Title of the empty Screenshots page",
  },
  emptyDescription: {
    defaultMessage:
      "Upload screenshots of your product, then match them to strings so translators see each string in place.",
    id: "Z0kvYp82TG",
    description: "Body of the empty Screenshots page",
  },
  emptyReadOnlyDescription: {
    defaultMessage: "Screenshots added to this project will show here.",
    id: "jXtxl8q096",
    description: "Body of the empty Screenshots page for people who cannot upload",
  },
  noResultsTitle: {
    defaultMessage: "No screenshots match",
    id: "/CeQuO733r",
    description: "Title when no screenshots match the search and filters",
  },
  noResultsDescription: {
    defaultMessage: "Try another search or clear the filters.",
    id: "Un99xAtvnF",
    description: "Body when no screenshots match the search and filters",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "zXxKkgzd+w",
    description: "Button that resets the screenshot search and filters",
  },
  previousPage: {
    defaultMessage: "Previous",
    id: "cJk08upDvM",
    description: "Button that shows the previous page of screenshots",
  },
  nextPage: {
    defaultMessage: "Next",
    id: "PlHvVFjUcu",
    description: "Button that shows the next page of screenshots",
  },
  pageRange: {
    defaultMessage: "{from}–{to} of {total}",
    id: "GyCl+0yQaV",
    description: "Which screenshots are on the current page, for example '1–48 of 120'",
  },
  untitled: {
    defaultMessage: "Untitled screenshot",
    id: "AOg8krsspw",
    description: "Name shown for a screenshot without a name",
  },
  matchDialogTitle: {
    defaultMessage:
      "{count, plural, one {Match strings to # screenshot} other {Match strings to # screenshots}}",
    id: "nrTpn0g8tq",
    description: "Title of the dialog that starts automatic string matching",
  },
  matchUploadDialogTitle: {
    defaultMessage: "Match strings after upload",
    id: "3xS+saJzxh",
    description: "Title of the dialog that picks which strings to match after upload",
  },
  matchDialogDescription: {
    defaultMessage:
      "Hyperlocalise reads the text in each screenshot and binds the strings it finds. Strings you bound by hand stay as they are.",
    id: "Bnn3m11gOc",
    description: "Explains automatic string matching in the match dialog",
  },
  scopeLabel: {
    defaultMessage: "Look for",
    id: "4YV86+LAtx",
    description: "Label of the match scope options",
  },
  scopeProject: {
    defaultMessage: "Every string in the project",
    id: "4AW9sLxPKq",
    description: "Match scope option: the whole project",
  },
  scopeFile: {
    defaultMessage: "Strings in one file",
    id: "PI+KFQONtz",
    description: "Match scope option: one source file",
  },
  scopeKeys: {
    defaultMessage: "Strings I pick",
    id: "NtFILLJiPv",
    description: "Match scope option: chosen strings",
  },
  scopeFilePlaceholder: {
    defaultMessage: "Choose a file",
    id: "wIXElICHBQ",
    description: "Placeholder of the file picker in the match dialog",
  },
  scopeKeysSearch: {
    defaultMessage: "Search strings by text or key",
    id: "7PrhRLqKaK",
    description: "Placeholder of the string search in the match dialog",
  },
  scopeKeysPicked: {
    defaultMessage: "{count, plural, one {# string picked} other {# strings picked}}",
    id: "WCr/EL7U6X",
    description: "How many strings are picked for matching",
  },
  scopeKeysNoResults: {
    defaultMessage: "No strings found",
    id: "JjXCaDq8Xg",
    description: "Shown when the string search in the match dialog finds nothing",
  },
  scopeKeysLimit: {
    defaultMessage: "Pick up to {max} strings.",
    id: "dudlgiXq9e",
    description: "Limit on how many strings can be picked for one match",
  },
  matchConfirm: {
    defaultMessage: "Start matching",
    id: "gEjfKYZ9P1",
    description: "Button that starts automatic string matching",
  },
  matchUploadConfirm: {
    defaultMessage: "Use these strings",
    id: "/UxIWxVrwO",
    description: "Button that saves the match scope used after upload",
  },
  matchScopeSummaryProject: {
    defaultMessage: "Every string in the project",
    id: "MxecsTM3QK",
    description: "Summary of the match-after-upload scope",
  },
  matchScopeSummaryFile: {
    defaultMessage: "Strings in {file}",
    id: "TKI3pJNP+v",
    description: "Summary of the match-after-upload scope",
  },
  matchScopeSummaryKeys: {
    defaultMessage: "{count, plural, one {# picked string} other {# picked strings}}",
    id: "HSMDgAXlpd",
    description: "Summary of the match-after-upload scope",
  },
  changeScope: {
    defaultMessage: "Change",
    id: "1gNoUAFPdG",
    description: "Button that opens the match-after-upload scope dialog",
  },
  openEditMode: {
    defaultMessage: "Open {name} to tag strings",
    id: "LYw8KWKHPb",
    description:
      "Accessible label for a screenshot thumbnail that opens edit mode; name is the screenshot's name",
  },
  openViewer: {
    defaultMessage: "Open {name}",
    id: "951LPb4eTD",
    description: "Accessible label for a screenshot thumbnail that opens it full screen",
  },
  chooseFiles: {
    defaultMessage: "Choose files",
    id: "m2AIQj9Lkp",
    description: "Button that opens the file picker in the screenshot upload dialog",
  },
  uploadDialogDescription: {
    defaultMessage: "Files are added to the selected branch.",
    id: "rWqXkKjVXY",
    description: "Explains where screenshots go in the upload dialog",
  },
  uploadToBranch: {
    defaultMessage: "Upload to {branch}",
    id: "FYQRbSJwqo",
    description: "Branch receiving the screenshots in the upload dialog",
  },
  uploadMatchHelp: {
    defaultMessage: "Review the suggested matches after the upload.",
    id: "VVs/EONTNO",
    description: "Help for automatic string matching after a screenshot upload",
  },
  uploadQueueTitle: {
    defaultMessage: "Screenshot uploads",
    id: "ZK583A2tJ5",
    description: "Heading for screenshot upload status",
  },
  bindingCount: {
    defaultMessage: "{count, plural, one {# binding} other {# bindings}}",
    id: "jd0atZzJaL",
    description: "Number of bindings removed with one screenshot",
  },
});
