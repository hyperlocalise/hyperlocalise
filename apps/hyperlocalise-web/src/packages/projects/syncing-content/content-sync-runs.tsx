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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text, TypographyP } from "@/components/ui/typography";
import { sanitizeExternalUrl } from "@/lib/security/safe-external-url";

import { SYNC_MESSAGE_VALUES, type SyncProvider, type SyncRun } from "./content-sync";
import { projectContentSyncPanelMessages as messages } from "./content-sync-panel.messages";

/** Messages for the error codes a finished run records; others show the stored text. */
const runErrorMessages: Record<string, MessageDescriptor> = {
  content_sync_path_template_required: messages.errorPathTemplateRequired,
  content_sync_folder_invalid: messages.runFolderMissing,
  content_sync_stale: messages.runStale,
  content_sync_failed: messages.runUnexpected,
  content_sync_enqueue_failed: messages.runUnexpected,
};

/** GitLab runs store their own reason for a connection problem, so only GitHub's is replaced. */
const githubRunErrorMessages: Record<string, MessageDescriptor> = {
  content_sync_connection_required: messages.errorRepositoryNotEnabled,
  // A GitLab run names the file and what to do; GitHub's message is generic.
  content_sync_pull_failed: messages.runPullFailed,
};

const runStatusMessages = {
  running: messages.runRunning,
  succeeded: messages.runSucceeded,
  failed: messages.runFailed,
} as const;

const runStatusKinds = {
  running: "running",
  succeeded: "done",
  failed: "failed",
} as const;

/** The latest runs of a sync, with what each one pulled and sent. */
export function ContentSyncRuns({ runs }: { runs: SyncRun[] }) {
  const intl = useIntl();

  return (
    <Box
      tagName="section"
      display="grid"
      spacing="1.5u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <TypographyP size="small" weight="medium">
        <FormattedMessage {...messages.runsTitle} />
      </TypographyP>
      {runs.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.noRuns} />
        </TypographyP>
      ) : (
        <List spacing="1u">
          {runs.map((run) => {
            const pullRequestUrl = sanitizeExternalUrl(run.pullRequestUrl);
            return (
              <ListItem key={run.id}>
                <Box
                  display="grid"
                  spacing="0.5u"
                  borderRadius="standard"
                  border="standard"
                  background="canvas"
                  padding="1.5u"
                >
                  <Row
                    spacing="1u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <StatusBadge status={runStatusKinds[run.status]}>
                      <FormattedMessage {...runStatusMessages[run.status]} />
                    </StatusBadge>
                    <TypographyP size="small">
                      {intl.formatDate(run.startedAt, { dateStyle: "medium", timeStyle: "short" })}
                    </TypographyP>
                    <TypographyP size="xsmall" tone="subtle">
                      <FormattedMessage
                        {...(run.trigger === "scheduled"
                          ? messages.runScheduled
                          : run.trigger === "push"
                            ? messages.runOnPush
                            : messages.runManual)}
                      />
                    </TypographyP>
                  </Row>
                  {run.status === "succeeded" && run.pulled ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runPulled}
                        values={{ uploaded: run.pulled.uploaded, skipped: run.pulled.skipped }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.pulled && run.pulled.unmatched > 0 ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runUnmatched}
                        values={{ unmatched: run.pulled.unmatched }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.hiddenKeys.length > 0 ? (
                    <RunKeyList files={run.hiddenKeys} summary={messages.runHiddenKeys} />
                  ) : null}
                  {run.status === "succeeded" && run.clashes.length > 0 ? (
                    <RunKeyList files={run.clashes} summary={messages.runClashes} />
                  ) : null}
                  {run.status === "succeeded" && run.sourceWritten && !run.pushError ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runSourceWritten}
                        values={{ count: run.sourceWritten }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.written !== null && !run.pushError ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runWritten}
                        values={{ written: run.written }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.heldBack ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...messages.runHeldBack} values={{ held: run.heldBack }} />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.listsHeldBack ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runListsHeldBack}
                        values={{ count: run.listsHeldBack }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.conflicts ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage
                        {...messages.runConflicts}
                        values={{ count: run.conflicts }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.notSent ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...messages.runNotSent} values={{ count: run.notSent }} />
                    </TypographyP>
                  ) : null}
                  {run.status === "succeeded" && run.pushError ? (
                    <TypographyP tone="critical" size="small">
                      <FormattedMessage
                        {...messages.runPushError}
                        values={{ reason: run.pushError.message }}
                      />
                    </TypographyP>
                  ) : null}
                  {run.status === "failed" ? (
                    <TypographyP tone="critical" size="small">
                      <RunError run={run} provider={run.provider} />
                    </TypographyP>
                  ) : null}
                  {pullRequestUrl ? (
                    <a
                      href={pullRequestUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-primary underline-offset-4 hover:underline"
                    >
                      <FormattedMessage
                        {...(run.provider === "github" || run.provider === "bitbucket"
                          ? messages.openPullRequest
                          : messages.openMergeRequest)}
                      />
                    </a>
                  ) : null}
                </Box>
              </ListItem>
            );
          })}
        </List>
      )}
    </Box>
  );
}

/** Keys per file a run reports, under a summary line that counts them. */
function RunKeyList({
  files,
  summary,
}: {
  files: SyncRun["hiddenKeys"];
  summary: MessageDescriptor;
}) {
  const count = files.reduce((total, file) => total + file.keyCount, 0);
  return (
    <details className="text-sm text-muted-foreground">
      <summary className="cursor-pointer">
        <FormattedMessage {...summary} values={{ count }} />
      </summary>
      <Box paddingTop="0.5u">
        <List spacing="0.5u">
          {files.map((file) => (
            <ListItem key={file.path}>
              <Text tagName="span" font="mono" size="inherit">
                {file.path}
              </Text>
              :{" "}
              <Text tagName="span" font="mono" size="inherit">
                {file.keys.join(", ")}
              </Text>
              {file.keyCount > file.keys.length ? (
                <>
                  {" "}
                  <FormattedMessage
                    {...messages.runHiddenKeysMore}
                    values={{ more: file.keyCount - file.keys.length }}
                  />
                </>
              ) : null}
            </ListItem>
          ))}
        </List>
      </Box>
    </details>
  );
}

function RunError({
  run,
  provider,
}: {
  run: Pick<SyncRun, "errorCode" | "errorMessage">;
  provider: SyncProvider;
}) {
  const known = run.errorCode
    ? ((provider === "github" ? githubRunErrorMessages[run.errorCode] : undefined) ??
      runErrorMessages[run.errorCode])
    : undefined;
  if (known) {
    return <FormattedMessage {...known} values={SYNC_MESSAGE_VALUES} />;
  }
  return run.errorMessage ?? <FormattedMessage {...messages.runUnexpected} />;
}
