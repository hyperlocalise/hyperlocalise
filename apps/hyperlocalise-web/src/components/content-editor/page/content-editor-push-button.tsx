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
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import {
  attemptCatPageNavigation,
  type ContentEditorPageNavigationGuardRef,
} from "@/components/content-editor/workspace/content-editor-page-navigation-guard";
import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { buildAutomationsDetailHref } from "@/lib/navigation/workspace-automation-editor-tab";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import { isContentEditorAllFilesSourcePath } from "@/lib/projects/content-editor-all-files";

import {
  contentEditorPushDialogCandidates,
  contentEditorToolbarShowsIntegration,
} from "@/packages/content-editor/pushing-to-tools/push-candidates";
import type {
  ContentEditorPushCandidate,
  ContentEditorPushItem,
} from "@/packages/content-editor/pushing-to-tools/push-tool";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { ContentEditorPushDialog } from "./content-editor-push-dialog";

export type ContentEditorPushButtonProps = {
  organizationSlug: string;
  projectId: string;
  canManageAutomations: boolean;
  sourcePath?: string | null;
  pageNavigationGuardRef?: ContentEditorPageNavigationGuardRef;
};

/** Sends approved translations to a connected tool. It shows when an automation reads the file. */
export function ContentEditorPushButton<
  Item extends ContentEditorPushItem,
  Candidate extends ContentEditorPushCandidate,
>({
  connector,
  organizationSlug,
  projectId,
  canManageAutomations,
  sourcePath = null,
  pageNavigationGuardRef,
}: ContentEditorPushButtonProps & { connector: ContentEditorPushConnector<Item, Candidate> }) {
  const intl = useIntl();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [dialogOpen, setDialogOpen] = useState(false);
  const { messages, isSourcePath, ingestCandidates, pushCandidates } = connector;
  const openSourcePath = isContentEditorAllFilesSourcePath(sourcePath) ? null : sourcePath;
  const enabled =
    canManageAutomations &&
    Boolean(openSourcePath && (!isSourcePath || isSourcePath(openSourcePath)));

  const ingestCandidatesQuery = useQuery({
    queryKey: ingestCandidates.queryKey(organizationSlug, projectId, openSourcePath),
    queryFn: () =>
      ingestCandidates.fetch({ organizationSlug, projectId, sourcePath: openSourcePath }),
    enabled,
  });
  const pushCandidatesQuery = useQuery({
    queryKey: pushCandidates.queryKey(organizationSlug, projectId, openSourcePath),
    queryFn: () =>
      pushCandidates.fetch({ organizationSlug, projectId, sourcePath: openSourcePath }),
    enabled,
  });

  const pushMutation = useMutation({
    mutationFn: connector.queuePush,
    onMutate: failure.clear,
    onSuccess: (_data, { automationId }) => {
      // The run history opens next, but people may stay to save what they typed.
      done.show(intl.formatMessage(messages.queued));
      setDialogOpen(false);
      connector.invalidate(queryClient, organizationSlug, projectId);
      void queryClient.invalidateQueries({
        queryKey: ["workspace-automation", organizationSlug, automationId],
      });
      const href = buildAutomationsDetailHref(organizationSlug, {
        automationId,
        projectId,
        tab: "history",
      });
      attemptCatPageNavigation(pageNavigationGuardRef, () => {
        router.push(href);
      });
    },
    onError: () => {
      failure.show(intl.formatMessage(messages.failed));
    },
  });

  if (!canManageAutomations) return null;
  // It goes while a push runs, but first it says that the push is queued.
  if (!contentEditorToolbarShowsIntegration(ingestCandidatesQuery.data) && !done.labelAt()) {
    return null;
  }

  const candidates = contentEditorPushDialogCandidates({
    ingestCandidates: ingestCandidatesQuery.data,
    pushCandidates: pushCandidatesQuery.data,
    pushQueryFailed: pushCandidatesQuery.isError,
  });

  return (
    <>
      <Button
        type="button"
        size="sm"
        pending={pushMutation.isPending}
        done={done.labelAt()}
        disabled={pushCandidatesQuery.isLoading || candidates.length === 0}
        onClick={() => {
          failure.clear();
          setDialogOpen(true);
        }}
      >
        <ConnectorLogo logo={connector.logo} />
        {intl.formatMessage(messages.button)}
      </Button>
      <ContentEditorPushDialog
        connector={connector}
        open={dialogOpen}
        organizationSlug={organizationSlug}
        sourcePath={openSourcePath}
        candidates={candidates}
        pending={pushMutation.isPending}
        failure={failure.notice}
        logo={<ConnectorLogo logo={connector.logo} colored />}
        onOpenChange={setDialogOpen}
        onConfirm={(input) => pushMutation.mutate({ organizationSlug, ...input })}
      />
    </>
  );
}

function ConnectorLogo({
  logo,
  colored = false,
}: {
  logo: ContentEditorPushConnector["logo"];
  /** In the colors of the brand, which don't work on a filled button. */
  colored?: boolean;
}) {
  return "src" in logo ? (
    <IntegrationLogo src={logo.src} className="size-4" />
  ) : (
    <SimpleBrandIcon
      icon={logo.icon}
      colored={colored}
      className="size-4"
      opacity={1}
      data-icon="inline-start"
    />
  );
}
