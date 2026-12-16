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

export const projectScreenshotEditModeMessages = defineMessages({
  untitled: {
    defaultMessage: "Untitled screenshot",
    id: "gCPMSLYUa1",
    description: "Title of a screenshot with no name in screenshot edit mode",
  },
  loading: {
    defaultMessage: "Loading screenshot…",
    id: "CInQQSKA9G",
    description: "Shown while a screenshot and its tagged strings load in edit mode",
  },
  loadFailed: {
    defaultMessage: "This screenshot could not be loaded.",
    id: "+z8J+mNoiD",
    description: "Shown when a screenshot fails to load in edit mode",
  },
  taggedCount: {
    defaultMessage: "{count, plural, one {# tagged} other {# tagged}}",
    id: "QwhjAvdu4f",
    description: "Count of strings a person tagged on a screenshot",
  },
  reviewCount: {
    defaultMessage: "{count, plural, one {# to review} other {# to review}}",
    id: "0+Ncaf2OcS",
    description: "Count of automatic matches on a screenshot waiting for review",
  },
  hint: {
    defaultMessage:
      "Draw a box on the image and pick a string, or drag a string onto the image. Arrow keys nudge the selected box, Delete removes it, Esc cancels.",
    id: "waMmK9cTd8",
    description: "How to tag strings in screenshot edit mode",
  },
  readOnlyHint: {
    defaultMessage: "You can view the tags on this screenshot but not change them.",
    id: "pftUInwx+S",
    description: "Shown in screenshot edit mode to people without permission to change tags",
  },
  matchAgain: {
    defaultMessage: "Match strings again",
    id: "nPH39x4CkC",
    description: "Button that starts automatic matching for this screenshot again",
  },
  matching: {
    defaultMessage: "Matching…",
    id: "nlaSs1PWtZ",
    description: "Shown while automatic matching runs on this screenshot",
  },
  replaceImage: {
    defaultMessage: "Replace image",
    id: "uwLOsqb0Fl",
    description: "Button that uploads a new version of the same screen and keeps its tags",
  },
  replacing: {
    defaultMessage: "Replacing…",
    id: "4B7nrOWynn",
    description: "Shown while a screenshot's image is being replaced",
  },
  draftTitle: {
    defaultMessage: "Pick a string for the new box",
    id: "xzs1YdzRxE",
    description: "Shown after drawing a box, above the string search",
  },
  cancelDraft: {
    defaultMessage: "Cancel",
    id: "9N2PqsMjdV",
    description: "Discards a box drawn on a screenshot before a string was picked",
  },
  taggedTitle: {
    defaultMessage: "Tagged strings",
    id: "Mn3Z3OudtO",
    description: "Heading of the list of strings tagged on a screenshot",
  },
  noTags: {
    defaultMessage: "No strings are tagged on this screenshot yet.",
    id: "VCML8Kbg6Z",
    description: "Empty state of the tagged strings list in screenshot edit mode",
  },
  addTitle: {
    defaultMessage: "Add strings",
    id: "1a7GcRmSeI",
    description: "Heading of the string search in screenshot edit mode",
  },
  searchPlaceholder: {
    defaultMessage: "Search by key or text",
    id: "DYte8YcLwm",
    description: "Placeholder of the string search in screenshot edit mode",
  },
  searchLabel: {
    defaultMessage: "Search the project's strings",
    id: "20Yebz66kN",
    description: "Accessible label of the string search in screenshot edit mode",
  },
  searching: {
    defaultMessage: "Searching…",
    id: "tlyLp2aiMc",
    description: "Shown while the string search runs in screenshot edit mode",
  },
  noResults: {
    defaultMessage: "No strings match.",
    id: "jhmOPQiMhq",
    description: "Shown when the string search finds nothing in screenshot edit mode",
  },
  searchFailed: {
    defaultMessage: "The search failed. Try again.",
    id: "GmVLKyNB8x",
    description: "Shown when the string search fails in screenshot edit mode",
  },
  tagDraft: {
    defaultMessage: "Tag box",
    id: "LTc7PkbPKg",
    description: "Binds the picked string to the box just drawn",
  },
  add: {
    defaultMessage: "Add",
    id: "855MzlJUNP",
    description: "Binds a string to the screenshot without a box",
  },
  tagged: {
    defaultMessage: "Tagged",
    id: "V9hLufaauS",
    description: "Shown on a search result already tagged on this screenshot",
  },
  dragHint: {
    defaultMessage: "Drag {key} onto the image to tag it",
    id: "JUTz6NPrhl",
    description: "Accessible description of a search result that can be dragged onto the image",
  },
  manualBadge: {
    defaultMessage: "Manual",
    id: "Y2G8ZIwdO+",
    description: "Badge on a string a person tagged on a screenshot",
  },
  autoBadge: {
    defaultMessage: "Automatic",
    id: "Jw5apIBP1U",
    description: "Badge on a string matched automatically and waiting for review",
  },
  missingBadge: {
    defaultMessage: "Not found on new image",
    id: "FJ6ZmqJKdd",
    description:
      "Badge on a tagged string whose text matching could not find after the image was replaced",
  },
  noBoxBadge: {
    defaultMessage: "No box",
    id: "6YFBytjpmA",
    description: "Badge on a tagged string that has no box on the image",
  },
  accept: {
    defaultMessage: "Accept",
    id: "8U8BHvN/ha",
    description: "Keeps an automatic match as a manual tag",
  },
  acceptLabel: {
    defaultMessage: "Accept the match for {key}",
    id: "kQ6+YiWe3i",
    description: "Accessible label for accepting an automatic match",
  },
  reject: {
    defaultMessage: "Reject",
    id: "jOLL7b+/90",
    description: "Removes an automatic match",
  },
  rejectLabel: {
    defaultMessage: "Reject the match for {key}",
    id: "4c4SNAf5Be",
    description: "Accessible label for rejecting an automatic match",
  },
  remove: {
    defaultMessage: "Remove",
    id: "eGeBZHLHCF",
    description: "Removes a string's tag from the screenshot",
  },
  removeLabel: {
    defaultMessage: "Remove the tag for {key}",
    id: "cuqFm7F/4U",
    description: "Accessible label for removing a tag from a screenshot",
  },
  selectLabel: {
    defaultMessage: "Select {key}",
    id: "3bYJAeG+va",
    description: "Accessible label for selecting a tagged string and highlighting its box",
  },
  bindFailed: {
    defaultMessage: "The string could not be tagged.",
    id: "n+OIieBd40",
    description: "Error toast when tagging a string on a screenshot fails",
  },
  updateFailed: {
    defaultMessage: "The box could not be saved.",
    id: "qMkR2Ny6Hm",
    description: "Error toast when moving or resizing a box fails",
  },
  removeFailed: {
    defaultMessage: "The tag could not be removed.",
    id: "BBOPUQuOwe",
    description: "Error toast when removing a tag from a screenshot fails",
  },
  acceptFailed: {
    defaultMessage: "The match could not be accepted.",
    id: "Bgx5JgqZfN",
    description: "Error toast when accepting an automatic match fails",
  },
  matchStartFailed: {
    defaultMessage: "Matching could not be started.",
    id: "MVNL98h+pd",
    description: "Error toast when starting automatic matching from screenshot edit mode fails",
  },
  replaceFailed: {
    defaultMessage: "The image could not be replaced.",
    id: "OIQYjluN3Y",
    description: "Error toast when replacing a screenshot's image fails",
  },
  replaced: {
    defaultMessage: "Image replaced. Moving the tags onto the new image…",
    id: "RgoDyo6SG4",
    description: "Toast after a screenshot's image was replaced, while tags are being moved",
  },
  replacedNoMatching: {
    defaultMessage: "Image replaced. Tags were kept where they were; check that they still fit.",
    id: "IbSLUfowrz",
    description: "Toast after an image was replaced when automatic matching is not available",
  },
  relocated: {
    defaultMessage:
      "{missing, plural, =0 {Every tag was found on the new image.} one {# tag wasn't found on the new image.} other {# tags weren't found on the new image.}}",
    id: "VfflzE8xHq",
    description: "Toast once tags were moved onto a replaced image; counts the ones not found",
  },
  relocateFailed: {
    defaultMessage: "The tags could not be moved onto the new image. Try matching again.",
    id: "/+++7kskxz",
    description: "Toast when moving tags onto a replaced image failed",
  },
  stringsTitle: {
    defaultMessage: "Strings",
    id: "Ar46U0uobQ",
    description: "Heading of the screenshot string inspector",
  },
  reviewTab: {
    defaultMessage: "To review",
    id: "dx2tkioHFO",
    description: "Filter for pending screenshot matches",
  },
  taggedTab: {
    defaultMessage: "Tagged",
    id: "fWuwMfc5jn",
    description: "Filter for manually tagged strings and accepted screenshot matches",
  },
  noMatchesToReview: {
    defaultMessage: "No automatic matches to review.",
    id: "yxIIK4bgne",
    description: "Empty state for the screenshot match review filter",
  },
  backToScreenshots: {
    defaultMessage: "Screenshots",
    id: "qRhiEz/aLP",
    description: "Button that closes a screenshot and returns to the library",
  },
  viewOnly: {
    defaultMessage: "View only",
    id: "Lld4miK+Ve",
    description: "Badge for a read-only screenshot viewer",
  },
  markerAutosave: {
    defaultMessage: "Drag or resize the box to reposition it. Changes save automatically.",
    id: "/DcUinFMkx",
    description: "Instructions for adjusting a selected screenshot marker",
  },
  markerRepair: {
    defaultMessage:
      "Draw a box around the text, then choose the existing string to repair its marker.",
    id: "jAX89/wEyf",
    description: "Instructions for repairing a missing or unplaced marker",
  },
  repairBox: {
    defaultMessage: "Repair box",
    id: "ckoDE4DXps",
    description: "Button that attaches a drawn box to a previously linked string",
  },
  missingCount: {
    defaultMessage: "{count, plural, one {# marker needs repair} other {# markers need repair}}",
    id: "Mll+cmvwvF",
    description: "Count of screenshot markers the replacement could not relocate",
  },
  replacementTitle: {
    defaultMessage: "Replace image?",
    id: "Nx5YjrPUg7",
    description: "Confirmation title before replacing a screenshot image",
  },
  replacementDescription: {
    defaultMessage:
      "Existing tags are kept. We’ll try to move their markers to the text in the new image and flag any we can’t place.",
    id: "U41frvLe5M",
    description: "Explains marker relocation before replacing an image",
  },
});
