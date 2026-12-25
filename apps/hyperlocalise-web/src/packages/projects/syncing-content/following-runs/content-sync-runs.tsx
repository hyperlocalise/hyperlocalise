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
import {
  ArticleIcon,
  ClockIcon,
  GitCommitIcon,
  GitPullRequestIcon,
  HandTapIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Section } from "@/components/ui/section";
import { Text, TypographyP } from "@/components/ui/typography";
import { isServiceSyncProvider } from "@/lib/agents/content-sync/content-sync-types";
import { sanitizeExternalUrl } from "@/lib/security/safe-external-url";

import { serviceName, type SourceStatus } from "@/packages/projects/tracking-syncs/content-source";
import { SourceOutcomeBadge, SourceState } from "@/packages/projects/tracking-syncs/source-state";

import {
  SYNC_MESSAGE_VALUES,
  isSyncProvider,
  type SavedSync,
  type SyncProvider,
  type SyncRun,
} from "../content-sync";
import { projectContentSyncPanelMessages as messages } from "../content-sync-panel.messages";

/** Messages for the error codes a finished run records; others show the stored text. */
const runErrorMessages: Record<string, MessageDescriptor> = {
  content_sync_path_template_required: messages.errorPathTemplateRequired,
  content_sync_folder_invalid: messages.runFolderMissing,
  content_sync_stale: messages.runStale,
  content_sync_failed: messages.runUnexpected,
  content_sync_enqueue_failed: messages.runUnexpected,
  content_sync_service_not_connected: messages.errorServiceNotConnected,
  content_sync_service_needs_reconnect: messages.errorServiceNeedsReconnect,
  content_sync_service_unavailable: messages.errorServiceUnavailable,
  content_sync_service_pull_failed: messages.runServicePullFailed,
  content_sync_source_locale_missing: messages.runSourceLocaleMissing,
  content_sync_items_missing: messages.errorItemsMissing,
  content_sync_storyblok_plan: messages.runStoryblokPlan,
};

/** GitLab runs store their own reason for a connection problem, so only GitHub's is replaced. */
const githubRunErrorMessages: Record<string, MessageDescriptor> = {
  content_sync_connection_required: messages.errorRepositoryNotEnabled,
  // A GitLab run names the file and what to do; GitHub's message is generic.
  content_sync_pull_failed: messages.runPullFailed,
};

const TRIGGERS = {
  manual: { icon: HandTapIcon, tone: "subtle", message: messages.runManual },
  scheduled: { icon: ClockIcon, tone: "info", message: messages.runScheduled },
  push: { icon: GitCommitIcon, tone: "positive", message: messages.runOnPush },
} as const satisfies Record<SyncRun["trigger"], unknown>;

/** In Contentful, the change that starts a sync is an entry someone publishes. */
const ON_PUBLISH = { icon: ArticleIcon, tone: "positive", message: messages.runOnPublish } as const;

/** Whether files came in, but something was left out or couldn't go back. */
function isPartial(run: SyncRun): boolean {
  return Boolean(run.pushError || run.sendFailed || run.pulled?.failed || run.conflicts);
}

function runStatus(run: SyncRun): SourceStatus {
  if (run.status === "succeeded") {
    return isPartial(run) ? "needs_look" : "synced";
  }
  return run.status;
}

/** How a sync is doing, on one line: its latest run, and when content last came in. */
export function LatestSyncState({
  sync,
  runs,
  lastSyncedAt,
}: {
  sync: SavedSync;
  runs: SyncRun[];
  lastSyncedAt: string | null;
}) {
  const run = runs[0];
  const saved = sync.syncConfig?.provider;
  const service = isSyncProvider(saved) ? saved : run?.provider;
  if (!service) {
    return null;
  }
  const onChange = service === "contentful" ? "publish" : "push";
  return (
    <SourceState
      layout="inline"
      source={{
        service,
        setUpIn: "sync",
        status: run ? runStatus(run) : "never",
        cause: run?.cause ?? null,
        filesSkipped: run?.pulled?.failed ?? null,
        trigger:
          sync.schedule === "manual" && sync.syncConfig?.syncOnPush ? onChange : sync.schedule,
        lastSyncedAt,
      }}
    />
  );
}

