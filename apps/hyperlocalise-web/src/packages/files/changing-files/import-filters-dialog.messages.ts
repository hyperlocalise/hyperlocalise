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

export const importFiltersDialogMessages = defineMessages({
  title: {
    defaultMessage: "Import filters",
    id: "+uLF/HX2Vk",
    description: "Title of the per-file import filter dialog",
  },
  description: {
    defaultMessage: "Choose which strings this file imports.",
    id: "OaIFsZDS3A",
    description: "Description of the per-file import filter dialog",
  },
  unsupported: {
    defaultMessage: "This file type has no extra import filters.",
    id: "i3xNDFJAo9",
    description: "Shown when the selected file cannot use import filters",
  },
  htmlExcludedLabel: {
    defaultMessage: "Skip tags",
    id: "yl3CsDf1Uj",
    description: "Label for extra HTML tags to exclude from import",
  },
  htmlExcludedHint: {
    defaultMessage: "One tag per line. The tags head, script, style and pre are always skipped.",
    id: "t93ukQsgLj",
    description: "Hint for HTML excluded tag names",
  },
  htmlExcludedPlaceholder: {
    defaultMessage: "nav\nfooter",
    id: "vxWXD/yiTP",
    description: "Placeholder for HTML excluded tag names",
  },
  htmlExcludedAttributesLabel: {
    defaultMessage: "Skip attributes",
    id: "IBvmP/h+zY",
    description: "Label for HTML attribute names to exclude from import",
  },
  htmlExcludedAttributesHint: {
    defaultMessage: "One attribute per line.",
    id: "XrfKcBa1xU",
    description: "Hint for HTML excluded attribute names",
  },
  htmlExcludedAttributesPlaceholder: {
    defaultMessage: "alt\ntitle",
    id: "F/eQxiI9BM",
    description: "Placeholder for HTML excluded attribute names",
  },
  htmlMetaNamesLabel: {
    defaultMessage: "More meta tags",
    id: "1buua2n4EK",
    description: "Label for extra HTML meta tag names whose content is translated",
  },
  htmlMetaNamesHint: {
    defaultMessage:
      "One name or property per line, to translate as well. Descriptions, email subjects, and Open Graph and Twitter titles are always translated.",
    id: "sQzsjadK5H",
    description: "Hint for extra HTML meta tag names whose content is translated",
  },
  htmlMetaNamesPlaceholder: {
    defaultMessage: "preheader\nog:site_name",
    id: "X8+ugFMs80",
    description: "Placeholder for extra HTML meta tag names",
  },
  icuSubfilterLabel: {
    defaultMessage: "ICU messages",
    id: "f2iTGYwSwZ",
    description: "Label for treating matching strings as ICU MessageFormat",
  },
  icuSubfilterHint: {
    defaultMessage: "Check strings with ICU arguments as ICU",
    id: "RaPdVjfKVl",
    description: "Checkbox: strings that contain ICU arguments are validated as ICU MessageFormat",
  },
  htmlSubfilterLabel: {
    defaultMessage: "HTML in strings",
    id: "zaBPlUHGmG",
    description: "Label for treating matching JSON strings as HTML",
  },
  htmlSubfilterHint: {
    defaultMessage: "Check strings with HTML tags as HTML",
    id: "viROjQ/lV1",
    description: "Checkbox: JSON strings that contain HTML tags are validated as HTML",
  },
  keyPathsLabel: {
    defaultMessage: "Import only",
    id: "I64lUqBsJR",
    description: "Label for JSON key paths to import",
  },
  keyPathsHint: {
    defaultMessage:
      "One key path per line. * stands for one part and ** for all that follow. Leave it empty to import every string.",
    id: "Tv/51e0dkp",
    description: "Hint for JSON include key paths",
  },
  keyPathsPlaceholder: {
    defaultMessage: "messages.*\n*.text",
    id: "o4talEzW4n",
    description: "Placeholder for JSON include key paths",
  },
  excludeKeyPathsLabel: {
    defaultMessage: "Skip keys",
    id: "cn2B8OISt9",
    description: "Label for JSON key paths to skip",
  },
  contextFieldsLabel: {
    defaultMessage: "Context from",
    id: "VaFvu45LCz",
    description:
      "Label for JSON fields, next to a string, that are copied as context for translators",
  },
  contextFieldsHint: {
    defaultMessage:
      "One field per line, from the same object as the string. These fields are not imported as strings.",
    id: "+gJX1fnXki",
    description: "Hint for JSON sibling context fields",
  },
  contextFieldsPlaceholder: {
    defaultMessage: "description\ncontext",
    id: "7JjWKwlwGP",
    description: "Placeholder for JSON sibling context fields",
  },
  limitFieldsLabel: {
    defaultMessage: "Character limit from",
    id: "QIoEZNn2s9",
    description: "Label for JSON fields, next to a string, that hold its maximum length",
  },
  limitFieldsPlaceholder: {
    defaultMessage: "maxLength\ncharacterLimit",
    id: "XBjtqyv7fx",
    description: "Placeholder for JSON sibling character-limit fields",
  },
  excelSheetsLabel: {
    defaultMessage: "Sheets",
    id: "h4icz+CEiu",
    description: "Label for the sheets of an Excel file that are translated",
  },
  excelSheetsAll: {
    defaultMessage: "All sheets",
    id: "6/YDQbXb7g",
    description: "Checkbox above the sheets of an Excel file: translate every one of them",
  },
  excelSheetsHint: {
    defaultMessage:
      "A sheet you clear stays in the file as it is. New sheets are translated, hidden ones never are.",
    id: "d4c48dKGr4",
    description: "Below the sheets of an Excel file, each with a checkbox",
  },
  excelSheetsLoadFailed: {
    defaultMessage: "Couldn't load the sheets",
    id: "EZVM0gDZqm",
    description: "Error when the names of the sheets of an Excel file fail to load",
  },
  noSheet: {
    defaultMessage: "Choose at least one sheet.",
    id: "5RbcCwbMci",
    description: "Error under the sheets of an Excel file, when none is ticked",
  },
  excelHeaderLabel: {
    defaultMessage: "Header",
    id: "Vm6zFjXhK/",
    description: "Label for treating the first Excel row as column names",
  },
  excelHeaderHint: {
    defaultMessage: "The first row is a header",
    id: "gHGKSTrdZn",
    description: "Checkbox: the first Excel row has the names of the columns",
  },
  excelIdentifierLabel: {
    defaultMessage: "Key column",
    id: "CcKgiJARwK",
    description: "Label for the Excel identifier column index",
  },
  excelSourceLabel: {
    defaultMessage: "Source column",
    id: "0nNWFudqdb",
    description: "Label for the Excel source-text column index",
  },
  excelContextLabel: {
    defaultMessage: "Context column",
    id: "zvnwVPdAGU",
    description: "Label for the Excel context column index",
  },
  excelMaxLengthLabel: {
    defaultMessage: "Character limit column",
    id: "vHbt+8Ajkh",
    description: "Label for the Excel max-length column index",
  },
  excelTargetsLabel: {
    defaultMessage: "Target columns",
    id: "bcdHHO5FNz",
    description: "Label for the columns that translations are written to, one for each language",
  },
  excelTargetsHint: {
    defaultMessage: "Other languages go to the column with their name in the header.",
    id: "ecGgMA+Tpc",
    description: "Below the target columns of an Excel file, when its first row is a header",
  },
  excelHeadersFootersLabel: {
    defaultMessage: "Page headers and footers",
    id: "2nxDnQrdTy",
    description:
      "Label for the text Excel prints at the top and bottom of each page, not the header row of a sheet",
  },
  excelHeadersFootersHint: {
    defaultMessage: "Translate the text printed at the top and bottom of each page",
    id: "FTB4Bjndzk",
    description: "Checkbox: translate the page headers and footers of an Excel file",
  },
  officeAltTextLabel: {
    defaultMessage: "Picture descriptions",
    id: "x7AOuPdJrG",
    description: "Label for the alternative text of pictures in a Word or PowerPoint file",
  },
  officeAltTextHint: {
    defaultMessage: "Translate the alternative text of pictures, shapes, charts and tables",
    id: "RQeVbCNHCr",
    description:
      "Checkbox: translate the alternative text that screen readers read aloud in a Word or PowerPoint file",
  },
  excelColumnPlaceholder: {
    defaultMessage: "Auto",
    id: "+QwpaztRql",
    description: "Placeholder when an Excel column index is left empty",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the import filters",
    id: "RW8m0SW+YW",
    description: "Error when import filters fail to load",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the import filters",
    id: "lEHVZHg5yr",
    description: "Error when import filters fail to save",
  },
  save: {
    defaultMessage: "Save",
    id: "lH6AbCkzBn",
    description: "Save button on the import filter dialog",
  },
  excelTargetsNoHeader: {
    defaultMessage: "Without a header, each target language needs a column.",
    id: "MWN55mY3M5",
    description: "Below the target columns of an Excel file, when its first row is not a header",
  },
  excelColumnHint: {
    defaultMessage: "Use the letters of the sheet, such as C.",
    id: "zBGBoC5UC0",
    description: "Below the last of the column fields of an Excel file",
  },
  addTarget: {
    defaultMessage: "Add language",
    id: "Vs/GSxercX",
    description: "Button that adds a target language with its column",
  },
  targetColumn: {
    defaultMessage: "Column for {language}",
    id: "XxYrpojq3l",
    description:
      "Name of the field with the column that translations into a language are written to",
  },
  removeTarget: {
    defaultMessage: "Remove {language}",
    id: "nQ3UysQ5Ep",
    description: "Button that takes away a target language and its column",
  },
  saveNote: {
    defaultMessage: "Saving reads the file again.",
    id: "n+16SoFB99",
    description: "Beside the Save button of the import filters",
  },
  checkFields: {
    defaultMessage: "Check {fields}.",
    id: "v1wX0MPcXM",
    description:
      "Beside the Save button, names the fields that have an error. fields is a list of labels",
  },
  tooMany: {
    defaultMessage: "Use {limit} at most.",
    id: "AaOcIZLeWa",
    description: "Error under a list with too many lines",
  },
  tooLong: {
    defaultMessage: "“{name}” is longer than {limit} characters.",
    id: "s5onLSqAr5",
    description: "Error under a list, about one of its lines",
  },
  notAName: {
    defaultMessage: "“{name}” is not a name that a file can use.",
    id: "CE6LVRvrbk",
    description: "Error under a list of HTML tags, attributes or meta tags, about one of its lines",
  },
  notAColumn: {
    defaultMessage: "Use letters from A to IV.",
    id: "93jB8Si8tv",
    description: "Error under a field for the column of a spreadsheet",
  },
  columnMissing: {
    defaultMessage: "Enter a column from A to IV for {language}.",
    id: "RisSTSs9Lq",
    description: "Error under the target columns, about one language",
  },
});
