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

export const preferencesFormMessages = defineMessages({
  themeLabel: {
    defaultMessage: "Theme",
    id: "gJKmRU7Q7S",
    description: "Color theme preference label",
  },
  themeHelp: {
    defaultMessage: "Choose your preferred color appearance.",
    id: "n8va/zLam6",
    description: "Description of the color theme preference",
  },
  languageHelp: {
    defaultMessage: "The language used in the app.",
    id: "oavHAGRjPq",
    description: "Description of the app language preference",
  },
  languageAndTime: {
    defaultMessage: "Language and time",
    id: "EOwo9RMNri",
    description: "Heading for language and time preferences",
  },
  timezoneHelp: {
    defaultMessage: "Used for personal timestamps and scheduled activity.",
    id: "wD8R7zZXp6",
    description: "Description of the personal time zone preference",
  },
  densityLabel: {
    defaultMessage: "Editor density",
    id: "nS02bPswB8",
    description: "Label for translation editor density",
  },
  densityHelp: {
    defaultMessage: "Control spacing in the translation editor.",
    id: "dg2F/12Kjj",
    description: "Description of translation editor density",
  },
  appearanceTitle: {
    defaultMessage: "Appearance",
    id: "Gpt3eQvF89",
    description: "Section heading for color theme on preferences",
  },
  appearanceDescription: {
    defaultMessage: "Choose a color theme for Hyperlocalise. System follows this device.",
    id: "9tw7nkErCF",
    description: "Helper text under appearance on preferences",
  },
  languageTitle: {
    defaultMessage: "Language",
    id: "YAYH7gCMxP",
    description: "Section heading for UI language on preferences",
  },
  languageDescription: {
    defaultMessage: "Hyperlocalise reloads in the language you pick.",
    id: "dyjW5dGOVQ",
    description: "Helper text under language on preferences",
  },
  timezoneTitle: {
    defaultMessage: "Timezone",
    id: "GHpJcQfhW9",
    description: "Section heading for timezone on preferences",
  },
  timezoneDescription: {
    defaultMessage: "Personal timestamps use this zone. Reports stay on UTC.",
    id: "z83RQwdIIP",
    description: "Helper text under timezone on preferences",
  },
  timezoneLabel: {
    defaultMessage: "Timezone",
    id: "ONnLS/lh3w",
    description: "Accessible label for the timezone combobox",
  },
  timezoneSearch: {
    defaultMessage: "Search timezones",
    id: "Ut3XsOJLWe",
    description: "Placeholder for the timezone search input",
  },
  timezoneEmpty: {
    defaultMessage: "No matching timezones",
    id: "l9FFmk0ReX",
    description: "Empty state when timezone search matches nothing",
  },
  clockTitle: {
    defaultMessage: "Time format",
    id: "zv92q3x9oQ",
    description: "Section heading for 12/24-hour clock on preferences",
  },
  clockDescription: {
    defaultMessage: "How times appear in activity, jobs, and files.",
    id: "R5Rwhb+/lj",
    description: "Helper text under time format on preferences",
  },
  clockLabel: {
    defaultMessage: "Time format",
    id: "wZdtxizdxL",
    description: "Accessible label for the 12/24-hour select",
  },
  clock12: {
    defaultMessage: "12-hour",
    id: "jlI+vPipSu",
    description: "12-hour clock option",
  },
  clock24: {
    defaultMessage: "24-hour",
    id: "/u7ee53S5p",
    description: "24-hour clock option",
  },
  preview: {
    defaultMessage: "Now: {sample}",
    id: "V7Cnf89/eC",
    description: "Live preview of the current time in the selected timezone and clock",
  },
  weekStartLabel: {
    defaultMessage: "First day of the week",
    id: "Wj+YfL6oFN",
    description: "Label for the select of the day that weeks start on",
  },
  weekStartHelp: {
    defaultMessage:
      "Used in calendars. Weeks in Reports start on the day you pick, or on Monday if you leave this on Automatic.",
    id: "/lz9RRbhz2",
    description: "Description of the first day of the week preference",
  },
  weekStartAuto: {
    defaultMessage: "Automatic ({weekday})",
    id: "Vm3bBib/8c",
    description:
      "Option of the first day of the week: the usual day in the app's language, named in brackets",
  },
  editorTitle: {
    defaultMessage: "Editor",
    id: "SLXaUALk3O",
    description: "Section heading for content editor row settings on preferences",
  },
  editorDescription: {
    defaultMessage: "How strings are laid out in the editor grid and panels.",
    id: "x7gQneg1OY",
    description: "Helper text under the editor section on preferences",
  },
  rowSizeLabel: {
    defaultMessage: "Row size",
    id: "Dao1ejQ+vn",
    description: "Label for the editor row size (density) select",
  },
  rowSizeDescription: {
    defaultMessage: "Compact fits about twice as many strings on screen.",
    id: "SYINi/s8fh",
    description: "Helper text under the editor row size select",
  },
  rowSizeComfortable: {
    defaultMessage: "Comfortable",
    id: "GfGPE+1VLU",
    description: "Editor row size option with roomier rows",
  },
  rowSizeCompact: {
    defaultMessage: "Compact",
    id: "l+0Y15nTHj",
    description: "Editor row size option with tighter rows",
  },
  oneLineLabel: {
    defaultMessage: "One line per string",
    id: "HHF3rY6KCN",
    description: "Label for the switch that clips editor rows to one line",
  },
  oneLineDescription: {
    defaultMessage:
      "Long text is cut off with an ellipsis. The selected row always shows it in full.",
    id: "3AEPtv8LF7",
    description: "Helper text under the one line per string switch",
  },
  textSizeLabel: {
    defaultMessage: "Text size in the editor",
    id: "oLe6xSKbAu",
    description: "Label for how large sources and translations are in the translation editor",
  },
  textSizeHelp: {
    defaultMessage: "How large sources, translations and memory matches are.",
    id: "kIi8YO8y1B",
    description: "Description of the text size of the translation editor",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "R57BrBtQO4",
    description: "Status text while appearance preferences are saving",
  },
  loadError: {
    defaultMessage: "Couldn't load the preferences.",
    id: "AXDO6D4N6h",
    description: "Error when appearance preferences fail to load",
  },
});
