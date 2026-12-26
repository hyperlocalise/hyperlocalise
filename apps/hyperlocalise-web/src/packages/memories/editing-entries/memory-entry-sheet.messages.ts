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

export const memoryEntrySheetMessages = defineMessages({
  title: {
    defaultMessage: "Translation memory entry",
    id: "7A+LIW8RCQ",
    description: "Title of the translation memory entry detail sheet",
  },
  description: {
    defaultMessage: "Inspect provenance, variants, and change history before editing.",
    id: "zyDpy3oZz4",
    description: "Description of the translation memory entry detail sheet",
  },
  loading: {
    defaultMessage: "Loading entry",
    id: "KO9Xwf/4Fp",
    description: "Loading state for the translation memory entry detail sheet",
  },
  error: {
    defaultMessage: "Couldn't load this entry.",
    id: "coxl9T9hU/",
    description: "Error state when a translation memory entry detail request fails",
  },
  sourceTextLabel: {
    defaultMessage: "Source",
    id: "BpPaoyY1SX",
    description: "Label for the source text field on a translation memory entry",
  },
  targetTextLabel: {
    defaultMessage: "Target",
    id: "tePjGq4NMG",
    description: "Label for the target text field on a translation memory entry",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source language",
    id: "9OYwC5A6H0",
    description: "Label for the source locale field on a translation memory entry",
  },
  targetLocaleLabel: {
    defaultMessage: "Target language",
    id: "uzKANz6sdJ",
    description: "Label for the target locale field on a translation memory entry",
  },
  contextLabel: {
    defaultMessage: "Context",
    id: "mJvrZmGJKT",
    description: "Label for the linguistic context field on a translation memory entry",
  },
  contextEmpty: {
    defaultMessage: "No context recorded",
    id: "7rwI1YGn2f",
    description: "Empty state when a translation memory entry has no context metadata",
  },
  metadataTitle: {
    defaultMessage: "Metadata",
    id: "Y2HSD0YkmQ",
    description: "Heading for structured metadata on a translation memory entry",
  },
  provenanceTitle: {
    defaultMessage: "Provenance",
    id: "ZTq/3uWeH1",
    description: "Heading for provenance on a translation memory entry",
  },
  originLabel: {
    defaultMessage: "Origin",
    id: "Gwb99kw7HD",
    description: "Label for the origin provenance field",
  },
  providerLabel: {
    defaultMessage: "Provider",
    id: "b6mAqVt2e8",
    description: "Label for the provider provenance field",
  },
  importBatchLabel: {
    defaultMessage: "Import batch",
    id: "cXcTyAvqBj",
    description: "Label for the import batch provenance field",
  },
  createdLabel: {
    defaultMessage: "Created",
    id: "ZmNj69gp84",
    description: "Label for the created actor and timestamp",
  },
  modifiedLabel: {
    defaultMessage: "Modified",
    id: "VfTXpLSxVb",
    description: "Label for the modified actor and timestamp",
  },
  reviewedLabel: {
    defaultMessage: "Reviewed",
    id: "G4VyeiT+RV",
    description: "Label for the reviewed actor and timestamp",
  },
  importedLabel: {
    defaultMessage: "Imported",
    id: "zT8F09z/zF",
    description: "Label for the imported actor and timestamp",
  },
  providerSuppliedLabel: {
    defaultMessage: "Provider supplied",
    id: "u0JPXvQtPf",
    description: "Label for provider-supplied actor and timestamp",
  },
  unknownActor: {
    defaultMessage: "Unknown",
    id: "xiCbvJEipB",
    description: "Fallback when a translation memory entry actor name is missing",
  },
  variantsTitle: {
    defaultMessage: "Related variants",
    id: "AF2gG24fEN",
    description: "Heading for related translation memory variants",
  },
  variantsEmpty: {
    defaultMessage: "No related variants.",
    id: "EtLBqA9kAL",
    description: "Empty state when a translation memory entry has no related variants",
  },
  openVariant: {
    defaultMessage: "Open {targetLocale}",
    id: "2xb0GxPbgL",
    description: "Button that opens a related translation memory variant",
  },
  auditTitle: {
    defaultMessage: "History",
    id: "L8dq4a+89o",
    description: "Heading for the translation memory entry audit timeline",
  },
  auditEmpty: {
    defaultMessage: "No history yet.",
    id: "+0agpyzrgj",
    description: "Empty state when a translation memory entry has no audit events",
  },
  eventCreated: {
    defaultMessage: "Created",
    id: "oMuRHnqRWn",
    description: "Audit event label for a created translation memory entry",
  },
  eventUpdated: {
    defaultMessage: "Updated",
    id: "PthTK/fRZG",
    description: "Audit event label for an updated translation memory entry",
  },
  eventReviewed: {
    defaultMessage: "Reviewed",
    id: "IRcbylygLF",
    description: "Audit event label for a reviewed translation memory entry",
  },
  eventImported: {
    defaultMessage: "Imported",
    id: "35plZYGZfi",
    description: "Audit event label for an imported translation memory entry",
  },
  eventSynced: {
    defaultMessage: "Synced from provider",
    id: "uCdYlw2611",
    description: "Audit event label for a provider-synced translation memory entry",
  },
  changeReviewState: {
    defaultMessage: "Change review state",
    id: "duNvN9m0rO",
    description: "Button that lets a reviewer change the state of a translation memory entry",
  },
  edit: {
    defaultMessage: "Edit",
    id: "4ePMzhVeCL",
    description: "Button that starts editing a translation memory entry",
  },
  save: {
    defaultMessage: "Save changes",
    id: "KvwPfol3sj",
    description: "Button that saves translation memory entry edits",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "FY2mmq0gaX",
    description: "Button that cancels translation memory entry edits",
  },
  staleConflict: {
    defaultMessage:
      "This entry changed while you were editing. Load the latest version to continue.",
    id: "bpsmIZ07ut",
    description: "Conflict message when a translation memory entry edit is stale",
  },
  loadLatest: {
    defaultMessage: "Load latest",
    id: "gUYTSWGjp1",
    description: "Button that reloads the latest translation memory entry after a conflict",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the entry",
    id: "L84hIsmlT6",
    description:
      "Fallback error when saving a translation memory entry from the detail sheet fails",
  },
  close: {
    defaultMessage: "Close",
    id: "GA/at1eIok",
    description: "Button that closes the translation memory entry detail sheet",
  },
  usageTitle: {
    defaultMessage: "Usage",
    id: "KEZNHiUQW2",
    description: "Heading for how often a translation memory entry was suggested",
  },
  usageCount: {
    defaultMessage: "{count, plural, one {Suggested # time} other {Suggested # times}}",
    id: "Jdl6MY6wrO",
    description:
      "How often a translation memory entry was offered to people or used by pre-translation",
  },
  usageLast: {
    defaultMessage: "last used {when}",
    id: "r3cRv5zVZh",
    description:
      "Follows the suggestion count of a translation memory entry. The value is a relative time such as: 2 days ago",
  },
  usageNone: {
    defaultMessage: "Not suggested yet",
    id: "bT8NgY024K",
    description: "A translation memory entry with no counted suggestion",
  },
  usageSince: {
    defaultMessage: "Counted since {date}. Earlier suggestions are not known.",
    id: "d0C/diixWy",
    description: "Below the usage of a translation memory entry that is older than the counting",
  },
  keyLabel: {
    defaultMessage: "Key",
    id: "aQoafL44NA",
    description: "Label for the key of the string a translation memory entry came from",
  },
  projectLabel: {
    defaultMessage: "Project",
    id: "2A5h3R5YQo",
    description: "Label for the project a translation memory entry came from",
  },
  fileLabel: {
    defaultMessage: "File",
    id: "Mv+0x4eS76",
    description: "Label for the file a translation memory entry came from",
  },
  automaticActor: {
    defaultMessage: "Automatic update",
    id: "TtzZWCxs7+",
    description:
      "Actor of a translation memory change that no person made directly, such as a translation that was approved again",
  },
  currentVersion: {
    defaultMessage: "Current version",
    id: "sVOLocmIzN",
    description: "Marks the version of a translation memory entry that is in use",
  },
  eventRestored: {
    defaultMessage: "Restored version {version}",
    id: "eHYw5t30Mb",
    description: "History label for an entry that got the texts of an earlier version back",
  },
  restoreVersion: {
    defaultMessage: "Restore this version",
    id: "5yd4W1soZM",
    description:
      "Button that gives a translation memory entry the texts of an earlier version back",
  },
  restoreFailed: {
    defaultMessage: "Couldn't restore this version",
    id: "cXdmuXUjPl",
    description: "Toast when restoring a version of a translation memory entry failed",
  },
  textsNotKept: {
    defaultMessage: "The texts of this version were not kept.",
    id: "x3uCmPlZfn",
    description:
      "Shown for a change of a translation memory entry from before older texts were stored",
  },
  textViewOnly: {
    defaultMessage: "The text is view only.",
    id: "8LvDGnUGlB",
    description:
      "Bold start of the line shown to a reviewer who can't edit a translation memory entry. 'You can still change its review state.' follows",
  },
  canStillReview: {
    defaultMessage: "You can still change its review state.",
    id: "gBqS61Fgny",
    description: "Follows 'The text is view only.' on a translation memory entry",
  },
  changeInTms: {
    defaultMessage: "Change this entry in the connected TMS.",
    id: "YWl2giIvOv",
    description:
      "Follows 'View only.' on a translation memory entry that comes from a connected TMS",
  },
  askToChange: {
    defaultMessage: "Ask an admin or localization manager to change this entry.",
    id: "JVRsSVwf0I",
    description:
      "Follows 'View only.' on a translation memory entry, for people who can't change it",
  },
});
