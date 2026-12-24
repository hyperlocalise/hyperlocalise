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

export const dictionaryEditDetailsMessages = defineMessages({
  title: {
    defaultMessage: "Edit dictionary details",
    id: "DKj99bjZ0B",
    description: "Title of the dialog that renames a dictionary and edits its description",
  },
  description: {
    defaultMessage:
      "Members see the name and description when they assign this dictionary to a project.",
    id: "sK/qJswbwQ",
    description: "Help text in the edit dictionary details dialog",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "VcSjqH2OCD",
    description: "Label of the dictionary name field",
  },
  namePlaceholder: {
    defaultMessage: "Dictionary name",
    id: "tIUa9K7IOM",
    description: "In the empty name field of a dictionary",
  },
  nameRequired: {
    defaultMessage: "Enter a name.",
    id: "nVAxT2dhAI",
    description: "Error when the dictionary name is empty",
  },
  descriptionLabel: {
    defaultMessage: "Description (optional)",
    id: "uQ520V6ItE",
    description: "Label of the dictionary description field",
  },
  descriptionPlaceholder: {
    defaultMessage: "What the words are for",
    id: "g5gM2f9+HR",
    description: "In the empty description field of a dictionary",
  },
  save: {
    defaultMessage: "Save changes",
    id: "z75EAVBRkc",
    description: "Saves the dictionary name and description",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the dictionary details.",
    id: "W4QqyaG2no",
    description: "Error when saving the dictionary name or description fails",
  },
});
