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
import type { IntlShape } from "react-intl";

import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { JOB_STATUS_KINDS, type JobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import { getJobStatusMessage } from "@/packages/jobs/tracking-jobs/job-status.messages";

import type { ProjectFileStatus } from "./arranging-rows/project-files-tree-decoration";
import { sentFilesMessages as messages } from "./sent-files.messages";

/** Longer project names are cut in the row's mark; the tooltip has the whole name. */
const MARK_PROJECT_NAME_MAX_LENGTH = 24;

/** The last send of a file to one project, as the Files page lists it. */
export type TranslationAsSourceSend = {
  sourcePath: string;
  destinationProjectId: string;
  destinationProjectName: string;
  locale: string;
  sentAt: string;
  changedSinceSent: boolean;
  /** A file added there since replaced this send. */
  replacedInDestination: boolean;
};

/** A file of this project whose newest version was sent here from another project. */
export type TranslationAsSourceReceipt = {
  sourcePath: string;
  /** Null when this person cannot open the project it came from. */
  fromProjectName: string | null;
  locale: string;
  receivedAt: string;
  /** The version this send replaced, when it did not come from the same file. */
  replaced: { addedAt: string; addedBy: string | null } | null;
  /** The send was made by the app, not by a person. */
  sentAutomatically: boolean;
};

/**
 * What the row of a file says when it was sent here from another project ("From …") or sent to other
 * projects: "Sent", or "Changed since sent" while any of those projects has an older version than a
 * send now would give. The file's latest job status comes first when it has one. The tooltip says
 * where the file came from and names each project it was sent to, after the file's own `metadata`
 * line.
 */
export function describeTranslationAsSourceSends(
  sends: readonly TranslationAsSourceSend[],
  file: { jobStatus: JobStatus | null; metadata: string },
  intl: IntlShape,
  receipt?: TranslationAsSourceReceipt,
): ProjectFileStatus {
  const changed = sends.some((send) => send.changedSinceSent);
  const replacedIn = sends.find((send) => send.replacedInDestination);
  const sent = replacedIn
    ? intl.formatMessage(messages.replacedIn, {
        project: shortProjectName(replacedIn.destinationProjectName),
      })
    : sends.length > 0
      ? intl.formatMessage(changed ? messages.changedSinceSent : messages.sent)
      : null;
  const jobMark = file.jobStatus ? JOB_STATUS_KINDS[file.jobStatus] : undefined;
  const isOutOfDate = changed || replacedIn !== undefined;
  return {
    // A failed job needs someone before an old copy does.
    mark: isOutOfDate && jobMark !== "failed" ? "problem" : jobMark,
    text: [
      file.jobStatus ? intl.formatMessage(getJobStatusMessage(file.jobStatus)) : null,
      receipt ? receivedMark(receipt, intl) : null,
      sent,
    ]
      .filter(Boolean)
      .join(" · "),
    detail: [
      file.metadata,
      receipt ? receivedLine(receipt, intl) : null,
      ...sends.map((send) => sentLine(send, intl)),
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

function shortProjectName(name: string) {
  return name.length > MARK_PROJECT_NAME_MAX_LENGTH
    ? `${name.slice(0, MARK_PROJECT_NAME_MAX_LENGTH - 1)}…`
    : name;
}

function receivedMark(receipt: TranslationAsSourceReceipt, intl: IntlShape) {
  return receipt.fromProjectName === null
    ? intl.formatMessage(messages.fromAnotherProject)
    : intl.formatMessage(messages.fromProject, {
        project: shortProjectName(receipt.fromProjectName),
      });
}

/** Where the file's newest version came from, and when. */
function receivedLine(receipt: TranslationAsSourceReceipt, intl: IntlShape) {
  const date = intl.formatDate(receipt.receivedAt, { dateStyle: "medium", timeStyle: "short" });
  const line =
    receipt.fromProjectName === null
      ? intl.formatMessage(
          receipt.sentAutomatically
            ? messages.sentHereAutomaticallyFromAnotherProject
            : messages.sentHereFromAnotherProject,
          { date },
        )
      : intl.formatMessage(
          receipt.sentAutomatically ? messages.sentHereAutomaticallyFrom : messages.sentHereFrom,
          { project: receipt.fromProjectName, date },
        );
  if (!receipt.replaced) {
    return line;
  }
  const replacedDate = intl.formatDate(receipt.replaced.addedAt, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const replaced = receipt.replaced.addedBy
    ? intl.formatMessage(messages.replacedUploadedBy, {
        person: receipt.replaced.addedBy,
        date: replacedDate,
      })
    : intl.formatMessage(messages.replacedAdded, { date: replacedDate });
  return `${line} ${replaced}`;
}

/** When the file was last sent to the project, and whether it has changed since. */
function sentLine(send: TranslationAsSourceSend, intl: IntlShape) {
  const message = send.replacedInDestination
    ? messages.sentToReplaced
    : send.changedSinceSent
      ? messages.sentToChanged
      : messages.sentTo;
  return intl.formatMessage(message, {
    project: send.destinationProjectName,
    date: intl.formatDate(send.sentAt, { dateStyle: "medium", timeStyle: "short" }),
    language: formatLocaleDisplayName(intl, send.locale),
  });
}
