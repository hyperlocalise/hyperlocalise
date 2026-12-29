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
import { useState } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import { pastSyncPickerMessages as messages } from "./past-sync-picker.messages";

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

/**
 * "Try with a past sync" on a Source upload trigger's Test tab: the project's recent syncs and
 * uploads, each as where it came from, its branch and commit, how many files and when. Picking
 * one loads what a run for it would have been started with as the trigger's test data.
 */
export function PastSyncPicker({
  open,
  onOpenChange,
  hasProject,
  batches,
  loadFailed = false,
  onLoadBatch,
  onLoad,
}: {
  /** Whether the list is open, so the app loads it only then. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whether the trigger names the project whose syncs are listed. */
  hasProject: boolean;
  /** The project's syncs and uploads, or undefined until they are loaded. */
  batches: readonly PastSyncBatch[] | undefined;
  loadFailed?: boolean;
  /** Gives what a run for this sync would have been started with. */
  onLoadBatch: (batchId: string) => Promise<Record<string, unknown>>;
  onLoad: (triggerData: Record<string, unknown>) => void;
}) {
  const intl = useIntl();
  const [loadedCount, setLoadedCount] = useState<number | null>(null);
  const use = useAction({
    run: onLoadBatch,
    onDone: (triggerData) => {
      const files = triggerData.files;
      setLoadedCount(Array.isArray(files) ? files.length : 0);
      onOpenChange(false);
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
            onOpenChange(!open);
            setLoadedCount(null);
            use.clearError();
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
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.help} />
            </Text>
          </Box>
          {!hasProject ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.needsProject} />
            </Text>
          ) : !batches && !loadFailed ? (
            <LoadingRows
              label={intl.formatMessage(messages.loading)}
              rows={3}
              density="two-lines"
              flush
            />
          ) : !batches ? (
            <Text size="small" tone="critical" role="alert">
              <FormattedMessage {...messages.loadFailed} />
            </Text>
          ) : batches.length === 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.empty} />
            </Text>
          ) : (
            <ScrollArea overscroll="contain" maxHeight="medium">
              <List spacing="0.5u">
                {batches.map((batch) => {
                  const source = sourceLabel(intl, batch.source);
                  const files = intl.formatMessage(messages.fileCount, { count: batch.fileCount });
                  const when = formatTimestamp(batch.createdAt, intl);
                  return (
                    <Box tagName="li" key={batch.id}>
                      <button
                        type="button"
                        disabled={use.isPending}
                        aria-label={intl.formatMessage(messages.useBatch, { source, files, when })}
                        className="grid w-full gap-0.5 rounded-md px-2 py-1.5 text-start text-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-50"
                        onClick={() => use.start(batch.id)}
                      >
                        <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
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
          {use.error ? (
            <Text size="small" tone="critical" role="alert">
              <FormattedMessage {...messages.useFailed} />
            </Text>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );
}
