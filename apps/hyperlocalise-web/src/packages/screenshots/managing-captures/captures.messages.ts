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

export const capturesMessages = defineMessages({
  failureTitle: {
    defaultMessage: "Last upload was refused",
    id: "II8B35+73C",
    description:
      "Heading of the validation problems of a refused bundle; the previous revision stays live",
  },
  failureKeepsPrevious: {
    defaultMessage: "Reviewers still see revision {revision}.",
    id: "vCBirm7FEU",
    description: "Shown under a refused upload when an earlier revision still works",
  },
  moreProblems: {
    defaultMessage: "{count, plural, one {and # more problem} other {and # more problems}}",
    id: "MX8/28w4+N",
    description: "Shown after the first problems of a refused bundle",
  },
  deleteTitle: {
    defaultMessage: "Delete {name}?",
    id: "p6PJNwej6Q",
    description: "Title of the dialog that confirms deleting a capture",
  },
  deleteDescription: {
    defaultMessage:
      "The preview at {viewport} goes with every revision of it, and reviewers no longer see it.",
    id: "YLhUsGzJsE",
    description: "Body of the dialog that confirms deleting a capture",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "qz9XeGmw0N",
    description: "Cancel button",
  },
  deleteWarning: {
    defaultMessage:
      "You can't undo this. A new upload or CI run can add the preview again, without its old revisions.",
    id: "ph3iq9emuH",
    description: "Warning in the question before deleting a capture",
  },
  deleteConfirm: {
    defaultMessage: "Delete preview",
    id: "tk56LOo/B8",
    description: "Button that confirms deleting a capture",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the preview.",
    id: "NuwFW5/mPN",
    description: "Toast when deleting a capture fails",
  },
  errorTooLarge: {
    defaultMessage: "The file is larger than 25 MB.",
    id: "T/UC4cFwmH",
    description: "Error of a preview upload that is too large",
  },
  errorNotBundle: {
    defaultMessage: "This is not a preview bundle. Upload a .hlpreview.zip with a manifest.json.",
    id: "osCH/YffVW",
    description: "Error of a preview upload that is not a zip with a manifest",
  },
  errorManifestInvalid: {
    // oxlint-disable-next-line hyperlocalise/one-name -- The field in the file is called locale.
    defaultMessage: "manifest.json is missing a screen, locale, viewport or nodes.",
    id: "WrBvkwJkEo",
    description: "Error of a preview upload whose manifest cannot be read",
  },
  errorMismatch: {
    defaultMessage:
      "This bundle shows a different screen, viewport, variant or language. Replace only with a capture of the same one.",
    id: "wcMoUH+Tn/",
    description: "Error when replacing a capture with a bundle of another screen",
  },
  errorInvalid: {
    defaultMessage: "The bundle was refused. The previous revision stays live.",
    id: "tCXzLAE5UP",
    description: "Error of a preview upload that failed validation",
  },
  errorVideoTooLarge: {
    defaultMessage: "The video is larger than 200 MB. Trim it or lower its quality.",
    id: "MhsYOeNcSI",
    description: "Error of a video upload that is too large",
  },
  errorVideoUnreadable: {
    defaultMessage: "Your browser can't play this video. Export it as an MP4 with H.264.",
    id: "DVpmnKJ/Mk",
    description: "Error of a video upload the browser cannot open",
  },
  errorVideoSizeMismatch: {
    defaultMessage:
      "This video has another picture size than the one it replaces. Upload it as a new video instead.",
    id: "623fvNNfGs",
    description: "Error when replacing a video capture with a recording of another size",
  },
  errorVideoInvalid: {
    defaultMessage: "The video was refused. The previous revision stays live.",
    id: "fBAKuXa/2b",
    description: "Error of a video upload that failed validation",
  },
  errorNoSourceLocale: {
    defaultMessage: "The project is still loading. Try again.",
    id: "5XzCKYGljw",
    description: "Error of a video upload started before the project's source language was loaded",
  },
  errorGeneric: {
    defaultMessage: "Upload failed. Try again.",
    id: "upkeGd6OWl",
    description: "Generic error of a preview upload",
  },
  bindingsTitle: {
    defaultMessage: "Strings in {name}",
    id: "ZcqRppjaVI",
    description: "Title of the dialog that lists the strings bound to a capture's nodes",
  },
  bindingsDescription: {
    defaultMessage:
      "Each marked element in the preview shows one string. Bind the ones the upload couldn't match, so reviewers see their translation in place.",
    id: "qee58sup3D",
    description: "Description of the capture bindings dialog",
  },
  bindingsReadOnly: {
    defaultMessage: "Ask an admin or localization manager to change the strings.",
    id: "uof+SXYJbU",
    description:
      "Follows 'View only.' in the capture bindings dialog, for people who cannot change bindings",
  },
  bindingsCount: {
    defaultMessage: "{bound} of {count} bound",
    id: "48WLeTEWqx",
    description: "How many texts of a design or page capture are bound to a string",
  },
  bindingsInherited: {
    defaultMessage: "This preview belongs to main. Switch to main to change its strings.",
    id: "sYwu+tIoJM",
    description:
      "Notice in the capture bindings dialog for a main capture listed on a version branch",
  },
  bindingsLoadFailed: {
    defaultMessage: "Couldn't load the strings of this preview.",
    id: "zGomXh++Jz",
    description: "Shown when a capture's bindings fail to load",
  },
  bindingsEmpty: {
    defaultMessage: "This preview marks no strings.",
    id: "0f6AKL7wkb",
    description: "Shown when a capture's manifest has no nodes",
  },
  statusBound: {
    defaultMessage: "Bound",
    id: "4SG+NWbwcq",
    description: "Status of a node bound to a string",
  },
  statusUnbound: {
    defaultMessage: "Not bound",
    id: "BoQH0IMhOs",
    description: "Status of a node one string could match",
  },
  statusAmbiguous: {
    defaultMessage: "Several matches",
    id: "mLMkRdosUZ",
    description: "Status of a node whose key exists in several files",
  },
  statusNotFound: {
    defaultMessage: "Not found",
    id: "VLZsX9voJ1",
    description: "Status of a node whose key no string has on the branch",
  },
  notFoundHelp: {
    defaultMessage:
      "No string with this key on {branch}. Sync the source file or search for the right string.",
    id: "5qrjgFTzrX",
    description: "Help for a node whose key no string has",
  },
  ambiguousHelp: {
    defaultMessage: "This key is in several files. Choose the string this element shows.",
    id: "K+5HvgfoC6",
    description: "Help for a node whose key is in several files",
  },
  unboundHelp: {
    defaultMessage: "One string has this key. Bind it to confirm.",
    id: "PV5gDW5QYf",
    description: "Help for a node one string could match",
  },
  bind: {
    defaultMessage: "Bind",
    id: "VboIBLV20Z",
    description: "Button that binds a node to a string",
  },
  unbind: {
    defaultMessage: "Remove",
    id: "gV947rQT7H",
    description: "Button that removes a node's binding",
  },
  searchStrings: {
    defaultMessage: "Search strings by key or text",
    id: "c33v28Io+6",
    description: "Placeholder of the string search in the capture bindings dialog",
  },
  noStringsFound: {
    defaultMessage: "No strings found.",
    id: "JyOMxSoArv",
    description: "Shown when the string search in the capture bindings dialog finds nothing",
  },
  bindFailed: {
    defaultMessage: "Couldn't change the string. Try again.",
    id: "KWEoFJZcN5",
    description: "Toast when binding a node fails",
  },
  close: {
    defaultMessage: "Close",
    id: "XH6Bm/qDtb",
    description: "Button that closes the capture bindings dialog",
  },
  replaceTitle: {
    defaultMessage: "Replace {name}",
    id: "XoA8qPZhMX",
    description: "Title of the dialog that uploads a new version of an HTML preview or video",
  },
  replaceDescription: {
    defaultMessage: "The current version shows until the new one is ready.",
    id: "Lm3tI0eK54",
    description: "In the dialog that uploads a new version of an HTML preview or video",
  },
  replaceHtmlDrop: {
    defaultMessage: "Drop an HTML preview",
    id: "mkCbU0nojC",
    description: "Title of the drop area for a new version of an HTML preview",
  },
  replaceHtmlHint: {
    defaultMessage: ".hlpreview.zip up to 25 MB, for the same screen, size, theme and language.",
    id: "ROPi9+ytjk",
    description: "Hint under the drop area for a new version of an HTML preview",
  },
  replaceVideoDrop: {
    defaultMessage: "Drop a video",
    id: "PmS7HqU5Rx",
    description: "Title of the drop area for a new version of a video",
  },
  replaceVideoHint: {
    defaultMessage: "MP4 up to 200 MB, as large as the one it replaces.",
    id: "RrPjVbM8jO",
    description: "Hint under the drop area for a new version of a video",
  },
});
