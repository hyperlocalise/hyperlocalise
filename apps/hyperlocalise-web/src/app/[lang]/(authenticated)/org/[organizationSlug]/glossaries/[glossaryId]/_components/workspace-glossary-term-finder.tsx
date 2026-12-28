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
import { useState } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { GlossaryProjectRecord } from "@/lib/glossary/glossary-api.schema";
import type { GlossaryTermCandidatesResponse } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { glossaryFindTermsMessages as messages } from "@/packages/glossaries/finding-terms/glossary-find-terms.messages";
import { GlossaryTermFinder } from "@/packages/glossaries/finding-terms/glossary-term-finder";
import {
  DEFAULT_GLOSSARY_TERM_SEARCH,
  type LoadedPart,
} from "@/packages/glossaries/finding-terms/glossary-term-search";

import { invalidateGlossaryContents } from "./invalidate-glossary";

/** The most files go-svc lists at once. */
const FILE_LIMIT = 1000;

function loadedPart<Data>(
  query: UseQueryResult<Data>,
  reason: (error: Error) => string,
): LoadedPart<Data> {
  return {
    data: query.data,
    error: query.isError ? reason(query.error) : null,
    loading: query.isFetching,
    onRetry: () => void query.refetch(),
  };
}

/** `GlossaryTermFinder` for one glossary and the projects linked to it. */
export function WorkspaceGlossaryTermFinder({
  organizationSlug,
  glossaryId,
  projectsQuery,
  canReview,
  onManageProjects,
}: {
  organizationSlug: string;
  glossaryId: string;
  projectsQuery: UseQueryResult<GlossaryProjectRecord[]>;
  canReview: boolean;
  onManageProjects?: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [search, setSearch] = useState(DEFAULT_GLOSSARY_TERM_SEARCH);
  const [ignoredOpen, setIgnoredOpen] = useState(false);

  const projects = projectsQuery.data ?? [];
  // The picked project may have been unlinked since.
  const projectId = projects.find((project) => project.projectId === search.projectId)?.projectId;
  const sourcePath = projectId ? search.sourcePath : null;
  const { minOccurrences, maxWords } = search;

  const candidatesQuery = useQuery({
    queryKey: [
      "glossary-term-candidates",
      organizationSlug,
      glossaryId,
      projectId,
      sourcePath,
      minOccurrences,
      maxWords,
    ],
    enabled: projects.length > 0,
    queryFn: ({ signal }) =>
      goSvcClient.glossary.termCandidates.find(
        organizationSlug,
        glossaryId,
        {
          minOccurrences,
          maxWords,
          ...(projectId ? { projectId } : {}),
          ...(sourcePath ? { sourcePath } : {}),
        },
        { signal },
      ),
    placeholderData: keepPreviousData,
  });
  const filesQuery = useQuery({
    queryKey: ["glossary-find-terms-files", organizationSlug, projectId],
    enabled: projectId !== undefined,
    queryFn: async ({ signal }) => {
      const { files } = await goSvcClient.project.files(
        organizationSlug,
        projectId!,
        { limit: FILE_LIMIT, resourceType: "file" },
        { signal },
      );
      return [...new Set(files.map((file) => file.sourcePath))];
    },
  });
  const ignoredQuery = useQuery({
    queryKey: ["glossary-ignored-terms", organizationSlug, glossaryId],
    enabled: ignoredOpen,
    queryFn: ({ signal }) =>
      goSvcClient.glossary.termCandidates.ignored(organizationSlug, glossaryId, { signal }),
  });

  /** Takes handled terms off the list at once. The search that follows fills it up again. */
  const removeFromList = (terms: readonly string[]) => {
    const handled = new Set(terms);
    queryClient.setQueriesData<GlossaryTermCandidatesResponse>(
      { queryKey: ["glossary-term-candidates", organizationSlug, glossaryId] },
      (data) => {
        if (!data) return data;
        const candidates = data.candidates.filter(({ term }) => !handled.has(term));
        const removed = data.candidates.length - candidates.length;
        return { ...data, candidates, total: data.total - removed };
      },
    );
  };
  const invalidate = () => invalidateGlossaryContents(queryClient, organizationSlug, glossaryId);

  const { termCandidates } = goSvcClient.glossary;
  const reason = (error: Error) => goSvcErrorMessage(error, "");
  return (
    <GlossaryTermFinder
      projects={loadedPart(projectsQuery, (error) => error.message)}
      search={search}
      onSearchChange={setSearch}
      files={filesQuery.data ?? []}
      filesFailed={filesQuery.isError}
      found={loadedPart(candidatesQuery, reason)}
      outdated={candidatesQuery.isPlaceholderData}
      canReview={canReview}
      onManageProjects={onManageProjects}
      onAdd={async (terms) => {
        try {
          const added = await termCandidates.accept(organizationSlug, glossaryId, terms);
          removeFromList(terms);
          return added;
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.addFailed)));
        } finally {
          void invalidate();
        }
      }}
      onIgnore={async (terms) => {
        try {
          await termCandidates.ignore(organizationSlug, glossaryId, terms);
          removeFromList(terms);
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.ignoreFailed)));
        } finally {
          void invalidate();
        }
      }}
      onRestore={async (terms) => {
        try {
          await termCandidates.restore(organizationSlug, glossaryId, terms);
        } catch (error) {
          void invalidate();
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.restoreFailed)));
        }
        await invalidate();
      }}
      ignoredOpen={ignoredOpen}
      onIgnoredOpenChange={setIgnoredOpen}
      ignored={{ ...loadedPart(ignoredQuery, reason), data: ignoredQuery.data?.terms }}
    />
  );
}
