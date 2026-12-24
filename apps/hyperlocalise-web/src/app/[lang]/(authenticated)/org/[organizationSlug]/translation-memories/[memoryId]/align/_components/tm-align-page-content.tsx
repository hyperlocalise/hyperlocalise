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
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";

import type { TmAlignStore } from "../store/tm-align-store";
import { TmAlignStoreProvider, useTmAlignStore } from "../store/tm-align-store-context";
import { TmAlignFilesForm } from "./tm-align-files-form";
import { TmAlignPairs } from "./tm-align-pairs";
import { tmAlignPageMessages as messages } from "./tm-align-page.messages";

const TmAlignSteps = observer(function TmAlignSteps(props: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
}) {
  const store = useTmAlignStore();
  return store.pairs ? (
    <TmAlignPairs organizationSlug={props.organizationSlug} memoryId={props.memoryId} />
  ) : (
    <TmAlignFilesForm {...props} />
  );
});

export function TmAlignPageContent({
  organizationSlug,
  memoryId,
  store,
}: {
  organizationSlug: string;
  memoryId: string;
  store?: TmAlignStore;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const memoryQuery = useQuery({
    queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
    enabled: !loading,
    queryFn: ({ signal }) =>
      fetchTranslationMemory({
        client,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.loadFailedDescription),
      }),
  });
  const memory = memoryQuery.data;

  let content;
  if (memoryQuery.isPending) {
    content = (
      <Box
        display="grid"
        spacing="2u"
        role="status"
        aria-label={intl.formatMessage(messages.loading)}
      >
        <Skeleton height={36} width="full" />
        <Skeleton height={8} width={48} />
      </Box>
    );
  } else if (!memory) {
    content = (
      <LoadError
        titleTagName="h2"
        title={<FormattedMessage {...messages.loadFailedTitle} />}
        description={memoryQuery.error?.message}
        retrying={memoryQuery.isFetching}
        onRetry={() => void memoryQuery.refetch()}
      />
    );
  } else if (!memory.capabilities?.edit.allowed) {
    content = (
      <Empty frame="outline">
        <EmptyHeader>
          <EmptyTitle>
            <FormattedMessage {...messages.readOnlyTitle} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.readOnlyDescription} />
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  } else {
    content = (
      <TmAlignStoreProvider
        key={memoryId}
        store={store}
        sourceLocale={memory.localeCoverage[0] ?? "en-US"}
        // No guess for a new memory: a wrong language would be saved with every entry.
        targetLocale={memory.localeCoverage[1] ?? ""}
      >
        <TmAlignSteps
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          localeCoverage={memory.localeCoverage}
        />
      </TmAlignStoreProvider>
    );
  }

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="wide"
      display="flex"
      flexDirection="column"
      spacing="3u"
      data-testid="page-translation-memory-align"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.back} />,
          link: <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}`} />,
        }}
        title={<FormattedMessage {...messages.title} />}
        description={
          memory ? (
            <FormattedMessage {...messages.description} values={{ memory: memory.name }} />
          ) : undefined
        }
      />
      {content}
    </Box>
  );
}
