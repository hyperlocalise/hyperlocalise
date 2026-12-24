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

export const tmSettingsPageMessages = defineMessages({
  back: {
    defaultMessage: "Back to memory",
    id: "QgL1ux49kU",
    description: "Link from the settings of a translation memory to the memory",
  },
  title: {
    defaultMessage: "Memory settings",
    id: "e54A3bDuV0",
    description: "Heading of the page with the settings of one translation memory",
  },
  loading: {
    defaultMessage: "Loading memory settings",
    id: "qqku0zdnxH",
    description: "Screen reader label while the settings of a translation memory load",
  },
  loadFailedTitle: {
    defaultMessage: "Couldn't load the memory settings",
    id: "8psolvs+9x",
    description: "Heading shown when the settings of a translation memory did not load",
  },
  readOnlyTitle: {
    defaultMessage: "You can't change this memory's settings",
    id: "Y2NHofB4Sb",
    description: "Heading for a person who may not edit a translation memory",
  },
  readOnlyDescription: {
    defaultMessage:
      "Only workspace admins and localization managers can, and only for memories kept in Hyperlocalise.",
    id: "3jx37eSZPx",
    description: "Explains who can change the settings of a translation memory",
  },
  fallbackTitle: {
    defaultMessage: "Locale fallback",
    id: "r9bX0gLxAh",
    description: "Heading of the rules that borrow matches from a related language",
  },
  fallbackDescription: {
    defaultMessage:
      "In the editor, borrow matches from a closely related locale when the string's own locale has none.",
    id: "RtWkjC9Cpw",
    description: "Explains the rules that borrow matches from a related language",
  },
  fallbackEmpty: {
    defaultMessage: "No rules yet. A string without a match in its own locale gets no suggestion.",
    id: "/4/LG19YCO",
    description: "Shown when a translation memory has no fallback rules",
  },
  fallbackLocales: {
    defaultMessage: "When there is no match in",
    id: "kE1Q/iNiAT",
    description:
      "Label of the picker for the languages a fallback rule helps, followed by the field labelled Use matches from",
  },
  fallbackSearch: {
    defaultMessage: "Add a locale",
    id: "clp2ZHVxQ/",
    description: "Placeholder of the search for the languages a fallback rule helps",
  },
  fallbackNoLocale: {
    defaultMessage: "No locale found",
    id: "YjkBkBHb9U",
    description: "Shown when no language fits the search in a fallback rule",
  },
  fallbackRemoveLocale: {
    defaultMessage: "Remove {language}",
    id: "RdDSSDJt+Q",
    description: "Button that takes a language out of a fallback rule",
  },
  fallbackSource: {
    defaultMessage: "Use matches from",
    id: "AkcRSrxCVy",
    description: "Label of the picker for the language a fallback rule borrows matches from",
  },
  fallbackEnabled: {
    defaultMessage: "On",
    id: "tj6mRH4lYt",
    description: "Checkbox that turns one fallback rule of a translation memory on",
  },
  fallbackRemove: {
    defaultMessage: "Remove rule",
    id: "W9UCBkoJNF",
    description: "Button that deletes a fallback rule",
  },
  fallbackAdd: {
    defaultMessage: "Add fallback rule",
    id: "Wkn4Dykdcf",
    description: "Button that adds a rule to borrow matches from a related language",
  },
  fallbackIncomplete: {
    defaultMessage: "Choose at least one locale, and one to use matches from.",
    id: "PtsUE5ee4m",
    description: "Error on a fallback rule with a language missing",
  },
  fallbackSame: {
    defaultMessage: "A locale can't borrow from itself.",
    id: "MoyifY6tDb",
    description: "Error on a fallback rule that uses the same language on both sides",
  },
  fallbackDuplicate: {
    defaultMessage: "Another rule already covers one of these locales.",
    id: "ryc5KrXMCg",
    description: "Error on a fallback rule whose language is in another rule too",
  },
  suggestionsTitle: {
    defaultMessage: "Suggestions",
    id: "ZTjvGC9B7G",
    description: "Heading of the settings for the matches translators see",
  },
  suggestionsDescription: {
    defaultMessage:
      "Control which matches translators see in the editor. Pre-translation and reports don't use these settings.",
    id: "0V0gp6a/Sp",
    description: "Explains the settings for the matches translators see",
  },
  minScore: {
    defaultMessage: "Minimum match to suggest",
    id: "v/kCG16KcI",
    description: "Label of the lowest match score that the editor suggests, in percent",
  },
  minScoreEffect: {
    defaultMessage: "The editor hides matches from this memory that score under {score}%.",
    id: "ty8GKA8JS0",
    description: "Says what the minimum match score does; {score} is a number such as 75",
  },
  minScoreError: {
    defaultMessage: "Enter a whole number from {min} to {max}.",
    id: "vcGZKbeWXC",
    description: "Error under a number field with a value outside its range",
  },
  draftPenalty: {
    defaultMessage: "Penalty for drafts",
    id: "hX1j6DF5Pa",
    description:
      "Label of the points taken off the match score of memory entries that nobody approved yet, in percent",
  },
  draftNoPenalty: {
    defaultMessage: "Drafts score the same as approved entries.",
    id: "m+6IaFOJf5",
    description: "Says what a penalty of 0 for drafts does",
  },
  draftPenaltyEffect: {
    defaultMessage:
      "A draft with exactly the same text scores {score}%, so approved entries are suggested first.",
    id: "LW5gpLZgDT",
    description: "Says what the penalty for drafts does; {score} is a number such as 95",
  },
  draftNeverSuggested: {
    defaultMessage:
      "Drafts score {score}% at most. That is under your minimum, so they are never suggested.",
    id: "ExUVLAz+ZB",
    description:
      "Says that the penalty for drafts and the minimum match together hide every draft; {score} is a number such as 70",
  },
  percent: {
    defaultMessage: "%",
    id: "ZNkM0OiBCA",
    description: "Percent sign after a number field",
  },
  keepTitle: {
    defaultMessage: "Keep it up to date",
    id: "npEvOvtUhf",
    description: "Heading of the settings for how a translation memory grows",
  },
  keepDescription: {
    defaultMessage: "Grow this memory as your team works.",
    id: "uJ6G3FguwY",
    description: "Explains the settings for how a translation memory grows",
  },
  autoAdd: {
    defaultMessage: "Add translations from projects automatically",
    id: "chxZjUMVFc",
    description:
      "Checkbox that lets projects save their translations to the translation memory by themselves",
  },
  autoAddDescription: {
    defaultMessage:
      "Projects that use this as their Working memory save drafts and approved translations to it. Projects that use it as a Master memory with automatic promotion add approved ones. When this is off, people can still add, import and promote entries.",
    id: "egiz3CEpIC",
    description: "Explains which projects add their translations to the translation memory",
  },
  appliesToNew: {
    defaultMessage: "Changes apply to new suggestions only. Saved entries stay as they are.",
    id: "aYFMDRIbUP",
    description: "Note beside the button that saves the settings of a translation memory",
  },
  save: {
    defaultMessage: "Save settings",
    id: "99pVL20xtr",
    description: "Button that saves the settings of a translation memory",
  },
  saved: {
    defaultMessage: "Memory settings saved",
    id: "kPFJCDdZhE",
    description: "Notice after the settings of a translation memory were saved",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the memory settings. Try again.",
    id: "gB/Yv4gt1F",
    description: "Notice when the settings of a translation memory were not saved",
  },
});
