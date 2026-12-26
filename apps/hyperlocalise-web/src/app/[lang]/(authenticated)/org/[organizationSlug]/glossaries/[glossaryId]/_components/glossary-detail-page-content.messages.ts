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

export const glossaryDetailPageContentMessages = defineMessages({
  saveName: {
    defaultMessage: "Save glossary name",
    id: "oHlz44sQOv",
    description: "Accessible label for saving the glossary name",
  },
  cancelNameEdit: {
    defaultMessage: "Cancel glossary name edit",
    id: "fxdG0zsb5y",
    description: "Accessible label for canceling the glossary name edit",
  },
  loadGlossaryFailed: {
    defaultMessage: "Couldn't load the glossary",
    id: "V6pcc8u6LZ",
    description: "Fallback error when a glossary fails to load",
  },
  loadTermsFailed: {
    defaultMessage: "Couldn't load terms",
    id: "QXZpeznUq6",
    description: "Fallback error when glossary terms fail to load",
  },
  loadProjectsFailed: {
    defaultMessage: "Couldn't load projects",
    id: "5vZkcloOtZ",
    description: "Fallback error when projects fail to load on the glossary detail page",
  },
  saveTermFailed: {
    defaultMessage: "Couldn't save the term",
    id: "YuBDggDkK8",
    description: "Fallback error when saving a glossary term fails",
  },
  glossaryHistory: {
    defaultMessage: "View history",
    id: "DzmZ+KrwIu",
    description: "Link to the glossary history page",
  },
  exportAsTbx: {
    defaultMessage: "Export as TBX",
    id: "Jh6eXznG+8",
    description: "Glossary action to export all concepts as TBX",
  },
  exportAsCsv: {
    defaultMessage: "Export as CSV",
    id: "j3NSWZrB6O",
    description: "Glossary action to export all concepts as CSV",
  },
  exportCompleteLabel: {
    defaultMessage: "Export complete glossary",
    id: "IrK/1/o8Ej",
    description: "Label for complete glossary export choices",
  },
  exportAsXlsx: {
    defaultMessage: "Export as XLSX",
    id: "duzSZb/s6p",
    description: "Glossary action to export all concepts as XLSX",
  },
  exportFilteredAsTbx: {
    defaultMessage: "Export filtered as TBX",
    id: "ksdqzG4/Xq",
    description: "Glossary action to export the current language filter as TBX",
  },
  exportFilteredAsCsv: {
    defaultMessage: "Export filtered as CSV",
    id: "erXgCbsSqH",
    description: "Glossary action to export the current language filter as CSV",
  },
  exportFilteredLabel: {
    defaultMessage: "Export filtered glossary",
    id: "svMnxMDrsO",
    description: "Label for filtered glossary export choices",
  },
  exportFilteredAsXlsx: {
    defaultMessage: "Export filtered as XLSX",
    id: "d9+py8mf04",
    description: "Glossary action to export the current language filter as XLSX",
  },
  exportComplete: {
    defaultMessage: "Glossary exported",
    id: "A/WlUY8Nlp",
    description: "Toast after a glossary export downloads successfully",
  },
  exportFailed: {
    defaultMessage: "Couldn't export the glossary",
    id: "Bx3/WYsLkK",
    description: "Fallback error when glossary export fails",
  },
  termUpdated: {
    defaultMessage: "Term updated",
    id: "msSg0cV36G",
    description: "Toast after a glossary term is updated successfully",
  },
  termAdded: {
    defaultMessage: "Term added",
    id: "y4YFxtSnJF",
    description: "Toast after a glossary term is added successfully",
  },
  termDeleted: {
    defaultMessage: "Term deleted",
    id: "isRKrk8w8z",
    description: "Toast after a glossary term is deleted successfully",
  },
  loading: {
    defaultMessage: "Loading glossary...",
    id: "wZxi05pu7D",
    description: "Loading state on the glossary detail page",
  },
  notFound: {
    defaultMessage: "Glossary not found.",
    id: "NZeEWnotlt",
    description: "Empty state when a glossary cannot be found",
  },
  backToList: {
    defaultMessage: "Glossaries",
    id: "a4IAS0WZRR",
    description: "Back link from glossary detail to the list page",
  },
  backToGlossary: {
    defaultMessage: "Back to glossary",
    id: "rZcCh1J3Qx",
    description: "Back link from a concept detail page to its glossary",
  },
  sourceWorkspace: {
    defaultMessage: "Workspace",
    id: "5orwY/wNVx",
    description: "Badge for a native workspace glossary",
  },
  sourceProvider: {
    defaultMessage: "Provider",
    id: "RsvatD0q4G",
    description: "Badge for a provider-managed glossary",
  },
  controlLevelOrg: {
    defaultMessage: "Org",
    id: "P/pTxjwRBx",
    description: "Badge and option for an org-controlled glossary",
  },
  deleteGlossaryFailed: {
    defaultMessage: "Couldn't delete the glossary",
    id: "iXzEPtAu3O",
    description: "Fallback error when deleting a glossary fails",
  },
  glossaryDeleted: {
    defaultMessage: "Glossary deleted",
    id: "NflNg4/F7g",
    description: "Toast after a glossary is deleted successfully",
  },
  localePair: {
    defaultMessage: "{sourceLocale} → {targetLocale}",
    id: "BOP4Yb+urd",
    description: "Locale pair badge on the glossary detail page",
  },
  descriptionFallback: {
    defaultMessage: "Manage terms and assign this glossary to projects.",
    id: "weWSzrQ1Qp",
    description: "Fallback description when a glossary has no description",
  },
  termsTitle: {
    defaultMessage: "Terms",
    id: "A025GrWZhB",
    description: "Section title for glossary terms",
  },
  termsDescription: {
    defaultMessage: "Add terms manually or import CSV/TBX files.",
    id: "QFfnQnu5uG",
    description: "Section description for glossary terms",
  },
  sourceTermLabel: {
    defaultMessage: "Source term",
    id: "2bzJ4YBqX2",
    description: "Label for the source term field on a glossary term form",
  },
  targetTermLabel: {
    defaultMessage: "Target term",
    id: "lOhCmO7eKl",
    description: "Label for the target term field on a glossary term form",
  },
  partOfSpeechSearchPlaceholder: {
    defaultMessage: "Search part of speech...",
    id: "wsUFAfa8Hd",
    description: "Search placeholder for the part of speech picker",
  },
  partOfSpeechNoMatches: {
    defaultMessage: "No categories found.",
    id: "CCHRUS19n3",
    description: "Empty search result in the part of speech picker",
  },
  termTypeFullFormDescription: {
    defaultMessage: "Complete form of a term",
    id: "F+qlLuaEi6",
    description: "Description for the full form term type",
  },
  termTypeAcronymDescription: {
    defaultMessage: "Initials pronounced as a word",
    id: "OMHukdK6Wt",
    description: "Description for the acronym term type",
  },
  termTypeAbbreviationDescription: {
    defaultMessage: "Shortened written form",
    id: "r7qqla56RV",
    description: "Description for the abbreviation term type",
  },
  termTypeShortFormDescription: {
    defaultMessage: "Informal shortened name",
    id: "04/aNgNk5U",
    description: "Description for the short form term type",
  },
  termTypePhraseDescription: {
    defaultMessage: "Multi-word expression",
    id: "kDMX9jypDk",
    description: "Description for the phrase term type",
  },
  termTypeVariantDescription: {
    defaultMessage: "Alternative form",
    id: "3s0Ll5QBJY",
    description: "Description for the variant term type",
  },
  updateTerm: {
    defaultMessage: "Update term",
    id: "cpV11AmTHs",
    description: "Button to save edits to an existing glossary term",
  },
  editTerm: {
    defaultMessage: "Edit",
    id: "XOUlOpKBrL",
    description: "Button to edit a glossary term",
  },
  noTerms: {
    defaultMessage: "No terms yet.",
    id: "Nke6y6zMfg",
    description: "Empty state when a glossary has no terms",
  },
  loadConceptsFailed: {
    defaultMessage: "Couldn't load concepts",
    id: "3hExeUKz7y",
    description: "Fallback error when glossary concepts fail to load",
  },
  partOfSpeechRequired: {
    defaultMessage: "Select a valid part of speech for every term before saving.",
    id: "+/N0T0rYIa",
    description: "Validation error when a glossary term is missing a valid part of speech",
  },
  created: {
    defaultMessage: "Created",
    id: "ipOUZTrMNl",
    description: "Created timestamp column in the concept table",
  },
  lastModified: {
    defaultMessage: "Last modified",
    id: "cE93z6iT3O",
    description: "Last modified timestamp column in the concept table",
  },
  providerReadOnly: {
    defaultMessage: "Change this glossary in the connected TMS.",
    id: "shXg/lY9cC",
    description:
      "Follows 'View only.' above the concepts of a glossary that comes from a connected TMS",
  },
  conceptsDescription: {
    defaultMessage: "Group terms by meaning, then add language-specific terms inside each concept.",
    id: "n3bqjFkwgf",
    description: "Description for the native glossary concept table",
  },
  preferred: {
    defaultMessage: "Preferred",
    id: "nAOm8YPSCd",
    description: "Preferred native glossary term status",
  },
  draft: {
    defaultMessage: "Draft",
    id: "W8CHLNCqjs",
    description: "Draft native glossary term status",
  },
  notRecommended: {
    defaultMessage: "Not recommended",
    id: "tWfjSsUysY",
    description: "Not recommended native glossary term status",
  },
  save: {
    defaultMessage: "Save",
    id: "k/ObF2e19m",
    description: "Save action in the concept editor",
  },
  close: {
    defaultMessage: "Close",
    id: "9lmMAv+1UD",
    description: "Close action in the concept editor",
  },
  conceptId: {
    defaultMessage: "Concept {id}",
    id: "VIdL/n+uK8",
    description: "Concept identifier in the editor header",
  },
  termSaved: {
    defaultMessage: "Term saved",
    id: "TmON06MWzq",
    description: "Toast after a concept term is saved",
  },
  clearFilters: {
    defaultMessage: "Clear all",
    id: "tzNTVPZse0",
    description: "Button to clear all concept filters and search",
  },
  resultsCount: {
    defaultMessage: "{count, plural, one {# concept} other {# concepts}}",
    id: "xag/YAbxm/",
    description: "Result count for the concept table",
  },
  filterLocaleLabel: {
    defaultMessage: "Language",
    id: "XA+3afMk4t",
    description: "Label for the locale filter",
  },
  filterConceptReviewLabel: {
    defaultMessage: "Concept review",
    id: "YNbv7wyp6O",
    description: "Label for the concept review status filter",
  },
  filterTermReviewLabel: {
    defaultMessage: "Term review",
    id: "TGWVOa2rBx",
    description: "Label for the term review status filter",
  },
  filterTermStatusLabel: {
    defaultMessage: "Term status",
    id: "HpiB8HnD5r",
    description: "Label for the term status filter",
  },
  filterTermTypeLabel: {
    defaultMessage: "Term type",
    id: "ZCdwMAWljQ",
    description: "Label for the term type filter",
  },
  filterProvenanceLabel: {
    defaultMessage: "Provenance",
    id: "dXVK0wGV6z",
    description: "Label for the provenance filter",
  },
  filterForbiddenLabel: {
    defaultMessage: "Permission",
    id: "8PVN0y9Mu9",
    description: "Label for the forbidden/allowed filter",
  },
  allLocales: {
    defaultMessage: "All languages",
    id: "YH9A8znlcI",
    description: "All option for the locale filter",
  },
  allConceptReview: {
    defaultMessage: "All reviews",
    id: "MT4PmDgA+M",
    description: "All option for the concept review filter",
  },
  allTermReview: {
    defaultMessage: "All reviews",
    id: "hSMtpPxb+x",
    description: "All option for the term review filter",
  },
  allTermStatus: {
    defaultMessage: "All statuses",
    id: "mhUvADobO8",
    description: "All option for the term status filter",
  },
  allPartsOfSpeech: {
    defaultMessage: "All parts",
    id: "0biOJP7WPf",
    description: "All option for the part of speech filter",
  },
  allTermTypes: {
    defaultMessage: "All types",
    id: "fI2gx5zrSK",
    description: "All option for the term type filter",
  },
  allProvenance: {
    defaultMessage: "All sources",
    id: "wAMANV4AVN",
    description: "All option for the provenance filter",
  },
  allTermsPermission: {
    defaultMessage: "All terms",
    id: "weAVB6AXQJ",
    description: "All option for the forbidden filter",
  },
  forbiddenOnly: {
    defaultMessage: "Forbidden only",
    id: "hbLlLGpUB5",
    description: "Forbidden-only option",
  },
  allowedOnly: {
    defaultMessage: "Allowed only",
    id: "a47BwElJHx",
    description: "Allowed-only option",
  },
  loadAuthorsFailed: {
    defaultMessage: "Couldn't load authors",
    id: "Z1ThzkGUUX",
    description: "Fallback error when workspace members fail to load for the author filter",
  },
});