/** How one run went. The lines under it say what was left out and why. */
function RunStatus({ run }: { run: SyncRun }) {
  return (
    <SourceOutcomeBadge
      outcome={{
        service: run.provider,
        setUpIn: "sync",
        status: runStatus(run),
        cause: null,
        filesSkipped: null,
      }}
    />
  );
}

function languageNames(locales: string[], intl: IntlShape) {
  const languages = locales.map(
    (locale) => intl.formatDisplayName(locale, { type: "language", fallback: "code" }) ?? locale,
  );
  return {
    languages: intl.formatList(languages, { type: "conjunction" }),
    count: languages.length,
  };
}

/** What a Contentful run did, in entries and fields instead of files. */
function contentfulLines({ pulled, pushError, missingLocales, ...run }: SyncRun, intl: IntlShape) {
  return [
    pulled
      ? {
          message: messages.runEntriesPulled,
          values: { uploaded: pulled.uploaded, skipped: pulled.skipped },
        }
      : null,
    pulled?.failed
      ? { message: messages.runEntriesFailed, values: { count: pulled.failed } }
      : null,
    pulled?.remaining
      ? { message: messages.runEntriesRemaining, values: { count: pulled.remaining } }
      : null,
    run.written !== null && (run.written > 0 || !pushError)
      ? { message: messages.runEntriesWritten, values: { written: run.written } }
      : null,
    run.heldBack ? { message: messages.runFieldsHeldBack, values: { held: run.heldBack } } : null,
    run.kept ? { message: messages.runFieldsKept, values: { count: run.kept } } : null,
    run.notSent ? { message: messages.runFieldsNotSent, values: { count: run.notSent } } : null,
    run.notReached
      ? { message: messages.runEntriesNotReached, values: { count: run.notReached } }
      : null,
    missingLocales.length > 0
      ? { message: messages.runMissingLocales, values: languageNames(missingLocales, intl) }
      : null,
  ].filter((line) => line !== null);
}

/** What a run with a connected service did. It sends one translation for each file and language. */
function serviceLines({ pulled, pushError, ...run }: SyncRun, intl: IntlShape) {
  const service = serviceName(run.provider);
  const counted = (count: number | null | undefined, message: MessageDescriptor) =>
    count ? { message, values: { count, service } } : null;
  return [
    pulled
      ? {
          message: messages.runPulled,
          values: { uploaded: pulled.uploaded, skipped: pulled.skipped },
        }
      : null,
    counted(pulled?.leftOut, messages.runLeftOut),
    counted(pulled?.failed, messages.runServiceFailed),
    pulled?.limited ? { message: messages.runLimited, values: {} } : null,
    run.written !== null && !pushError
      ? { message: messages.runTranslationsSent, values: { count: run.written, service } }
      : null,
    counted(run.heldBack, messages.runTranslationsHeldBack),
    counted(run.kept, messages.runTranslationsKept),
    counted(run.notReached, messages.runTranslationsWaiting),
    counted(run.sendFailed, messages.runTranslationsFailed),
    run.missingLocales.length > 0
      ? {
          message: messages.runServiceMissingLocales,
          values: { service, ...languageNames(run.missingLocales, intl) },
        }
      : null,
  ].filter((line) => line !== null);
}

