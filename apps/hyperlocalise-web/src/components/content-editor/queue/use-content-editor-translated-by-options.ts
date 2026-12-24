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
import { useQuery } from "@tanstack/react-query";
import { useIntl, type IntlShape } from "react-intl";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  translatedByJobQualifier,
  translatedByMemberQualifier,
} from "@/lib/projects/translations/translated-by-qualifier";

import { contentEditorTranslatedByMessages } from "./content-editor-translated-by.messages";

/** How many of the project's most recent jobs the picker offers. */
const TRANSLATED_BY_JOB_LIMIT = 20;
const TRANSLATED_BY_STALE_TIME_MS = 60_000;

export type TranslatedByOption = {
  qualifier: string;
  label: string;
  /** Set for a member, whose avatar goes before the name. */
  person?: { userId: string; avatarUrl: string | null };
};

export type TranslatedByJob = { id: string; inputPayload?: unknown };

function readRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function translatedByJobLabel(job: TranslatedByJob, intl: IntlShape) {
  const title = readRecord(readRecord(job.inputPayload)?.metadata)?.title;
  if (typeof title === "string" && title.trim()) {
    return title.trim();
  }
  return intl.formatMessage(contentEditorTranslatedByMessages.untitledJob, {
    id: job.id.slice(-6),
  });
}

/**
 * Workspace members and the project's recent jobs for the queue's "Translated by" filter. Call it
 * from content that mounts when the submenu opens, so the editor does not load them up front.
 */
export function useContentEditorTranslatedByOptions({
  organizationSlug,
  projectId,
}: {
  organizationSlug?: string;
  projectId?: string;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const enabled = Boolean(organizationSlug && projectId) && !loading;

  const membersQuery = useQuery({
    queryKey: ["content-editor-translated-by-members", organizationSlug],
    queryFn: async () => (await client.member.list(organizationSlug!)).members,
    enabled,
    staleTime: TRANSLATED_BY_STALE_TIME_MS,
  });
  const jobsQuery = useQuery({
    queryKey: ["content-editor-translated-by-jobs", organizationSlug, projectId],
    queryFn: async () =>
      (
        await client.job.listProject<TranslatedByJob>(organizationSlug!, projectId!, {
          limit: TRANSLATED_BY_JOB_LIMIT,
        })
      ).jobs,
    enabled,
    staleTime: TRANSLATED_BY_STALE_TIME_MS,
  });

  const members: TranslatedByOption[] = (membersQuery.data ?? [])
    .filter((member) => member.status === "active")
    .map((member) => ({
      qualifier: translatedByMemberQualifier(member.userId),
      label: member.displayName.trim() || member.email,
      person: { userId: member.userId, avatarUrl: member.avatarUrl },
    }));
  const jobs: TranslatedByOption[] = (jobsQuery.data ?? []).map((job) => ({
    qualifier: translatedByJobQualifier(job.id),
    label: translatedByJobLabel(job, intl),
  }));

  return {
    members,
    jobs,
    isLoading: enabled && (membersQuery.isPending || jobsQuery.isPending),
  };
}
