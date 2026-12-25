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

import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import { JOB_STATUS_KINDS, type JobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import { getJobStatusMessage } from "@/packages/jobs/tracking-jobs/job-status.messages";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import type { ProjectFileStatus } from "./project-files-tree-decoration";
import { translationAsSourceSentMarkMessages as messages } from "./translation-as-source-sent-mark.messages";

/** Longer project names are cut in the row's mark; the tooltip has the whole name. */
const MARK_PROJECT_NAME_MAX_LENGTH = 24;

/**
 * Whether the Files page marks sent and received files: in projects that store their own files,
 * on the default branch only, since sends go between default branches.
 */
export function showsTranslationSourceMarks(projectId: string, branch: string | null): boolean {
  return (
    !parseProviderProjectId(projectId) &&
    resolvedProjectBranchName(branch) === DEFAULT_PROJECT_BRANCH_NAME
  );
}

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

export function translationAsSourceReceiptsQueryKey(organizationSlug: string, projectId: string) {
  return ["project-translation-source-received", organizationSlug, projectId] as const;
}

/** The project's files sent here from another project, by path. */
export async function fetchTranslationAsSourceReceipts(
  organizationSlug: string,
  projectId: string,
): Promise<Map<string, TranslationAsSourceReceipt>> {
  const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files[
    "translation-source"
  ].received.$get({ param: { organizationSlug, projectId } });
  if (response.status !== 200) {
    throw await readApiResponseError(response, "Couldn't load received files");
  }
  const body = await response.json();
  return new Map(body.received.map((receipt) => [receipt.sourcePath, receipt]));
}

export function translationAsSourceSendsQueryKey(organizationSlug: string, projectId: string) {
  return ["project-translation-source-sends", organizationSlug, projectId] as const;
}

/** The project's files that were sent to another project, by path. */
export async function fetchTranslationAsSourceSends(
  organizationSlug: string,
  projectId: string,
): Promise<Map<string, TranslationAsSourceSend[]>> {
  const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files[
    "translation-source"
  ].sent.$get({ param: { organizationSlug, projectId } });
  if (response.status !== 200) {
    throw await readApiResponseError(response, "Couldn't load sent files");
  }
  const body = await response.json();
  const sendsByPath = new Map<string, TranslationAsSourceSend[]>();
  for (const send of body.sends) {
    sendsByPath.set(send.sourcePath, [...(sendsByPath.get(send.sourcePath) ?? []), send]);
  }
  return sendsByPath;
}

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
export function receivedLine(receipt: TranslationAsSourceReceipt, intl: IntlShape) {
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
export function sentLine(send: TranslationAsSourceSend, intl: IntlShape) {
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
