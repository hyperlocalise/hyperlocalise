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
import { ClockCounterClockwiseIcon, GitBranchIcon } from "@phosphor-icons/react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { apiClient } from "@/lib/api-client-instance";

import { workflowPastSyncPickerMessages as messages } from "./workflow-past-sync-picker.messages";

/** A past sync or upload of a project, as the batches route lists it. */
export type PastSyncBatch = {
  id: string;
  source: string | null;
  commit: string | null;
  branch: string;
  createdAt: string;
  fileCount: number;
};

const SHORT_COMMIT_LENGTH = 7;
const SYNC_SOURCES = new Set(["content_sync", "gitlab_content_sync", "github_automation"]);

/** Where a batch's files came from, in words; an unlisted source reads as its own name. */
function sourceLabel(intl: IntlShape, source: string | null): string {
  if (!source) return intl.formatMessage(messages.sourceUpload);
  if (SYNC_SOURCES.has(source)) return intl.formatMessage(messages.sourceSync);
  if (source === "files_page") return intl.formatMessage(messages.sourceFilesPage);
  const words = source.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

async function listBatches(
  organizationSlug: string,
  projectId: string,
  signal: AbortSignal,
): Promise<PastSyncBatch[]> {
  const response = await apiClient.api.orgs[":organizationSlug"]["visual-workflow-batches"].$get(
    { param: { organizationSlug }, query: { projectId } },
    { init: { signal } },
  );
  if (response.status !== 200) throw new Error("past_syncs_unavailable");
  return (await response.json()).batches;
}

async function readTriggerData(input: {
  organizationSlug: string;
  projectId: string;
  batchId: string;
  visualWorkflowId?: string;
}): Promise<Record<string, unknown>> {
  const response = await apiClient.api.orgs[":organizationSlug"]["visual-workflow-batches"][
    ":batchId"
  ]["trigger-data"].$get({
    param: { organizationSlug: input.organizationSlug, batchId: input.batchId },
    query: {
      projectId: input.projectId,
      ...(input.visualWorkflowId ? { workflowId: input.visualWorkflowId } : {}),
    },
  });
  if (response.status !== 200) throw new Error("past_sync_unavailable");
  return (await response.json()).triggerData as Record<string, unknown>;
}

/**
 * "Try with a past sync" on a Source upload trigger's Test tab: the project's recent syncs and
 * uploads, each as where it came from, its branch and commit, how many files and when. Picking
 * one loads what a run for it would have been started with as the trigger's test data.
 */
export function WorkflowPastSyncPicker({
  organizationSlug,
  projectId,
  visualWorkflowId,
  onLoad,
}: {
  organizationSlug: string;
  /** The project whose syncs and uploads are listed; none asks for one. */
  projectId?: string;
  /** The saved workflow, whose trigger settings leave out the files a real run would leave out. */
  visualWorkflowId?: string;
  onLoad: (triggerData: Record<string, unknown>) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [loadedCount, setLoadedCount] = useState<number | null>(null);

  const batches = useQuery({
    queryKey: ["visual-workflow-batches", organizationSlug, projectId],
    enabled: open && Boolean(projectId),
    queryFn: ({ signal }) => listBatches(organizationSlug, projectId!, signal),
  });
  const use = useMutation({
    mutationFn: (batchId: string) =>
      readTriggerData({ organizationSlug, projectId: projectId!, batchId, visualWorkflowId }),
    onSuccess: (triggerData) => {
      const files = triggerData.files;
      setLoadedCount(Array.isArray(files) ? files.length : 0);
      setOpen(false);
      onLoad(triggerData);
    },
  });

  return (
    <Box display="grid" spacing="1u" data-slot="past-sync-picker">
      <Box>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={open}
          onClick={() => {
            setOpen((current) => !current);
            setLoadedCount(null);
            use.reset();
          }}
        >
          <ClockCounterClockwiseIcon data-icon="inline-start" aria-hidden />
          <FormattedMessage {...messages.open} />
        </Button>
      </Box>
      {loadedCount !== null && !open ? (
        <Text size="xsmall" tone="subtle" role="status">
          {loadedCount > 0 ? (
            <FormattedMessage {...messages.loaded} values={{ count: loadedCount }} />
          ) : (
            <FormattedMessage {...messages.noFilesLeft} />
          )}
        </Text>
      ) : null}
      {open ? (
        <Box display="grid" spacing="1u" borderRadius="medium" border="standard" padding="1.5u">
          <Box display="grid" spacing="0.25u">
            <Text size="small" weight="medium">
              <FormattedMessage {...messages.heading} />
            </Text>
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.help} />
            </Text>
          </Box>
          {!projectId ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.needsProject} />
            </Text>
          ) : batches.isPending ? (
            <Spinner aria-label={intl.formatMessage(messages.loading)} />
          ) : batches.isError ? (
            <Text size="small" tone="critical" role="alert">
              <FormattedMessage {...messages.loadFailed} />
            </Text>
          ) : batches.data.length === 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.empty} />
            </Text>
          ) : (
            <ScrollArea overscroll="contain" maxHeight="medium">
              <List spacing="0.5u">
                {batches.data.map((batch) => {
                  const source = sourceLabel(intl, batch.source);
                  const files = intl.formatMessage(messages.fileCount, { count: batch.fileCount });
                  const when = intl.formatDate(batch.createdAt, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  });
                  return (
                    <Box tagName="li" key={batch.id}>
                      <button
                        type="button"
                        disabled={use.isPending}
                        aria-label={intl.formatMessage(messages.useBatch, { source, files, when })}
                        className="grid w-full gap-0.5 rounded-md px-2 py-1.5 text-start text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-50"
                        onClick={() => use.mutate(batch.id)}
                      >
                        <Row
                          tagName="span"
                          spacing="0.75u"
                          alignY="center"
                          width="auto"
                          minWidth="0"
                        >
                          <Text tagName="span" lineClamp={1} weight="medium" size="inherit">
                            {source}
                          </Text>
                          <Row
                            tagName="span"
                            spacing="0.5u"
                            alignY="center"
                            textSize="xsmall"
                            textTone="subtle"
                            width="auto"
                            minWidth="0"
                          >
                            <GitBranchIcon className="size-3.5 shrink-0" aria-hidden />
                            <Text tagName="span" lineClamp={1} size="inherit">
                              {batch.branch}
                            </Text>
                            {batch.commit ? (
                              <Text tagName="span" font="mono" size="inherit">
                                {batch.commit.slice(0, SHORT_COMMIT_LENGTH)}
                              </Text>
                            ) : null}
                          </Row>
                        </Row>
                        <Text tagName="span" size="xsmall" tone="subtle">
                          {files} · {when}
                        </Text>
                      </button>
                    </Box>
                  );
                })}
              </List>
            </ScrollArea>
          )}
          {use.isError ? (
            <Text size="small" tone="critical" role="alert">
              <FormattedMessage {...messages.useFailed} />
            </Text>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
}
