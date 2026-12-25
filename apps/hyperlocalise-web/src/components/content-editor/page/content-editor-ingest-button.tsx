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
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { DownloadSimpleIcon } from "@phosphor-icons/react";

import { useDoneMark } from "@/components/ui/done-mark";
import { useFailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  attemptCatPageNavigation,
  type ContentEditorPageNavigationGuardRef,
} from "@/components/content-editor/workspace/content-editor-page-navigation-guard";
import { queueAutomationIngestRun } from "@/lib/agents/queue-automation-ingest-run";
import { buildAutomationsDetailHref } from "@/lib/navigation/workspace-automation-editor-tab";
import { useOrgRouter } from "@/lib/navigation/use-org-router";

import { contentEditorIngestButtonMessages as messages } from "./content-editor-ingest-button.messages";

export type ContentEditorIngestCandidate = {
  automationId: string;
  name: string;
  runInProgress: boolean;
};

export function ContentEditorIngestButton({
  organizationSlug,
  projectId,
  canManageAutomations,
  queryKey,
  fetchCandidates,
  invalidateKeys,
  icon,
  pageNavigationGuardRef,
}: {
  organizationSlug: string;
  projectId: string;
  canManageAutomations: boolean;
  queryKey: readonly unknown[];
  fetchCandidates: () => Promise<ContentEditorIngestCandidate[]>;
  invalidateKeys: readonly (readonly unknown[])[];
  icon: ReactNode;
  pageNavigationGuardRef?: ContentEditorPageNavigationGuardRef;
}) {
  const intl = useIntl();
  const router = useOrgRouter();
  const queryClient = useQueryClient();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);

  const candidatesQuery = useQuery({
    queryKey,
    queryFn: fetchCandidates,
    enabled: canManageAutomations,
  });

  const navigateToRunHistory = (automationId: string) => {
    const href = buildAutomationsDetailHref(organizationSlug, {
      automationId,
      projectId,
      tab: "history",
    });
    attemptCatPageNavigation(pageNavigationGuardRef, () => {
      router.push(href);
    });
  };

  const ingestMutation = useMutation({
    mutationFn: (automationId: string) =>
      queueAutomationIngestRun({ organizationSlug, automationId }),
    onSuccess: (_data, automationId) => {
      // The run history opens next, but people may stay to save what they typed.
      done.show(intl.formatMessage(messages.ingestQueued));
      setDialogOpen(false);
      for (const key of invalidateKeys) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
      void queryClient.invalidateQueries({
        queryKey: ["workspace-automation", organizationSlug, automationId],
      });
      navigateToRunHistory(automationId);
    },
    onMutate: failure.clear,
    onError: (error) => {
      failure.show(intl.formatMessage(messages.ingestFailed), error);
    },
  });

  if (!canManageAutomations) {
    return null;
  }

  const candidates = candidatesQuery.data ?? [];
  if (candidates.length === 0) {
    return null;
  }

  const idleCandidates = candidates.filter((candidate) => !candidate.runInProgress);
  // Another person may have started the chosen one while the dialog was open.
  const chosen = idleCandidates.find((candidate) => candidate.automationId === chosenId);
  const isPending = ingestMutation.isPending;
  const ingestLabel = intl.formatMessage(messages.ingestButton);

  const queueOrPick = () => {
    if (idleCandidates.length === 1) {
      ingestMutation.mutate(idleCandidates[0].automationId);
      return;
    }
    failure.clear();
    setChosenId(null);
    setDialogOpen(true);
  };

  return (
    <>
      <Box maxWidth="step">
        <WithFailureNotice notice={dialogOpen ? null : failure.notice}>
          <Button
            type="button"
            size="sm"
            variant="outline"
            pending={isPending}
            done={done.labelAt()}
            disabled={idleCandidates.length === 0}
            onClick={queueOrPick}
          >
            {icon}
            {ingestLabel}
          </Button>
        </WithFailureNotice>
      </Box>
      <FormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        size="lg"
        title={intl.formatMessage(messages.chooseAutomationTitle)}
        description={intl.formatMessage(messages.chooseAutomationDescription)}
        showDescription
        failure={dialogOpen ? failure.notice : null}
        submitLabel={ingestLabel}
        submitIcon={<DownloadSimpleIcon data-icon="inline-start" />}
        submitDisabled={!chosen}
        pending={isPending}
        onSubmit={() => {
          if (chosen) ingestMutation.mutate(chosen.automationId);
        }}
      >
        <RadioGroup
          variant="menu"
          aria-label={intl.formatMessage(messages.chooseAutomationTitle)}
          value={chosen?.automationId ?? null}
          disabled={isPending}
          onValueChange={setChosenId}
        >
          {candidates.map((candidate) => (
            <RadioGroupItem
              key={candidate.automationId}
              value={candidate.automationId}
              icon={icon}
              disabled={candidate.runInProgress}
              trailing={
                candidate.runInProgress ? (
                  <StatusBadge status="running">
                    {intl.formatMessage(messages.automationRunning)}
                  </StatusBadge>
                ) : null
              }
            >
              {candidate.name}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </FormDialog>
    </>
  );
}