/** What a run that succeeded did, one line for each thing that happened. */
function RunResults({ run }: { run: SyncRun }) {
  const intl = useIntl();
  const { pulled, pushError } = run;
  const isContentful = run.provider === "contentful";
  const lines = isContentful
    ? contentfulLines(run, intl)
    : isServiceSyncProvider(run.provider)
      ? serviceLines(run, intl)
      : [
          pulled
            ? {
                message: messages.runPulled,
                values: { uploaded: pulled.uploaded, skipped: pulled.skipped },
              }
            : null,
          pulled?.unmatched
            ? { message: messages.runUnmatched, values: { unmatched: pulled.unmatched } }
            : null,
          run.sourceWritten && !pushError
            ? { message: messages.runSourceWritten, values: { count: run.sourceWritten } }
            : null,
          run.written !== null && !pushError
            ? { message: messages.runWritten, values: { written: run.written } }
            : null,
          run.heldBack ? { message: messages.runHeldBack, values: { held: run.heldBack } } : null,
          run.listsHeldBack
            ? { message: messages.runListsHeldBack, values: { count: run.listsHeldBack } }
            : null,
          run.conflicts
            ? { message: messages.runConflicts, values: { count: run.conflicts } }
            : null,
          run.notSent ? { message: messages.runNotSent, values: { count: run.notSent } } : null,
        ].filter((line) => line !== null);

  return (
    <>
      {lines.map(({ message, values }) => (
        <TypographyP key={message.id} size="small">
          <FormattedMessage {...message} values={values} />
        </TypographyP>
      ))}
      {run.hiddenKeys.length > 0 ? (
        <RunKeyList
          files={run.hiddenKeys}
          summary={isContentful ? messages.runHiddenEntryKeys : messages.runHiddenKeys}
        />
      ) : null}
      {run.clashes.length > 0 ? (
        <RunKeyList files={run.clashes} summary={messages.runClashes} />
      ) : null}
      {pushError ? (
        <TypographyP tone="critical" size="small">
          <FormattedMessage
            {...messages.runPushError}
            values={{
              reason: runErrorMessages[pushError.code]
                ? intl.formatMessage(runErrorMessages[pushError.code]!)
                : pushError.message,
            }}
          />
        </TypographyP>
      ) : null}
    </>
  );
}

/** The latest runs of a sync, with what each one pulled and sent. */
export function ContentSyncRuns({ runs }: { runs: SyncRun[] }) {
  const intl = useIntl();

  return (
    <Section title={<FormattedMessage {...messages.runsTitle} />}>
      {runs.length === 0 ? (
        <TypographyP size="small">
          <FormattedMessage {...messages.noRuns} />
        </TypographyP>
      ) : (
        <List variant="divided">
          {runs.map((run) => {
            const pullRequestUrl = sanitizeExternalUrl(run.pullRequestUrl);
            const {
              icon: TriggerIcon,
              tone,
              message: trigger,
            } = run.trigger === "push" && run.provider === "contentful"
              ? ON_PUBLISH
              : TRIGGERS[run.trigger];
            return (
              <ListItem key={run.id}>
                <Row
                  spacing="1.5u"
                  alignX="spaceBetween"
                  alignY="start"
                  wrap="wrap"
                  constrainChildren={false}
                >
                  <Rows spacing="0.5u" minWidth="0">
                    <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false}>
                      <RunStatus run={run} />
                      <Text tagName="span" size="small">
                        {intl.formatDate(run.startedAt, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </Text>
                      <Row spacing="0.5u" alignY="center" constrainChildren={false} width="auto">
                        <Text tagName="span" size="small" tone={tone} aria-hidden>
                          <TriggerIcon className="size-4" />
                        </Text>
                        <Text tagName="span" size="small">
                          <FormattedMessage {...trigger} />
                        </Text>
                      </Row>
                    </Row>
                    {run.status === "succeeded" ? <RunResults run={run} /> : null}
                    {run.status === "failed" ? (
                      <TypographyP tone="critical" size="small">
                        <RunError run={run} provider={run.provider} />
                      </TypographyP>
                    ) : null}
                  </Rows>
                  {pullRequestUrl ? (
                    <Button
                      variant="outline"
                      size="sm"
                      render={<a href={pullRequestUrl} target="_blank" rel="noopener noreferrer" />}
                    >
                      <GitPullRequestIcon data-icon="inline-start" />
                      <FormattedMessage
                        {...(run.provider === "gitlab"
                          ? messages.openMergeRequest
                          : messages.openPullRequest)}
                      />
                    </Button>
                  ) : null}
                </Row>
              </ListItem>
            );
          })}
        </List>
      )}
    </Section>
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
    <details className="text-sm">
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
