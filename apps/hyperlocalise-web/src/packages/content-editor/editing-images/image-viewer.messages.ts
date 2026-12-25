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

export const imageViewerMessages = defineMessages({
  emptyTarget: {
    id: "c7KonZLTYP",
    defaultMessage: "No localised image yet",
    description: "Empty localised image preview",
  },
  layers: {
    id: "760ijsB7PC",
    defaultMessage: "Text layers",
    description: "Image viewer: layers",
  },
  extract: {
    id: "nQ/cabfGiF",
    defaultMessage: "Extract text",
    description: "Image viewer: extract",
  },
  extracting: {
    id: "anai4NKpx3",
    defaultMessage: "Extracting text…",
    description: "Image viewer: extracting",
  },
  save: {
    id: "WYgLOUJFzG",
    defaultMessage: "Save layers",
    description: "Image viewer: save",
  },
  saving: {
    id: "kY6WTj458b",
    defaultMessage: "Saving layers…",
    description: "Image viewer: saving",
  },
  saved: {
    id: "QvT2rHSxpM",
    defaultMessage: "Layers saved",
    description: "Image viewer: saved",
  },
  unsaved: {
    id: "vB9oObJ76R",
    defaultMessage: "Your text-layer edits will be saved before localising the image.",
    description: "Image viewer: unsaved",
  },
  empty: {
    id: "OrpMTG5mZS",
    defaultMessage: "No text detected in this image.",
    description: "Image viewer: empty",
  },
  intro: {
    id: "4+iGyn4eZY",
    defaultMessage: "Extract text to refine the translation in your image.",
    description: "Image viewer: intro",
  },
  external: {
    id: "p8MuEb8/sX",
    defaultMessage: "Text extraction is available for images stored in this project.",
    description: "Image viewer: external",
  },
  loadError: {
    id: "mypN2jqKIN",
    defaultMessage: "Couldn't load text layers. Try again.",
    description: "Image viewer: loadError",
  },
  extractError: {
    id: "gsLEePLIAj",
    defaultMessage: "Couldn't extract text. Try again.",
    description: "Image viewer: extractError",
  },
  saveError: {
    id: "hknA2sYp6o",
    defaultMessage: "Couldn't save text layers. Your edits are still here.",
    description: "Image viewer: saveError",
  },
  conflict: {
    id: "/4UJ9goNda",
    defaultMessage: "The image or text layers changed. Reload layers before saving.",
    description: "Image viewer: conflict",
  },
  reload: {
    id: "O7B5and18u",
    defaultMessage: "Reload layers",
    description: "Image viewer: reload",
  },
  retry: {
    id: "MultLui5z7",
    defaultMessage: "Try again",
    description: "Image viewer: retry",
  },
  sourceText: {
    id: "olXGYHoMbg",
    defaultMessage: "Source text",
    description: "Image viewer: sourceText",
  },
  replacement: {
    id: "+iVUoB8aZ/",
    defaultMessage: "Exact replacement ({locale})",
    description: "Image viewer: replacement",
  },
  instructions: {
    id: "h16iXXpfNT",
    defaultMessage: "Layer instructions ({locale})",
    description: "Image viewer: instructions",
  },
  replacementHint: {
    id: "2oKQYYsRpg",
    defaultMessage: "Leave empty to adapt the text automatically",
    description: "Image viewer: replacementHint",
  },
  instructionsHint: {
    id: "sedqGJj8OE",
    defaultMessage: "For example: keep the brand name in English",
    description: "Image viewer: instructionsHint",
  },
  select: {
    id: "8o/8VWL1QB",
    defaultMessage: "Select text layer {index}",
    description: "Image viewer: select",
  },
  region: {
    id: "no/lSfBlo9",
    defaultMessage: "Layer {index}",
    description: "Image viewer: region",
  },
  noSelection: {
    id: "iDTT0c9xDP",
    defaultMessage: "Select a text region to review its wording.",
    description: "Image viewer: noSelection",
  },
  wipe: {
    id: "cm/W8QZ3Xu",
    defaultMessage: "Overlay comparison",
    description: "Image viewer: wipe",
  },
  wipePosition: {
    id: "QnUQx0BXKS",
    defaultMessage: "Original and localised image divider",
    description: "Image viewer: wipePosition",
  },
  zoom: { id: "ALGNLtky0A", defaultMessage: "Image zoom", description: "Image viewer: zoom" },
  fit: { id: "Bqk3bamIsK", defaultMessage: "Fit", description: "Image viewer: fit" },
  original: {
    id: "fmu4X2/dDf",
    defaultMessage: "Original \u00b7 {locale}",
    description: "Image viewer: original",
  },
  translated: {
    id: "5SlpWPp/9C",
    defaultMessage: "Localised \u00b7 {locale}",
    description: "Image viewer: translated",
  },
  noTarget: {
    id: "ZnePSPl942",
    defaultMessage:
      "Localise this image or upload a localised version to compare it with the original.",
    description: "Image viewer: noTarget",
  },
  imageError: {
    id: "UodKXEmYnk",
    defaultMessage: "Couldn't load this image.",
    description: "Image viewer: imageError",
  },
  showLayers: {
    id: "0PkHdvb57G",
    defaultMessage: "Show text regions",
    description: "Image viewer: showLayers",
  },
  hideLayers: {
    id: "PoGhgzaxt/",
    defaultMessage: "Hide text regions",
    description: "Image viewer: hideLayers",
  },
  inferred: {
    id: "cn+TtDgCl5",
    defaultMessage: "Detected regions are approximate. Review the text before generating.",
    description: "Image viewer: inferred",
  },
  viewMode: {
    id: "yoyYY9+ov8",
    defaultMessage: "Image view",
    description: "Image viewer: accessible label for the group that switches between views",
  },
  sideBySideView: {
    id: "5Oy8VIf/qh",
    defaultMessage: "Side by side",
    description: "Image viewer: shows the original and the localised image next to each other",
  },
  sourceView: {
    id: "5nMGAs/8dj",
    defaultMessage: "Original",
    description: "Image viewer: sourceView",
  },
  targetView: {
    id: "A+saX6e160",
    defaultMessage: "Localised",
    description: "Image viewer: targetView",
  },
  differentSizes: {
    id: "qmb/TOVO4K",
    defaultMessage: "Images have different proportions. Use the original pane to compare them.",
    description: "Image viewer: differentSizes",
  },
  upload: {
    id: "9ucJULG+7s",
    defaultMessage: "Upload localised image",
    description: "Image viewer: upload",
  },
  sourceAlt: {
    id: "HkZJ6qtPKE",
    defaultMessage: "Original image",
    description: "Image viewer: sourceAlt",
  },
  targetAlt: {
    id: "kVGz9stAFw",
    defaultMessage: "Localised image",
    description: "Image viewer: targetAlt",
  },
  comparisonAlt: {
    id: "lfBcHAAQiY",
    defaultMessage: "Original and localised image comparison",
    description: "Image viewer: comparisonAlt",
  },
  previewOutdated: {
    id: "4z9+RgG2Ms",
    defaultMessage:
      "Text layers have changed. Regenerate the image to apply them before approving.",
    description: "Image viewer: previewOutdated",
  },
  dividerValue: {
    id: "Qn80+iLAtK",
    defaultMessage: "{value}% original image",
    description: "Image viewer: dividerValue",
  },
  askToChange: {
    id: "dyisFV+0t4",
    defaultMessage: "Ask an admin or localization manager for access to change this image.",
    description:
      "Follows 'View only.' above the text found in an image, for people who can't change it",
  },
  dividerHint: {
    id: "jYMeyODyPY",
    defaultMessage: "Drag the divider to compare. Use arrow keys when focused.",
    description: "Image viewer: dividerHint",
  },
});
