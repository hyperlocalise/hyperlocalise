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

export const migrationPageMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Migration",
    id: "Ew+tn9qQdR",
    description: "Title of the workspace migration settings page",
  },
  pageDescription: {
    defaultMessage:
      "Move your projects, glossaries and translation memories into Hyperlocalise. Nothing changes where you are moving from, so your team can keep working there until you are ready.",
    id: "neDvgsUXW6",
    description: "Description of the workspace migration settings page",
  },
  movingFrom: {
    defaultMessage: "Moving from {name}",
    id: "OLJzdTudEz",
    description: "Names the connected platform content is being moved from",
  },
  loading: {
    defaultMessage: "Loading what you can move…",
    id: "11k8ke92lr",
    description: "Loading state while the migration page reads the connected platform",
  },
  notConnectedTitle: {
    defaultMessage: "Connect the platform you are moving from",
    id: "aDd3mbtEOB",
    description: "Empty state title when no platform is connected for migration",
  },
  notConnectedDescription: {
    defaultMessage:
      "Once it is connected, its projects, glossaries and translation memories show up here, ready to move.",
    id: "QGUB7J3fFS",
    description: "Empty state description when no platform is connected for migration",
  },
  openIntegrations: {
    defaultMessage: "Open Integrations",
    id: "5IGu3N4RNY",
    description: "Button that opens the integrations settings page",
  },
  unsupportedTitle: {
    defaultMessage: "Moving projects from this platform is coming soon",
    id: "TB3wDQV9DN",
    description: "Shown when the connected platform does not support project migration yet",
  },
  connectionRequiredTitle: {
    defaultMessage: "Connect your own account first",
    id: "yhx9+Q7nri",
    description: "Shown when the member must connect their personal account to the platform",
  },
  connectionRequiredDescription: {
    defaultMessage:
      "This platform gives each member their own access. Connect your account in Integrations, then come back to start the move.",
    id: "s+2XVdLAfI",
    description: "Explains why the member must connect their own account",
  },
  connectionFailed: {
    defaultMessage: "Could not reach the platform you are moving from.",
    id: "rwGIpGPbT9",
    description: "Error when the connected platform could not be reached",
  },
  retry: {
    defaultMessage: "Try again",
    id: "kgCC1V7EGu",
    description: "Button that retries loading the migration page",
  },
  projectsTitle: {
    defaultMessage: "Projects",
    id: "OmnK79YmuP",
    description: "Heading of the projects section on the migration page",
  },
  projectsDescription: {
    defaultMessage:
      "Each project becomes a Hyperlocalise project with its files, languages, versions and translations.",
    id: "EjJvW5KVIb",
    description: "Description of the projects section on the migration page",
  },
  projectsEmpty: {
    defaultMessage: "There are no projects to move.",
    id: "PVKyg++fvj",
    description: "Shown when the connected platform has no projects",
  },
  selectAllProjects: {
    defaultMessage: "Select all projects",
    id: "aJ15ZHFhRo",
    description: "Accessible label for the select-all checkbox of the projects list",
  },
  selectProject: {
    defaultMessage: "Select {name}",
    id: "RXYjOrANG0",
    description: "Accessible label for a project checkbox on the migration page",
  },
  projectLanguages: {
    defaultMessage: "{source} to {count, plural, one {# language} other {# languages}}",
    id: "0TwuOhRzLX",
    description: "Summary of a project's source language and target language count",
  },
  translationsHint: {
    defaultMessage:
      "Approved translations come across and stay approved. Unreviewed translations stay where you are moving from.",
    id: "UnKX9Tl/Ya",
    description: "Explains how imported translations are marked",
  },
  includeBranchesLabel: {
    defaultMessage: "Bring branches as versions",
    id: "fYSJhQpqAo",
    description: "Label of the switch that brings branches across as project versions",
  },
  moveProjects: {
    defaultMessage: "{count, plural, one {Move # project} other {Move # projects}}",
    id: "Wpg3pPR7hE",
    description: "Button that opens the review step for the selected projects",
  },
  reviewTitle: {
    defaultMessage: "Review the move",
    id: "ObHwjVbUIf",
    description: "Title of the dialog that reviews selected projects before moving them",
  },
  reviewDescription: {
    defaultMessage:
      "Hyperlocalise creates a new project for each one and copies its content in the background. You can leave this page.",
    id: "r7ECTmAxea",
    description: "Description of the review dialog",
  },
  reviewLoading: {
    defaultMessage: "Counting files…",
    id: "Nes7EqOLwY",
    description: "Loading state while the review dialog reads each project",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "tz48OsJu5/",
    description: "Number of files in a project being moved",
  },
  languageCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "AGD2DuW8Y/",
    description: "Number of target languages in a project being moved",
  },
  versionCount: {
    defaultMessage: "{count, plural, =0 {no versions} one {# version} other {# versions}}",
    id: "jWKDIFG9ur",
    description: "Number of versions (branches) in a project being moved",
  },
  reviewUnsupported: {
    defaultMessage:
      "{count, plural, one {# file is in a format Hyperlocalise cannot read yet and will be skipped.} other {# files are in formats Hyperlocalise cannot read yet and will be skipped.}}",
    id: "eRjLA9Gi1s",
    description: "Warning about files that cannot be moved",
  },
  reviewPreviewFailed: {
    defaultMessage: "Could not count this project's files. It can still be moved.",
    id: "Rwtu/1jh7r",
    description: "Shown when the review dialog could not read a project",
  },
  reviewMore: {
    defaultMessage: "{count, plural, one {and # more project} other {and # more projects}}",
    id: "+A4O5PSZKh",
    description: "Shown below the review list when more projects are selected than listed",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "u9xuE5ejpO",
    description: "Button that closes the review dialog",
  },
  startMove: {
    defaultMessage: "Start move",
    id: "ebX5RsTXis",
    description: "Button that starts moving the selected projects",
  },
  moveStarted: {
    defaultMessage:
      "{count, plural, one {Moving # project} other {Moving # projects}}. Follow progress below.",
    id: "K9NkOV75tR",
    description: "Toast after a project move starts",
  },
  moveSkipped: {
    defaultMessage:
      "{count, plural, one {# project was already moving.} other {# projects were already moving.}}",
    id: "zI/8WWCgid",
    description: "Toast when some selected projects were already moving",
  },
  actionFailed: {
    defaultMessage: "Something went wrong. Try again.",
    id: "RzUZjq3JHu",
    description: "Generic error for a failed migration action",
  },
  libraryTitle: {
    defaultMessage: "Glossaries and translation memories",
    id: "qgRpicCpvr",
    description: "Heading of the glossaries and memories section on the migration page",
  },
  libraryDescription: {
    defaultMessage:
      "Each one becomes a Hyperlocalise glossary or translation memory shared across the workspace.",
    id: "fHgVnHeDaB",
    description: "Description of the glossaries and memories section",
  },
  libraryEmpty: {
    defaultMessage: "There are no glossaries or translation memories to move.",
    id: "IP2khO7AP9",
    description: "Shown when the connected platform has no glossaries or memories",
  },
  libraryUnsupported: {
    defaultMessage:
      "Moving glossaries and translation memories from this platform is not available yet.",
    id: "ZUpjKnKCVY",
    description: "Shown when the connected platform's glossaries and memories cannot be moved",
  },
  glossaryKind: {
    defaultMessage: "Glossary",
    id: "XsuRpdQ0H9",
    description: "Label for a glossary row on the migration page",
  },
  memoryKind: {
    defaultMessage: "Translation memory",
    id: "HhhXjNsYCt",
    description: "Label for a translation memory row on the migration page",
  },
  termCount: {
    defaultMessage: "{count, plural, one {# term} other {# terms}}",
    id: "PmlSm2Shkx",
    description: "Number of terms in a glossary",
  },
  segmentCount: {
    defaultMessage: "{count, plural, one {# segment} other {# segments}}",
    id: "1eGtVVgs+k",
    description: "Number of segments in a translation memory",
  },
  selectLibraryItem: {
    defaultMessage: "Select {name}",
    id: "D3m/M40Gwb",
    description: "Accessible label for a glossary or memory checkbox",
  },
  moveLibrary: {
    defaultMessage: "{count, plural, one {Move # item} other {Move # items}}",
    id: "KHs82QVOnW",
    description: "Button that moves the selected glossaries and memories",
  },
  libraryStarted: {
    defaultMessage:
      "{count, plural, one {# item is importing.} other {# items are importing.}} Each shows its import progress on its own page.",
    id: "YvPXqur3eu",
    description: "Toast after glossaries and memories start importing",
  },
  libraryPartlyFailed: {
    defaultMessage:
      "{count, plural, one {# item could not be moved.} other {# items could not be moved.}}",
    id: "Yb/GYsmLa+",
    description: "Toast when some glossaries or memories could not start importing",
  },
  historyTitle: {
    defaultMessage: "Moves",
    id: "W/vHu6sp1B",
    description: "Heading of the migration history section",
  },
  historyEmpty: {
    defaultMessage: "Nothing has been moved yet.",
    id: "BGnqgc0CWO",
    description: "Shown when no migrations have run",
  },
  badgeMoving: {
    defaultMessage: "Moving",
    id: "DtzzlaqjxJ",
    description: "Status badge for a migration in progress",
  },
  badgeMoved: {
    defaultMessage: "Moved",
    id: "pYAZ2biHiM",
    description: "Status badge for a finished migration",
  },
  badgeMovedWithIssues: {
    defaultMessage: "Moved with issues",
    id: "yQ3UgCb0g+",
    description: "Status badge for a migration that finished with some failures",
  },
  badgeFailed: {
    defaultMessage: "Failed",
    id: "DnQUOGNodV",
    description: "Status badge for a failed migration",
  },
  stageQueued: {
    defaultMessage: "Waiting to start",
    id: "aSmIRDCvUD",
    description: "Progress text before a project move starts",
  },
  stageFiles: {
    defaultMessage: "Copying files: {done} of {total}",
    id: "e6Z4fiacAE",
    description: "Progress text while source files are copied",
  },
  stageTranslations: {
    defaultMessage: "Bringing translations: {done} of {total}",
    id: "/DL89OiIbD",
    description: "Progress text while translations are imported",
  },
  libraryDone: {
    defaultMessage: "Import started",
    id: "sb7c+cOZvH",
    description: "Summary of a glossary or memory move",
  },
  openTarget: {
    defaultMessage: "Open",
    id: "bpo5s5k3MM",
    description: "Link that opens the Hyperlocalise project, glossary or memory a move created",
  },
  failuresSummary: {
    defaultMessage: "{count, plural, one {# issue} other {# issues}}",
    id: "xqTRbYjSAP",
    description: "Toggle that shows the issues of a migration",
  },
  failureFile: {
    defaultMessage: "{path}: {reason}",
    id: "T6RjdkPgbE",
    description: "One failed file in a migration",
  },
  failureLocale: {
    defaultMessage: "{path} ({locale}): {reason}",
    id: "cTDlDkldGL",
    description: "One failed locale file in a migration",
  },
  reasonUnsupported: {
    defaultMessage: "format not supported yet",
    id: "Wq1cUVx8h3",
    description: "Reason a file was not moved: unsupported format",
  },
  reasonIngestFailed: {
    defaultMessage: "could not be read",
    id: "ORtiaJkDvj",
    description: "Reason a file was not moved: it could not be read into strings",
  },
  reasonIngestTimeout: {
    defaultMessage: "took too long to read",
    id: "9KLhykcvtE",
    description: "Reason a file was not moved: reading it timed out",
  },
  reasonOther: {
    defaultMessage: "could not be copied",
    id: "ECqDZhs2Lo",
    description: "Reason a file or translation was not moved, when nothing more specific is known",
  },
  errorNotConnected: {
    defaultMessage: "The connection was removed before the move started.",
    id: "7eI57M39bV",
    description: "Why a move failed: the platform was disconnected",
  },
  errorConnectionChanged: {
    defaultMessage: "A different platform was connected before the move started.",
    id: "LZNUqCmSDS",
    description: "Why a move failed: the connection changed",
  },
  errorProjectLimit: {
    defaultMessage: "Your plan's project limit was reached.",
    id: "7leloRO9Gs",
    description: "Why a move failed: the workspace hit its project limit",
  },
  errorProjectNotFound: {
    defaultMessage: "The project is no longer available.",
    id: "xVIZBUEDIP",
    description: "Why a move failed: the source project disappeared",
  },
  errorProjectDeleted: {
    defaultMessage: "The new project was deleted before the move finished.",
    id: "rqHs2clYwR",
    description: "Why a move failed: the Hyperlocalise project it was filling was deleted",
  },
  errorLimitCheckFailed: {
    defaultMessage: "Could not check your plan's project limit. Try moving it again.",
    id: "hoaVUfUDPW",
    description: "Why a move failed: the plan limit could not be checked",
  },
  errorGeneric: {
    defaultMessage: "The move stopped unexpectedly. Try moving it again.",
    id: "4FmuBgwAFG",
    description: "Why a move failed, when nothing more specific is known",
  },
});
