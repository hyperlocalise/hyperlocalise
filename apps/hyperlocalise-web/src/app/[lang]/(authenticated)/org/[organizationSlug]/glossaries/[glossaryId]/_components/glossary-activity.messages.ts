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

export const glossaryActivityMessages = defineMessages({
  categoryReview: {
    defaultMessage: "Review",
    id: "l57uoZodgy",
    description: "Activity type badge: a proposal was approved or rejected",
  },
  categoryProposal: {
    defaultMessage: "Proposal",
    id: "U66wc2l6S5",
    description: "Activity type badge: a term was proposed",
  },
  categoryImport: {
    defaultMessage: "Import",
    id: "4dL0T99moy",
    description: "Activity type badge: a file was imported",
  },
  categoryProjects: {
    defaultMessage: "Projects",
    id: "Pyx2+hb9Dz",
    description: "Activity type badge: the projects using the glossary changed",
  },
  categorySettings: {
    defaultMessage: "Settings",
    id: "Ns3krSTeGw",
    description: "Activity type badge: the glossary settings changed",
  },
  categoryDelete: {
    defaultMessage: "Delete",
    id: "GnXlUQm468",
    description: "Activity type badge: a concept or term was deleted",
  },
  categoryConcept: {
    defaultMessage: "Concept",
    id: "jOmjEfr0XI",
    description: "Activity type badge: a concept was added or edited",
  },
  categoryStatus: {
    defaultMessage: "Status",
    id: "uZlbcI/xXS",
    description: "Activity type badge: a term status changed",
  },
  categoryTerm: {
    defaultMessage: "Term",
    id: "AdB80hwwJ3",
    description: "Activity type badge: a term was added or edited",
  },
  approvedTerm: {
    defaultMessage: "approved “{term}” in {language}",
    id: "Rg4+3tRA/A",
    description: "Activity summary: a proposed term was approved",
  },
  rejectedTerm: {
    defaultMessage: "rejected “{term}” in {language}",
    id: "Spw4hWgScG",
    description: "Activity summary: a proposed term was rejected",
  },
  proposedTerm: {
    defaultMessage: "proposed “{term}” in {language} for “{concept}”",
    id: "T8dvOyaKiT",
    description: "Activity summary: someone proposed a term for a concept",
  },
  importedFile: {
    defaultMessage: "imported {filename}: {created, number} added, {updated, number} updated",
    id: "7Y2wjA+Q2Y",
    description: "Activity summary: a file import with how many concepts it added and updated",
  },
  importedTerms: {
    defaultMessage: "imported terms: {created, number} added, {updated, number} updated",
    id: "BRuaKNyfDH",
    description:
      "Activity summary: an import without a file name, with how many concepts it added and updated",
  },
  projectsAttached: {
    defaultMessage: "added to {projects}",
    id: "kVcJPQxE8t",
    description: "Activity summary: the glossary was added to these projects",
  },
  projectsDetached: {
    defaultMessage: "removed from {projects}",
    id: "AgvpxQdKik",
    description: "Activity summary: the glossary was removed from these projects",
  },
  projectsReordered: {
    defaultMessage: "changed the glossary order in {projects}",
    id: "y+rem4E9Vy",
    description: "Activity summary: the order of glossaries changed in these projects",
  },
  projectsChanged: {
    defaultMessage: "changed the projects that use this glossary",
    id: "9cWG2g2GSW",
    description: "Activity summary: project changes with no details",
  },
  settingsChanged: {
    defaultMessage: "changed glossary settings: {fields}",
    id: "I8+Lj9EGxS",
    description: "Activity summary: which glossary settings changed",
  },
  conceptDeleted: {
    defaultMessage: "deleted the concept “{concept}”",
    id: "TpEUWRMzGU",
    description: "Activity summary: a concept was deleted",
  },
  termDeleted: {
    defaultMessage: "deleted “{term}” in {language}",
    id: "qbQQPzZkyl",
    description: "Activity summary: a term was deleted",
  },
  conceptCreated: {
    defaultMessage: "added the concept “{concept}”",
    id: "o/BTSQ82eM",
    description: "Activity summary: a concept was added",
  },
  termCreated: {
    defaultMessage: "added “{term}” in {language} to “{concept}”",
    id: "WOrGSwlAKD",
    description: "Activity summary: a term was added to a concept",
  },
  conceptRestored: {
    defaultMessage: "restored an earlier version of “{concept}”",
    id: "QHEfRthKYM",
    description: "Activity summary: a concept went back to earlier values",
  },
  termRestored: {
    defaultMessage: "restored “{term}” in {language}",
    id: "fZ1nNxo8zD",
    description: "Activity summary: a term went back to earlier values",
  },
  statusChanged: {
    defaultMessage: "changed the status of “{term}” from {before} to {after}",
    id: "Ooga88ELj4",
    description: "Activity summary: a term status changed",
  },
  termForbidden: {
    defaultMessage: "marked “{term}” as forbidden",
    id: "/sEYtSGRMq",
    description: "Activity summary: a term must no longer be used",
  },
  termAllowed: {
    defaultMessage: "marked “{term}” as no longer forbidden",
    id: "L0bWw/uq82",
    description: "Activity summary: a term may be used again",
  },
  termRenamed: {
    defaultMessage: "changed “{before}” to “{after}” in {language}",
    id: "oPHP/KtiBZ",
    description: "Activity summary: the text of a term changed",
  },
  termUpdated: {
    defaultMessage: "changed {fields} of “{term}”",
    id: "6SVKJTMk+a",
    description: "Activity summary: which fields of a term changed",
  },
  conceptUpdated: {
    defaultMessage: "changed {fields} of “{concept}”",
    id: "56L1JofwMp",
    description: "Activity summary: which fields of a concept changed",
  },
  unknownEvent: {
    defaultMessage: "changed the glossary",
    id: "alWS8xCMyt",
    description: "Activity summary for a kind of change this version does not know",
  },
  untitledTerm: {
    defaultMessage: "Unnamed term",
    id: "pFs8Nf4YzJ",
    description: "Stands in for the text of a term that is no longer known",
  },
  fieldPrimaryTerm: {
    defaultMessage: "source term",
    id: "1VwBvy5GzC",
    description: "Name of a glossary field in a list of changes",
  },
  fieldSubject: {
    defaultMessage: "subject",
    id: "kTctmwClSR",
    description: "Name of a glossary field in a list of changes",
  },
  fieldDefinition: {
    defaultMessage: "definition",
    id: "3RZb/ywDE+",
    description: "Name of a glossary field in a list of changes",
  },
  fieldTranslatable: {
    defaultMessage: "translatable",
    id: "GdHerVjKOy",
    description: "Name of a glossary field in a list of changes",
  },
  fieldNote: {
    defaultMessage: "note",
    id: "kKSSpFzWpa",
    description: "Name of a glossary field in a list of changes",
  },
  fieldUrl: {
    defaultMessage: "URL",
    id: "cbpHl+++Vv",
    description: "Name of a glossary field in a list of changes",
  },
  fieldFigure: {
    defaultMessage: "figure",
    id: "EQj/TZqI7K",
    description: "Name of a glossary field in a list of changes",
  },
  fieldLocale: {
    defaultMessage: "language",
    id: "gZFZM/3nnq",
    description: "Name of a glossary field in a list of changes",
  },
  fieldTerm: {
    defaultMessage: "term",
    id: "6Iu37pZRNk",
    description: "Name of a glossary field in a list of changes",
  },
  fieldDescription: {
    defaultMessage: "description",
    id: "MCDOIBaulR",
    description: "Name of a glossary field in a list of changes",
  },
  fieldPartOfSpeech: {
    defaultMessage: "part of speech",
    id: "CS/ICAjXVn",
    description: "Name of a glossary field in a list of changes",
  },
  fieldGender: {
    defaultMessage: "gender",
    id: "zuvyRf7Le+",
    description: "Name of a glossary field in a list of changes",
  },
  fieldTermType: {
    defaultMessage: "type",
    id: "CXOGnBKmmN",
    description: "Name of a glossary field in a list of changes",
  },
  fieldLemma: {
    defaultMessage: "lemma",
    id: "qzHf50ItfM",
    description: "Name of a glossary field in a list of changes",
  },
  fieldPronunciation: {
    defaultMessage: "pronunciation",
    id: "yG/EOdihsL",
    description: "Name of a glossary field in a list of changes",
  },
  fieldStatus: {
    defaultMessage: "status",
    id: "aWk48O3KJU",
    description: "Name of a glossary field in a list of changes",
  },
  fieldCaseSensitive: {
    defaultMessage: "case-sensitive matching",
    id: "5JKCPAqlXM",
    description: "Name of a glossary field in a list of changes",
  },
  fieldIncludeWordForms: {
    defaultMessage: "word form matching",
    id: "YnbSgfOllX",
    description: "Name of a glossary field in a list of changes",
  },
  fieldForbidden: {
    defaultMessage: "forbidden",
    id: "9rV3+eOPzk",
    description: "Name of a glossary field in a list of changes",
  },
  fieldProvenance: {
    defaultMessage: "origin",
    id: "v//75ayTj4",
    description: "Name of a glossary field in a list of changes",
  },
  fieldReviewStatus: {
    defaultMessage: "review",
    id: "pJcSa+I4R0",
    description: "Name of a glossary field in a list of changes",
  },
  fieldName: {
    defaultMessage: "name",
    id: "XPnvOzFU13",
    description: "Name of a glossary field in a list of changes",
  },
  fieldSourceLocale: {
    defaultMessage: "source language",
    id: "WGRzZ0sAQe",
    description: "Name of a glossary field in a list of changes",
  },
  fieldDefaultIncludeWordForms: {
    defaultMessage: "default word form matching",
    id: "ye2efumNYQ",
    description: "Name of a glossary field in a list of changes",
  },
  fieldDefaultCaseSensitive: {
    defaultMessage: "default case-sensitive matching",
    id: "Rhxcd+WAVF",
    description: "Name of a glossary field in a list of changes",
  },
  fieldRequiredLocales: {
    defaultMessage: "required languages",
    id: "8Pu1Lp4rgY",
    description: "Name of a glossary field in a list of changes",
  },
  fieldAllowProposals: {
    defaultMessage: "term proposals",
    id: "iDLDlb1ngx",
    description: "Name of a glossary field in a list of changes",
  },
  valueOn: {
    defaultMessage: "On",
    id: "nQE0C7/rsW",
    description: "A yes/no glossary field that is on",
  },
  valueOff: {
    defaultMessage: "Off",
    id: "TpWXG87Vlf",
    description: "A yes/no glossary field that is off",
  },
  valueEmpty: {
    defaultMessage: "Empty",
    id: "qBbRqR/lJ6",
    description: "A glossary field without a value",
  },
  changeBefore: {
    defaultMessage: "Before",
    id: "X9GJ3Pi2cH",
    description: "Accessible label before the old value of a changed field",
  },
  changeAfter: {
    defaultMessage: "After",
    id: "Dl4580L0GH",
    description: "Accessible label before the new value of a changed field",
  },
  today: {
    defaultMessage: "Today",
    id: "oCY0sQ2/vI",
    description: "Heading over the changes made today",
  },
  yesterday: {
    defaultMessage: "Yesterday",
    id: "IUXFcpCot5",
    description: "Heading over the changes made yesterday",
  },
  filterPerson: {
    defaultMessage: "Person",
    id: "SWv7fIoUkH",
    description: "Accessible label of the activity filter by person",
  },
  filterAnyone: {
    defaultMessage: "Anyone",
    id: "1ZKz25qUhx",
    description: "Activity filter option: changes by every person",
  },
  filterType: {
    defaultMessage: "Type",
    id: "v34xtFELhh",
    description: "Accessible label of the activity filter by kind of change",
  },
  filterAllActions: {
    defaultMessage: "All actions",
    id: "TWhcbM+ShU",
    description: "Activity filter option: every kind of change",
  },
  filterReviews: {
    defaultMessage: "Reviews",
    id: "TCUp6NF9zQ",
    description: "Activity filter option",
  },
  filterProposals: {
    defaultMessage: "Proposals",
    id: "YBaN5IcjIn",
    description: "Activity filter option",
  },
  filterStatuses: {
    defaultMessage: "Status changes",
    id: "QGCSLZ1LyL",
    description: "Activity filter option",
  },
  filterTerms: {
    defaultMessage: "Terms",
    id: "6V1JHJYA3k",
    description: "Activity filter option",
  },
  filterConcepts: {
    defaultMessage: "Concepts",
    id: "i2WhCNZWc/",
    description: "Activity filter option",
  },
  filterDeletes: {
    defaultMessage: "Deletes",
    id: "JxAEOaLyW6",
    description: "Activity filter option",
  },
  filterImports: {
    defaultMessage: "Imports",
    id: "vLuTQVRQVZ",
    description: "Activity filter option",
  },
  filterProjects: {
    defaultMessage: "Projects",
    id: "k2oBcV5bnM",
    description: "Activity filter option",
  },
  filterSettings: {
    defaultMessage: "Settings",
    id: "FWU4eDI8pr",
    description: "Activity filter option",
  },
  filterDate: {
    defaultMessage: "Date range",
    id: "G+O0vfe65l",
    description: "Accessible label of the activity filter by date",
  },
  dateAny: {
    defaultMessage: "Any time",
    id: "McBLMz4lZX",
    description: "Activity date filter option",
  },
  date24h: {
    defaultMessage: "Last 24 hours",
    id: "6lsb0PIY6/",
    description: "Activity date filter option",
  },
  date7d: {
    defaultMessage: "Last 7 days",
    id: "yMwkOdJM6I",
    description: "Activity date filter option",
  },
  date30d: {
    defaultMessage: "Last 30 days",
    id: "4DiFdp0JI5",
    description: "Activity date filter option",
  },
  date90d: {
    defaultMessage: "Last 90 days",
    id: "lxiGYu0ezo",
    description: "Activity date filter option",
  },
  exportLog: {
    defaultMessage: "Export log",
    id: "aFNRe0zSIF",
    description: "Button that downloads the filtered activity as a CSV file",
  },
  exportFailed: {
    defaultMessage: "Unable to export the activity log",
    id: "DjDnOfNWYS",
    description: "Toast when the activity log could not be downloaded",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "gY062dQdeV",
    description: "Button that removes every activity filter",
  },
  noMatches: {
    defaultMessage: "No activity matches these filters",
    id: "jEdO1ctpnx",
    description: "Empty state when activity filters match nothing",
  },
  view: {
    defaultMessage: "View",
    id: "i3O3Z6fOiZ",
    description: "Link from an activity row to the concept it is about",
  },
  report: {
    defaultMessage: "Report",
    id: "dyw2mD5bfz",
    description: "Link from an import in the activity feed to its report",
  },
  showDetails: {
    defaultMessage: "Details",
    id: "CCe9X2sPdo",
    description: "Button that shows what an activity row changed",
  },
  hideDetails: {
    defaultMessage: "Hide details",
    id: "JZGcb1+epr",
    description: "Button that hides what an activity row changed",
  },
  reason: {
    defaultMessage: "Reason: {reason}",
    id: "FRCmdvjDW2",
    description: "Why a proposal was rejected, under its activity row",
  },
});
