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
import type { ReactElement } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";

import type { AlignFilesActions } from "./align-files";
import { alignFilesPageMessages as messages } from "./align-files-page.messages";
import { AlignFilesForm } from "./choosing-files/align-files-form";
import { AlignedPairs } from "./correcting-pairs/aligned-pairs";
import type { AlignFilesStore } from "./store/align-files-store";
import { AlignFilesStoreProvider, useAlignFilesStore } from "./store/align-files-store-context";

const AlignFilesSteps = observer(function AlignFilesSteps({
  localeCoverage,
  onAlign,
  onImport,
}: AlignFilesActions & { localeCoverage: string[] }) {
  const store = useAlignFilesStore();
  return store.pairs ? (
    <AlignedPairs onImport={onImport} />
  ) : (
    <AlignFilesForm localeCoverage={localeCoverage} onAlign={onAlign} />
  );
});

/** Pairs the texts of a file and its translation, and imports the pairs into a memory. */
export function AlignFilesPage({
  memory,
  isLoading,
  loadError,
  isRetrying,
  onRetry,
  memoryLink,
  onAlign,
  onImport,
  store,
}: AlignFilesActions & {
  /** Null while it loads and when it did not. */
  memory: { id: string; name: string; localeCoverage: string[]; canEdit: boolean } | null;
  isLoading: boolean;
  /** Why the memory did not load. */
  loadError?: string;
  isRetrying: boolean;
  onRetry: () => void;
  /** Back to the memory. */
  memoryLink: ReactElement;
  /** Stories and tests can pass a store that is already in the state they show. */
  store?: AlignFilesStore;
}) {
  const intl = useIntl();

  let content;
  if (isLoading) {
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
        description={loadError}
        retrying={isRetrying}
        onRetry={onRetry}
      />
    );
  } else if (!memory.canEdit) {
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
      <AlignFilesStoreProvider
        key={memory.id}
        store={store}
        sourceLocale={memory.localeCoverage[0] ?? "en-US"}
        // No guess for a new memory: a wrong language would be saved with every entry.
        targetLocale={memory.localeCoverage[1] ?? ""}
      >
        <AlignFilesSteps
          localeCoverage={memory.localeCoverage}
          onAlign={onAlign}
          onImport={onImport}
        />
      </AlignFilesStoreProvider>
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
          link: memoryLink,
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
