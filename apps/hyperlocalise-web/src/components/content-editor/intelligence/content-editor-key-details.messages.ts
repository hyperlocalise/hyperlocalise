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

export const contentEditorKeyDetailsMessages = defineMessages({
  sectionTitle: {
    defaultMessage: "Details",
    id: "ZTpZqdYE6W",
    description: "Title of the context panel section that holds a string's tags and design link",
  },
  propertiesTitle: {
    defaultMessage: "Properties",
    id: "C/tVG5OKt8",
    description:
      "Heading above a string's tags, design link and character limit in the context panel",
  },
  tagsLabel: {
    defaultMessage: "Tags",
    id: "8vCpYHi50M",
    description: "Label before the tags of a string in the content editor's context panel",
  },
  filterByTag: {
    defaultMessage: "Show strings tagged {tag}",
    id: "hvyRj/XXHi",
    description:
      "Accessible label of a tag in the context panel; clicking it filters the list by that tag",
  },
  removeTag: {
    defaultMessage: "Remove tag {tag}",
    id: "bNrLsIXQVf",
    description: "Accessible label of the button that removes one tag from the string",
  },
  addTagLabel: {
    defaultMessage: "Add tags",
    id: "41dxtjvcHt",
    description: "Accessible label of the field for adding tags to the string",
  },
  addTagPlaceholder: {
    defaultMessage: "tag-name",
    id: "E7OAFUiyvH",
    description:
      "Placeholder in the small inline field for adding a tag; shows the tag format (lowercase words joined by hyphens)",
  },
  addTag: {
    defaultMessage: "Add tag",
    id: "9tfsljQ2zK",
    description: "Button that adds the typed tags to the string",
  },
  invalidTag: {
    defaultMessage: "Use up to 64 letters, digits, _ or -.",
    id: "X1XCUAJR1h",
    description: "Error when a typed tag breaks the tag rule",
  },
  tagsFailed: {
    defaultMessage: "The tags could not be saved.",
    id: "qS9mjfnHgT",
    description: "Error when saving a string's tags fails",
  },
  limitLabel: {
    defaultMessage: "Limit",
    id: "RrrnLj1dYn",
    description: "Label of the row that holds the string's character limit",
  },
  designLabel: {
    defaultMessage: "Design",
    id: "Gz2HjKPjOu",
    description:
      "Label of the row that holds the link to the design (such as a Figma frame) where the string appears",
  },
  openDesign: {
    defaultMessage: "Open design {name}",
    id: "KvSUf5nrEM",
    description:
      "Accessible label of the link to the string's design; {name} is the Figma file name or the site's address",
  },
  addDesignUrl: {
    defaultMessage: "Add design link",
    id: "pcgqyhORzm",
    description: "Button that opens the field for linking the string to its design",
  },
  editDesignUrl: {
    defaultMessage: "Edit link",
    id: "8rJlIWqu54",
    description: "Button that opens the field for changing the string's design link",
  },
  designUrlLabel: {
    defaultMessage: "Design link",
    id: "LVqkVOBqQp",
    description: "Label of the field for the address of the design where the string appears",
  },
  designUrlHint: {
    defaultMessage: "Enter to save, Esc to cancel. Clear the field to remove the link.",
    id: "wxrd+6kWsW",
    description: "Keyboard hint under the inline field for the string's design link",
  },
  invalidDesignUrl: {
    defaultMessage: "Use an address starting with https:// or http://.",
    id: "zEEmo95qSa",
    description: "Error when a design link is not an http or https address",
  },
  designUrlFailed: {
    defaultMessage: "The design link could not be saved.",
    id: "3Fpuv4kRYl",
    description: "Error when saving a string's design link fails",
  },
  removeDesignUrl: {
    defaultMessage: "Remove link",
    id: "T8HLBLj6ph",
    description: "Button that clears the string's design link",
  },
  locationLabel: {
    defaultMessage: "Location",
    id: "V8e3oUfMyb",
    description: "Label of the row that says which screen or page a string appears on",
  },
  componentLabel: {
    defaultMessage: "Component",
    id: "4tI5nbgQZu",
    description: "Label of the row that names the code component a string appears in",
  },
  fileLabel: {
    defaultMessage: "File",
    id: "+rWV8tBWeo",
    description: "Label of the row that holds the path of the code file a string appears in",
  },
  copyFilePath: {
    defaultMessage: "Copy path",
    id: "i9AXt26Xuu",
    description: "Copies the full path of the code file a string appears in",
  },
  undo: {
    defaultMessage: "Undo",
    id: "yha2vdzc5o",
    description: "Toast action that puts back a string detail that was just removed",
  },
  undoFailed: {
    defaultMessage: "Could not put it back.",
    id: "aLkHf7EPUJ",
    description: "Error when undoing the removal of a string detail failed",
  },
  tagRemoved: {
    defaultMessage: "Tag removed.",
    id: "LxYgrzvB+f",
    description: "Toast after removing a tag from a string",
  },
  designUrlRemoved: {
    defaultMessage: "Design link removed.",
    id: "2Ox1qtpxdn",
    description: "Toast after removing a string's design link",
  },
  contextRemoved: {
    defaultMessage: "Context removed.",
    id: "7YaYNoaIOB",
    description: "Toast after removing the note that tells translators where a string is used",
  },
  askQuestion: {
    defaultMessage: "Ask a question",
    id: "aTrI4Uqq3o",
    description:
      "Button for a string without any context. Opens the New query dialog to ask the team how the string is used",
  },
  openQueries: {
    defaultMessage: "{openCount, plural, one {# open query} other {# open queries}}",
    id: "g7E8I5uWIb",
    description:
      "Button for a string without any context that people already asked about. Opens the list of its queries",
  },
  removeLimit: {
    defaultMessage: "Remove limit",
    id: "9X1i4ss+Uf",
    description: "Button that removes the string's character limit",
  },
  limitRemoved: {
    defaultMessage: "Limit removed.",
    id: "ckV00vEXPT",
    description: "Toast after removing a string's character limit",
  },
});
