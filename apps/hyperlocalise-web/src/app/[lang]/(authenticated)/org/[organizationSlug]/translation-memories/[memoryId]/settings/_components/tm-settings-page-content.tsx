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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import type { MemorySettings } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";
import { MemorySettingsForm } from "@/packages/memories/setting-suggestions/memory-settings-form";
import { memorySettingsMessages as messages } from "@/packages/memories/setting-suggestions/memory-settings.messages";

import { useUnsavedChangesLeaveGuard } from "../../../../_components/unsaved-changes-leave-guard";
import { memoryLocaleOptions } from "@/packages/memories/describing-entries/memory-locale-options";

function tmSettingsQueryKey(organizationSlug: string, memoryId: string) {
  return ["translation-memory-settings", organizationSlug, memoryId];
}

/** Saves the settings, and asks before the person leaves with unsaved ones. */
function WorkspaceMemorySettingsForm({
  organizationSlug,
  memoryId,
  localeCoverage,
  settings,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  settings: MemorySettings;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [isDirty, setIsDirty] = useState(false);
  const { leaveGuardDialog } = useUnsavedChangesLeaveGuard(isDirty);

  const save = async (changes: Partial<MemorySettings>) => {
    try {
      const body = await client.memory.updateSettings(organizationSlug, memoryId, changes);
      queryClient.setQueryData(tmSettingsQueryKey(organizationSlug, memoryId), body.settings);
      return body.settings;
    } catch (error) {
      const fallback = intl.formatMessage(messages.saveFailed);
      throw new Error(goSvcErrorMessage(error, fallback), { cause: error });
    }
  };

  return (
    <>
      <MemorySettingsForm
        settings={settings}
        locales={memoryLocaleOptions(localeCoverage)}
        onSave={save}
        onDirtyChange={setIsDirty}
      />
      {leaveGuardDialog}
    </>
  );
}

/** How a translation memory makes suggestions in the editor, and what projects add to it. */
export function TmSettingsPageContent({
  organizationSlug,
  memoryId,
}: {
  organizationSlug: string;
  memoryId: string;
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
        fallbackMessage: intl.formatMessage(messages.loadFailedTitle),
      }),
  });
  const memory = memoryQuery.data;
  const canEdit = memory?.capabilities?.edit.allowed ?? false;
  const settingsQuery = useQuery({
    queryKey: tmSettingsQueryKey(organizationSlug, memoryId),
    enabled: !loading && canEdit,
    queryFn: async ({ signal }) =>
      (await client.memory.getSettings(organizationSlug, memoryId, { signal })).settings,
  });
  const failed = [memoryQuery, settingsQuery].find((query) => query.isError && !query.data);

  let content;
  if (failed) {
    content = (
      <LoadError
        titleTagName="h2"
        title={<FormattedMessage {...messages.loadFailedTitle} />}
        description={goSvcErrorMessage(failed.error, "")}
        retrying={failed.isFetching}
        onRetry={() => void failed.refetch()}
      />
    );
  } else if (memory && !canEdit) {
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
  } else if (memory && settingsQuery.data) {
    content = (
      <WorkspaceMemorySettingsForm
        key={memoryId}
        organizationSlug={organizationSlug}
        memoryId={memoryId}
        localeCoverage={memory.localeCoverage}
        settings={settingsQuery.data}
      />
    );
  } else {
    content = (
      <Box
        display="grid"
        spacing="2u"
        role="status"
        aria-label={intl.formatMessage(messages.loading)}
      >
        <Skeleton height={36} width="full" />
        <Skeleton height={36} width="full" />
      </Box>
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
      data-testid="page-translation-memory-settings"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.back} />,
          link: <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}`} />,
        }}
        title={<FormattedMessage {...messages.title} />}
        description={memory?.name}
      />
      {content}
    </Box>
  );
}
