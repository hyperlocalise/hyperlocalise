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

export const screenshotsPageMessages = defineMessages({
  title: {
    defaultMessage: "Screenshots",
    id: "aNKMF1bkIn",
    description: "Heading of the project Screenshots page",
  },
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to upload or change screenshots.",
    id: "cCBmVMxkIj",
    description:
      "Follows 'View only.' under the title of the Screenshots page, for people who can't change them",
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
  moreFailed: {
    defaultMessage: "Couldn't load more screenshots",
    id: "1vk0ec/biU",
    description:
      "Says that the next screenshots of a list did not load, after a press on Show more",
  },
  uploadButton: {
    defaultMessage: "Upload",
    id: "B72vwAyFK6",
    description:
      "Button that adds images, HTML previews and videos to the Screenshots page, and the title of the dialog it opens",
  },
  dropTitle: {
    defaultMessage: "Drop images, HTML previews or videos",
    id: "xX+KCnXwZD",
    description: "Title of the drop area on the Screenshots page",
  },
  dropHint: {
    defaultMessage:
      "PNG, JPEG or WebP up to 10 MB, .hlpreview.zip up to 25 MB, or MP4 up to 200 MB.",
    id: "Mf3uAKPmij",
    description: "Hint under the drop area on the Screenshots page about allowed files",
  },
  matchAfterUpload: {
    defaultMessage: "Match strings in images after upload",
    id: "24JZkDaGiP",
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
  uploadTooLarge: {
    defaultMessage: "Larger than 10 MB",
    id: "BiohhC+gYO",
    description: "Why a screenshot file was not uploaded",
  },
  uploadInvalidType: {
    defaultMessage: "Not an image, .hlpreview.zip or MP4 file",
    id: "vYi4LlU+tH",
    description: "Why a file was not added to the Screenshots page",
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
  stringsLabel: {
    defaultMessage: "Strings",
    id: "8OK7QBTxoD",
    description: "Screenshot filter field: whether a screenshot has strings linked to it",
  },
  filterUnbound: {
    defaultMessage: "No strings",
    id: "/yFjO//I45",
    description: "Screenshot filter option: screenshots with no strings",
  },
  filterAutoMatches: {
    defaultMessage: "Matches to review",
    id: "zehYeIlvJl",
    description:
      "Screenshot filter option: items with strings that were matched automatically and that nobody checked",
  },
  sourceLabel: {
    defaultMessage: "Source",
    id: "rb9cFuKdPT",
    description: "Accessible label of the screenshot source filter",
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
    defaultMessage: "Agent",
    id: "HJua74G0iN",
    description: "Screenshot source: a coding agent or tool took it",
  },
  fileLabel: {
    defaultMessage: "File",
    id: "SBX/yBFhJH",
    description: "Accessible label of the screenshot file filter",
  },
  selectScreenshot: {
    defaultMessage: "Select {name}",
    id: "bhzcM1bpb0",
    description: "Accessible label of the checkbox on a screenshot card",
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
  downloadPreparing: {
    defaultMessage: "{count, plural, one {Preparing # screenshot} other {Preparing # screenshots}}",
    id: "fVhZB2LXhE",
    description: "Label shown while the zip file of the selected screenshots is made",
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
  noStrings: {
    defaultMessage: "No strings yet",
    id: "11KdUPrbZC",
    description: "On a screenshot, HTML preview or video that no string is linked to",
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
  cardMatched: {
    defaultMessage:
      "{count, plural, =0 {No match found} one {Matched # string} other {Matched # strings}}",
    id: "Bu2vevWMJT",
    description: "On a screenshot's card after its strings were matched",
  },
  cardMatchFailed: {
    defaultMessage: "Couldn't match strings",
    id: "vu7rMUNy9I",
    description: "On a screenshot's card after matching its strings failed. Short, one line.",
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
  renameDescription: {
    defaultMessage: "Give this screenshot a name that people can find.",
    id: "/IK/37tVj4",
    description: "Read out by screen readers when the rename screenshot dialog opens",
  },
  renameRequired: {
    defaultMessage: "Enter a name.",
    id: "GDSDUZBb4g",
    description: "Error when a screenshot is renamed to nothing",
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
      "{bindings, plural, =0 {No strings are linked to them.} one {# string loses its link to them. The string itself stays.} other {# links to strings go with them. The strings themselves stay.}}",
    id: "d2f8m0iNsJ",
    description:
      "Body of the delete screenshots confirmation, saying how many string bindings go with them",
  },
  deleteList: {
    defaultMessage:
      "{count, plural, one {This screenshot is deleted} other {These screenshots are deleted}}",
    id: "tIKVvCPrLj",
    description: "Above the names of the screenshots, in the question before deleting them",
  },
  deleteConfirm: {
    defaultMessage: "{count, plural, one {Delete # screenshot} other {Delete # screenshots}}",
    id: "R7PxL8dFFn",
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
    defaultMessage: "Nothing here yet",
    id: "eD12VbBM0v",
    description: "Title of the empty Screenshots page",
  },
  emptyDescription: {
    defaultMessage:
      "Add images, HTML previews or videos of your app, so translators see where each string appears.",
    id: "2m+9llFUQ5",
    description: "Body of the empty Screenshots page",
  },
  emptyReadOnlyDescription: {
    defaultMessage: "Images, HTML previews and videos added to this project will show here.",
    id: "dX+dVlO+Nd",
    description: "Body of the empty Screenshots page for people who cannot upload",
  },
  untitled: {
    defaultMessage: "Untitled screenshot",
    id: "AOg8krsspw",
    description: "Name shown for a screenshot without a name",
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
    defaultMessage: "{count, plural, one {# chosen string} other {# chosen strings}}",
    id: "NAe6Wbghor",
    description: "Summary of the match-after-upload scope",
  },
  afterUpload: {
    defaultMessage: "After upload",
    id: "shXscHI/M8",
    description: "Label of what happens once screenshots are uploaded",
  },
  matchScope: {
    defaultMessage: "Look for",
    id: "NCsnB5Wssi",
    description: "Label of which strings are looked for on screenshots after an upload",
  },
  changeScope: {
    defaultMessage: "Change which strings to look for:",
    id: "4/KcpAVxix",
    description:
      "Names the button that opens the match-after-upload scope dialog, before what is chosen",
  },
  openViewer: {
    defaultMessage: "Open {name}",
    id: "951LPb4eTD",
    description: "Accessible label for a screenshot thumbnail that opens it full screen",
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
    defaultMessage: "Uploads",
    id: "m2vm5xrL1a",
    description: "Heading of the files that are being added to the Screenshots page",
  },
  bindingCount: {
    defaultMessage:
      "{count, plural, =0 {No linked strings} one {# linked string} other {# linked strings}}",
    id: "Yd8HffUtY6",
    description: "Under the name of a screenshot to delete: how many strings are linked to it",
  },
  kindAll: {
    defaultMessage: "All",
    id: "bunKTGklZB",
    description:
      "Tab of the Screenshots page with images, HTML previews and videos. The number of them follows",
  },
  kindImages: {
    defaultMessage: "Images",
    id: "tt6pu4m7W1",
    description: "Tab of the Screenshots page with only images. The number of them follows",
  },
  kindHtml: {
    defaultMessage: "HTML",
    id: "TjduRgUwLL",
    description: "Tab of the Screenshots page with only HTML previews. The number of them follows",
  },
  kindVideos: {
    defaultMessage: "Videos",
    id: "6mGUyzamQK",
    description: "Tab of the Screenshots page with only videos. The number of them follows",
  },
  sourceStorybook: {
    defaultMessage: "Storybook",
    id: "etR5phH5FM",
    description: "Source of an HTML preview: a Storybook story",
  },
  sourceExtension: {
    defaultMessage: "Browser extension",
    id: "VO2YhvE163",
    description: "Source of an HTML preview: the browser extension",
  },
  uploaded: {
    defaultMessage: "Uploaded",
    id: "3HdpS6HQmo",
    description: "On a screenshot or video that a person uploaded. When it was follows",
  },
  uploadedBy: {
    defaultMessage: "Uploaded by {name}",
    id: "hzJ6ykhB2e",
    description: "On a screenshot or video, who uploaded it. When it was follows",
  },
  sizes: {
    defaultMessage: "{count, plural, one {# size} other {# sizes}}",
    id: "OeH3nkxcib",
    description: "On an HTML preview: how many window sizes it was captured at",
  },
  themes: {
    defaultMessage: "{count, plural, one {# theme} other {# themes}}",
    id: "tQ50E+QcwR",
    description: "On an HTML preview: how many looks it was captured in, such as light and dark",
  },
  stringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "IGLF+ThDCw",
    description: "How many strings a screenshot, HTML preview or video shows",
  },
  toReview: {
    defaultMessage: "{count, plural, one {# to review} other {# to review}}",
    id: "Grv22PLv1d",
    description: "How many automatic matches of a screenshot or video nobody has checked",
  },
  needStrings: {
    defaultMessage: "{count, plural, one {# needs a string} other {# need a string}}",
    id: "fFO5QCBiu0",
    description: "How many places in an HTML preview no string is linked to",
  },
  uploadRefused: {
    defaultMessage: "Upload refused",
    id: "/PbosTBssj",
    description: "On an HTML preview or video whose last upload had problems",
  },
  filterNeedsFix: {
    defaultMessage: "Need a fix",
    id: "aHEpW2Cktl",
    description: "Screenshot filter option: items with a refused upload or places without a string",
  },
  figureCovered: {
    defaultMessage: "Strings with a picture",
    id: "CXJxrkcpUO",
    description:
      "Figure above the Screenshots page: the share of strings that show in an image, HTML preview or video",
  },
  figureCoveredDetail: {
    defaultMessage: "{covered, number} of {total, number}",
    id: "QDIzU3ZBYk",
    description: "Under the share of strings with a picture: how many of all strings",
  },
  figureReview: {
    defaultMessage: "Matches to review",
    id: "28bTYWTSdA",
    description: "Figure above the Screenshots page: automatic matches that nobody has checked",
  },
  figureReviewDetail: {
    defaultMessage: "{count, plural, one {On # screenshot} other {On # screenshots}}",
    id: "81SQc70JPI",
    description: "Under the number of matches to review. Shows only those screenshots when pressed",
  },
  figureReviewNone: {
    defaultMessage: "All checked",
    id: "H/MAnP2iov",
    description: "Under the number of matches to review when it is zero",
  },
  figureUncovered: {
    defaultMessage: "Strings without a picture",
    id: "QvDMFnwOkY",
    description:
      "Figure above the Screenshots page: strings that show in no image, HTML preview or video",
  },
  figureUncoveredFile: {
    defaultMessage: "Most in {file}",
    id: "30EllCobuJ",
    description:
      "Under the number of strings without a picture: the file with the most. Opens the content editor on them",
  },
  figureUncoveredOpen: {
    defaultMessage: "Open in the editor",
    id: "RXw8uxlhzB",
    description: "Under the number of strings without a picture. Opens the content editor on them",
  },
  figureUncoveredNone: {
    defaultMessage: "Every string has one",
    id: "ZgxLmzlFH6",
    description: "Under the number of strings without a picture when it is zero",
  },
  figureFix: {
    defaultMessage: "Need a fix",
    id: "BEnse7dzBo",
    description: "Figure above the Screenshots page: refused uploads and places without a string",
  },
  figureFixRefused: {
    defaultMessage: "{count, plural, one {# upload refused} other {# uploads refused}}",
    id: "ebK+4VGiqy",
    description:
      "Under the number of things to fix. Can be followed by a comma and the number of missing strings",
  },
  figureFixUnresolved: {
    defaultMessage: "{count, plural, one {# missing string} other {# missing strings}}",
    id: "A+9i0yWqkx",
    description:
      "Under the number of things to fix: places in HTML previews that need a string. Can follow the refused uploads",
  },
  figureFixNone: {
    defaultMessage: "Nothing refused or missing",
    id: "xI76fNOUhI",
    description: "Under the number of things to fix when it is zero",
  },
  tagStrings: {
    defaultMessage: "Tag strings",
    id: "TdXR2K6c0W",
    description: "Menu item of a screenshot that opens it at full size to link strings to it",
  },
  openDetails: {
    defaultMessage: "Open",
    id: "lMtlEfTpyy",
    description: "Menu item of a screenshot, HTML preview or video that opens its details",
  },
  matchSelectedImages: {
    defaultMessage: "{count, plural, one {Match # image} other {Match # images}}",
    id: "lrHcATbDME",
    description:
      "Bulk action when HTML previews or videos are selected too: matches strings to only the images",
  },
  downloadSelectedImages: {
    defaultMessage: "{count, plural, one {Download # image} other {Download # images}}",
    id: "I0Bl7ribf4",
    description:
      "Bulk action when HTML previews or videos are selected too: downloads only the images as a zip file",
  },
  panelStrings: {
    defaultMessage: "Strings",
    id: "UdDSbR2Yjb",
    description: "Heading of the strings in the details of a screenshot, HTML preview or video",
  },
  panelSize: {
    defaultMessage: "Size",
    id: "57QAm9Kg4A",
    description: "Label of the window sizes an HTML preview was captured at",
  },
  panelTheme: {
    defaultMessage: "Theme",
    id: "73BWvwmFMI",
    description: "Label of the looks an HTML preview was captured in, such as light and dark",
  },
  panelLanguage: {
    defaultMessage: "Language",
    id: "3Ysu+YgCbp",
    description: "Label of the languages an HTML preview was captured in",
  },
  panelVersion: {
    defaultMessage: "Version {version, number}",
    id: "uYe0J7sPFU",
    description: "Which upload of an HTML preview or video shows",
  },
  panelFullSize: {
    defaultMessage: "Open full size",
    id: "KwuxwHgTSP",
    description: "Button that opens a screenshot, HTML preview or video at full size",
  },
  panelPlay: {
    defaultMessage: "Play and time strings",
    id: "MYbWziLi97",
    description: "Button that opens a video to play it and to say when each string is on screen",
  },
  panelReplace: {
    defaultMessage: "Replace",
    id: "xRVWFpsTtN",
    description: "Button that uploads a new version of the HTML preview or video that shows",
  },
  panelDeleteOne: {
    defaultMessage: "Delete only this one",
    id: "2WAqPewD8t",
    description:
      "Menu item in the details of an HTML preview with several sizes: deletes the size, theme and language that shows",
  },
  panelChoose: {
    defaultMessage: "Choose",
    id: "BiMC5tD+PO",
    description:
      "Button beside a place in an HTML preview without a string: opens the list to choose one from",
  },
  panelNoString: {
    defaultMessage: "No string has this key",
    id: "2u7X6g1K1O",
    description: "On a place in an HTML preview whose key was not found in the project",
  },
  panelCandidates: {
    defaultMessage: "{count, plural, one {# string has this key} other {# strings have this key}}",
    id: "oRvtPT5Xv0",
    description: "On a place in an HTML preview that several strings could fill",
  },
  panelNoStrings: {
    defaultMessage: "No strings are linked yet.",
    id: "pxAGnfv1gu",
    description: "In the details of a screenshot, HTML preview or video without strings",
  },
  panelLoadFailed: {
    defaultMessage: "Couldn't load the strings.",
    id: "ogbbDRj5CH",
    description: "In the details of a screenshot, HTML preview or video",
  },
  panelNext: {
    defaultMessage: "Next",
    id: "UCKxxXcLRB",
    description: "Button that shows the details of the next screenshot",
  },
  panelPrevious: {
    defaultMessage: "Previous",
    id: "EoXLrvN9if",
    description: "Button that shows the details of the previous screenshot",
  },
  panelClose: {
    defaultMessage: "Close details",
    id: "33w75bjQJy",
    description: "Button that closes the details of a screenshot",
  },
  panelToReview: {
    defaultMessage: "To review",
    id: "ITHlfOamF+",
    description:
      "On a string that was matched to a screenshot automatically and that nobody checked",
  },
  panelChange: {
    defaultMessage: "Change",
    id: "MUMHzDBlVM",
    description:
      "Button beside the strings of an HTML preview: opens the list where each place gets its string",
  },
});
