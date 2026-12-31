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

export const contentEditorViewTitleMessages = defineMessages({
  files: {
    defaultMessage: "Files",
    id: "1PZ8kKYw1E",
    description: "Name of the content editor panel that lists the project's files",
  },
  referenceFiles: {
    defaultMessage: "Reference files",
    id: "Ow/TZc3YXm",
    description:
      "Name of the content editor panel with the files a manager gives the people doing a job to read, such as a brief",
  },
  strings: {
    defaultMessage: "Strings",
    id: "eUiqN+vJuY",
    description: "Name of the content editor panel that lists the strings in the open file",
  },
  segment: {
    defaultMessage: "Edit string",
    id: "AtVVawoDIe",
    description:
      "Name of the content editor panel that edits one string at a time in a large box, beside the file preview",
  },
  grid: {
    defaultMessage: "Grid",
    id: "IRVh+Nb0Do",
    description: "Name of the content editor panel that shows source and translation side by side",
  },
  multilingual: {
    defaultMessage: "All languages",
    id: "Mags6I1jjM",
    description: "Name of the content editor panel that shows every language of a string at once",
  },
  filePreview: {
    defaultMessage: "File preview",
    id: "mO9785Ohc4",
    description: "Name of the content editor panel that previews the translated file",
  },
  tm: {
    defaultMessage: "TM",
    id: "EkyrL1NGP7",
    description: "Name of the content editor panel with translation memory matches",
  },
  context: {
    defaultMessage: "Context",
    id: "UiJmJvJUYs",
    description: "Name of the content editor panel with the file context written for the project",
  },
  key: {
    defaultMessage: "Key details",
    id: "1fXpahfpRB",
    description: "Name of the content editor panel with the string key's tags and design link",
  },
  visual: {
    defaultMessage: "Screenshots",
    id: "vfjgphTqXI",
    description: "Name of the content editor panel with screenshots of where the string appears",
  },
  source: {
    defaultMessage: "Source text",
    id: "5zpq/glDm+",
    description: "Name of the content editor panel that edits the string's source text",
  },
  agent: {
    defaultMessage: "Code context",
    id: "UgDNG98r4F",
    description:
      "Name of the content editor panel with what a repository lookup found about the string",
  },
  qa: {
    defaultMessage: "QA checks",
    id: "OG7tuiP21U",
    description: "Name of the content editor panel listing format and QA checks on the string",
  },
  comments: {
    defaultMessage: "Comments",
    id: "IKRvRUuLl3",
    description: "Name of the content editor panel listing comments on the string",
  },
  glossary: {
    defaultMessage: "Glossary",
    id: "MGURUyiulz",
    description: "Name of the content editor panel listing glossary terms found in the string",
  },
  queries: {
    defaultMessage: "Queries",
    id: "EgHY1vc5vr",
    description: "Name of the content editor panel listing the queries about the string",
  },
  guideline: {
    defaultMessage: "Guideline",
    id: "X+hYL/vYrv",
    description: "Name of the content editor panel with the project's guidelines and style guide",
  },
  howTranslated: {
    defaultMessage: "How it was translated",
    id: "Hotkm/eKBa",
    description:
      "Name of the content editor panel that says who or what wrote the open string's translation, and the terms, matches and context AI used",
  },
  styleGuide: {
    defaultMessage: "Style guide",
    id: "0zsSGqCSLu",
    description: "Name of the content editor panel with the project's style guide",
  },
  unicode: {
    defaultMessage: "Unicode",
    id: "KOtZJqOKGj",
    description: "Name of the content editor panel for inserting special characters",
  },
  activity: {
    defaultMessage: "Activity",
    id: "G9Z9Mzv+BN",
    description: "Name of the content editor panel with the string's history",
  },
});

export const contentEditorViewUnavailableMessages = defineMessages({
  title: {
    defaultMessage: "Not available for this file",
    id: "0z1+HeNyrg",
    description: "Shown in a content editor panel that does not apply to the open file",
  },
  description: {
    defaultMessage: "{panel} doesn't apply to this kind of file. Open another file to use it.",
    id: "GiIA1QJeQR",
    description:
      "Explains why a content editor panel is empty. {panel} is the panel's name, such as Character limit",
  },
});
