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

export const projectFileSegmentationDialogMessages = defineMessages({
  title: {
    defaultMessage: "Segmentation settings",
    id: "3f/xgt6ktq",
    description: "Dialog title for per-file SRX segmentation settings",
  },
  description: {
    defaultMessage:
      "Split long string values into smaller segments before translation using SRX 2.0 rules. Saving re-imports strings from the latest file version.",
    id: "44KTDhmt0k",
    description: "Intro text for segmentation settings dialog",
  },
  templateHtml: {
    defaultMessage: "HTML",
    id: "C6lJp+tZ7H",
    description: "SRX template option: html",
  },
  templateMarkdown: {
    defaultMessage: "Markdown",
    id: "ePPBSyUp70",
    description: "SRX template option: markdown",
  },
  customXmlParseFailed: {
    defaultMessage:
      "Couldn't read the saved SRX XML. Showing a starter ruleset to review before saving.",
    id: "awH1+UCKJe",
    description: "Banner when stored custom SRX XML fails to parse",
  },
  validationFailed: {
    defaultMessage: "Fix SRX rule errors before saving: {detail}",
    id: "TXP1gdWAFX",
    description: "Toast when custom SRX validation fails on save",
  },
  unsupportedFormat: {
    defaultMessage: "This file format already has its own segments or cannot use SRX.",
    id: "Bdt3AHpUIr",
    description: "Shown when the selected file cannot use custom segmentation",
  },
  save: {
    defaultMessage: "Save",
    id: "0X2jSiOLsN",
    description: "Save segmentation settings button",
  },
  saveSuccess: {
    defaultMessage: "Segmentation settings saved. Re-import started.",
    id: "1bCz3MmLs1",
    description: "Toast after saving segmentation settings",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the segmentation settings.",
    id: "6JMcvD8vJS",
    description: "Toast when segmentation save fails",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the segmentation settings.",
    id: "6+oivdVQXZ",
    description: "Error when segmentation settings fail to load",
  },
  rulesLabel: {
    defaultMessage: "Split strings",
    id: "rrVG1n1GcO",
    description: "Label for how long strings in the file are split into segments",
  },
  off: {
    defaultMessage: "Off",
    id: "wHJyqe8SCG",
    description: "Option of Split strings that keeps every string whole",
  },
  offNote: {
    defaultMessage: "Every string stays whole.",
    id: "VvKSifziJb",
    description: "Explains the option Off of Split strings",
  },
  templateDefault: {
    defaultMessage: "By sentence",
    id: "l8Uucug+v8",
    description: "Option of Split strings with the built-in rules for general prose",
  },
  templateDefaultNote: {
    defaultMessage: "Built-in rules for general prose.",
    id: "AVCYbzbpUr",
    description: "Explains the option By sentence of Split strings",
  },
  templateHtmlNote: {
    defaultMessage: "Built-in rules for text with HTML tags.",
    id: "bFV0ddRosK",
    description: "Explains the option HTML of Split strings",
  },
  templateMarkdownNote: {
    defaultMessage: "Built-in rules for Markdown text.",
    id: "DuttMY/a3D",
    description: "Explains the option Markdown of Split strings",
  },
  custom: {
    defaultMessage: "Custom rules",
    id: "lzqmD81wOS",
    description: "Option of Split strings where people write their own SRX rules",
  },
  customNote: {
    defaultMessage: "Your own SRX 2.0 break rules.",
    id: "OJ3YTYZUXb",
    description: "Explains the option Custom rules of Split strings",
  },
  saveNote: {
    defaultMessage: "Saving imports the file again.",
    id: "VrbEWTrL/r",
    description: "Beside the Save button of the segmentation settings",
  },
});
