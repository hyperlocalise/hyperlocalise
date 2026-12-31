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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import type { ReactNode } from "react";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { announce } from "@ui-sdk/core";

import { DueDate } from "@/components/ui/due-date";
import { useFailureNotice } from "@/components/ui/failure-notice";
import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { NextIcon } from "@/components/ui/app-icons";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { useIsMobile } from "@/hooks/use-mobile";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { readJobFailureDetails } from "@/lib/projects/jobs/job-failure-details";
import { List, ListItem } from "@/components/ui/list";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { RelativeTime } from "@/components/ui/relative-time";
import { LanguageList } from "@/components/ui/language";
import { percentDone } from "@/lib/primitives/percent-done";
import { FilesToFinish } from "@/packages/files/browsing-files/files-to-finish";

import { getJobTargetLocaleIds, type ApiJob } from "../../../jobs/_components/job-row";

import { buildFileWorkHref, withBranchParam } from "./project-locale-progress-list-model";
import { jobTitle } from "./project-overview-focus";
import { remainingJobLocales, summarizeJobProgress } from "./project-overview-focus-model";
import {
  languageRowAction,
  type LanguageRowAction,
  type LanguagesMode,
} from "./project-overview-languages";
import {
  awaitingReviewWords,
  deriveLanguageStatus,
  openJobsByLocale,
  untranslatedWords,
} from "./project-overview-languages-model";
import { projectOverviewPanelsMessages as messages } from "./project-overview-panels.messages";
import { useJobEvents, useLocaleFileProgress, useRetryJob } from "./use-project-overview-data";

/** Run history shows this many events; the job page has the rest. */
const RUN_HISTORY_LIMIT = 5;

const RUN_EVENT_MESSAGES = {
  job_failed: messages.runFailed,
  job_retried: messages.runRetried,
  job_succeeded: messages.runSucceeded,
  job_cancelled: messages.runCancelled,
} as const;

/** Right sheet on desktop, bottom sheet on phones. */
function OverviewSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const isMobile = useIsMobile();
  return (
    <Sheet side={isMobile ? "bottom" : "end"} open={open} onOpenChange={onOpenChange}>
      <SheetContent size="md">
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <ScrollArea overscroll="contain" height="fill">
          <Box paddingX="2u" paddingBottom="2u">
            {children}
          </Box>
        </ScrollArea>
        {footer ? <SheetFooter>{footer}</SheetFooter> : null}
      </SheetContent>
    </Sheet>
  );
}

/** Label and value pairs, two columns. */
export function FieldList({
  fields,
}: {
  fields: readonly { label: ReactNode; value: ReactNode }[];
}) {
  return (
    <DescriptionList labelWidth="narrow">
      {fields.map((field, index) => (
        <DescriptionItem key={index} label={field.label}>
          <Text tagName="span" size="small" weight="medium" breakBehavior="word">
            {field.value}
          </Text>
        </DescriptionItem>
      ))}
    </DescriptionList>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Text size="xsmall" weight="medium" tone="subtle" capitalization="uppercase">
      {children}
    </Text>
  );
}

function jobFileName(job: ApiJob) {
  return job.sourceFilename ?? job.sourcePath ?? null;
}

export function FailedJobSheet({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  job,
  viewOnly,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  job: ApiJob | null;
  viewOnly: boolean;
}) {
  const intl = useIntl();
  const retryFailure = useFailureNotice();
  const eventsQuery = useJobEvents(organizationSlug, open && job ? job.id : null);
  const retry = useRetryJob(organizationSlug, projectId);
  if (!job) return null;

  const failure = readJobFailureDetails(job);
  const events = eventsQuery.data ?? [];
  const progress = summarizeJobProgress([events]);
  const remaining = Math.max(0, progress.total - progress.translated);
  const localeIds = getJobTargetLocaleIds(job);
  const localesLeft = remainingJobLocales(localeIds, events);
  // With nothing finished, or nothing left, only the whole job can be retried.
  const canRetryLeft = localesLeft.length > 0 && localesLeft.length < localeIds.length;
  const retryJob = (scope?: "remaining") => {
    retryFailure.clear();
    retry.mutate(
      { jobId: job.id, scope },
      {
        onSuccess: () => {
          // Its row in "Needs attention" now says that it is queued again.
          announce(intl.formatMessage(messages.retryQueued));
          onOpenChange(false);
        },
        onError: () => retryFailure.show(intl.formatMessage(messages.retryFailed)),
      },
    );
  };
  const file = jobFileName(job);
  const history = events
    .filter((event) => event.type in RUN_EVENT_MESSAGES)
    .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, RUN_HISTORY_LIMIT);
  const jobHref = `${buildProjectPath(organizationSlug, projectId, "jobs")}/${encodeURIComponent(job.id)}`;

  return (
    <OverviewSheet
      open={open}
      onOpenChange={onOpenChange}
      title={jobTitle(job, intl)}
      description={
        file ? (
          <FormattedMessage
            {...messages.failedSheetDescription}
            values={{ file, locales: <LanguageList locales={localeIds} show="name" /> }}
          />
        ) : (
          <LanguageList locales={localeIds} show="name" />
        )
      }
      footer={
        <Rows spacing="1.5u">
          {retryFailure.notice}
          <Row spacing="1u" align="end" wrap="wrap">
            <Button render={<OrgNavLink href={jobHref} />} variant="outline">
              <FormattedMessage {...messages.viewFullJob} />
            </Button>
            {viewOnly ? null : (
              <Button
                type="button"
                variant={canRetryLeft ? "outline" : "default"}
                pending={retry.isPending && !retry.variables.scope}
                pendingLabel={<FormattedMessage {...messages.retrying} />}
                // Until the events load, the sheet can't tell which languages finished.
                disabled={retry.isPending || eventsQuery.isLoading}
                onClick={() => retryJob()}
              >
                <FormattedMessage {...messages.retryJob} />
              </Button>
            )}
            {!viewOnly && canRetryLeft ? (
              <Button
                type="button"
                pending={retry.isPending && retry.variables.scope === "remaining"}
                pendingLabel={<FormattedMessage {...messages.retrying} />}
                disabled={retry.isPending}
                onClick={() => retryJob("remaining")}
              >
                <FormattedMessage
                  {...messages.retryLanguages}
                  values={{ count: localesLeft.length }}
                />
              </Button>
            ) : null}
          </Row>
        </Rows>
      }
    >
      <Rows spacing="3u">
        <Alert intent="destructive" announce="static">
          <WarningCircleIcon />
          <AlertTitle>{intl.formatMessage(messages.runFailed)}</AlertTitle>
          <AlertDescription>
            {failure.reason ?? intl.formatMessage(messages.failedFallbackReason)}
          </AlertDescription>
        </Alert>
        <FieldList
          fields={[
            ...(file ? [{ label: <FormattedMessage {...messages.fieldFile} />, value: file }] : []),
            {
              label: <FormattedMessage {...messages.fieldLanguages} />,
              value: <LanguageList locales={localeIds} />,
            },
            ...(canRetryLeft
              ? [
                  {
                    label: <FormattedMessage {...messages.fieldLanguagesLeft} />,
                    value: intl.formatList(
                      localesLeft.map((locale) => formatLocaleDisplayName(intl, locale)),
                    ),
                  },
                ]
              : []),
            ...(progress.total > 0
              ? [
                  {
                    label: <FormattedMessage {...messages.fieldCompleted} />,
                    value: (
                      <FormattedMessage
                        {...messages.savedOf}
                        values={{ done: progress.translated, total: progress.total }}
                      />
                    ),
                  },
                  {
                    label: <FormattedMessage {...messages.fieldRemaining} />,
                    value: (
                      <FormattedMessage {...messages.stringsCount} values={{ count: remaining }} />
                    ),
                  },
                ]
              : []),
          ]}
        />
        <Rows spacing="1u">
          <SectionLabel>
            <FormattedMessage {...messages.runHistory} />
          </SectionLabel>
          {eventsQuery.isLoading ? (
            <Skeleton height={16} width="full" />
          ) : history.length === 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.noRunHistory} />
            </Text>
          ) : (
            <List variant="divided" density="compact">
              {history.map((event) => (
                <ListItem key={event.id}>
                  <Row spacing="2u" align="spaceBetween" alignY="center">
                    <Text tagName="span" size="small">
                      <FormattedMessage
                        {...RUN_EVENT_MESSAGES[event.type as keyof typeof RUN_EVENT_MESSAGES]}
                      />
                    </Text>
                    <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
                      <RelativeTime value={event.createdAt} />
                    </Text>
                  </Row>
                </ListItem>
              ))}
            </List>
          )}
        </Rows>
        {viewOnly ? null : (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.retryNote} />
          </Text>
        )}
      </Rows>
    </OverviewSheet>
  );
}

/** A review job's summary, with a link to its strings in the editor. */
export function ReviewSheet({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  job,
  reviewHref,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  job: ApiJob | null;
  /** Editor filtered to strings awaiting review, or null when there is no editor. */
  reviewHref: string | null;
}) {
  const intl = useIntl();
  if (!job) return null;

  const jobHref = `${buildProjectPath(organizationSlug, projectId, "jobs")}/${encodeURIComponent(job.id)}`;
  const locales = getJobTargetLocaleIds(job);
  const file = jobFileName(job);
  const due = job.dueAt ?? job.externalDueDate;

  return (
    <OverviewSheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        <FormattedMessage {...messages.reviewJobTitle} values={{ name: jobTitle(job, intl) }} />
      }
      footer={
        <Row spacing="1u" align="end" wrap="wrap">
          <Button render={<OrgNavLink href={jobHref} />} variant="outline">
            <FormattedMessage {...messages.viewJob} />
          </Button>
          {reviewHref ? (
            <Button render={<OrgNavLink href={reviewHref} />}>
              <FormattedMessage {...messages.reviewInEditor} />
            </Button>
          ) : null}
        </Row>
      }
    >
      <Rows spacing="3u">
        <FieldList
          fields={[
            {
              label: <FormattedMessage {...messages.fieldReviewer} />,
              value: job.externalAssignedUsers?.length
                ? intl.formatList(job.externalAssignedUsers)
                : intl.formatMessage(messages.unassigned),
            },
            {
              label: <FormattedMessage {...messages.fieldDue} />,
              value: <DueDate value={due} fallback={intl.formatMessage(messages.noDueDate)} />,
            },
            ...(file ? [{ label: <FormattedMessage {...messages.fieldFile} />, value: file }] : []),
            {
              label: <FormattedMessage {...messages.fieldScope} />,
              value: <LanguageList locales={locales} />,
            },
          ]}
        />
      </Rows>
    </OverviewSheet>
  );
}

/** Mobile: a language row opens its numbers and actions in a bottom sheet. */
export function LanguageSheet({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  branch,
  linkBranch,
  row,
  jobs,
  mode,
  onAction,
  stringsHref,
  jobsHref,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  branch: string | null;
  /** The branch for links, or null on the default one. */
  linkBranch: string | null;
  jobsHref: string;
  row: ProjectLocaleProgressRow | null;
  jobs: readonly ApiJob[];
  mode: LanguagesMode;
  onAction: (action: LanguageRowAction) => void;
  stringsHref: string | null;
}) {
  const intl = useIntl();
  if (!row) return null;
  const language = formatLocaleDisplayName(intl, row.locale);
  const status = deriveLanguageStatus(row, openJobsByLocale(jobs).get(row.locale));
  const action = languageRowAction(status, row.locale, mode);
  const percent = percentDone(row.translationProgress);
  const run = action.kind === "view-run" || action.kind === "inspect-job" ? action : null;
  const statusJob = "job" in status ? status.job : null;

  return (
    <OverviewSheet
      open={open}
      onOpenChange={onOpenChange}
      title={language}
      description={
        <FormattedMessage
          {...messages.languageSheetDescription}
          values={{ percent, words: row.words.total }}
        />
      }
    >
      <Rows spacing="3u">
        <FieldList
          fields={[
            {
              label: <FormattedMessage {...messages.approvedWords} />,
              value: (
                <FormattedMessage {...messages.wordsValue} values={{ count: row.words.approved }} />
              ),
            },
            {
              label: <FormattedMessage {...messages.awaitingReviewWords} />,
              value: (
                <FormattedMessage
                  {...messages.wordsValue}
                  values={{ count: awaitingReviewWords(row) }}
                />
              ),
            },
            {
              label: <FormattedMessage {...messages.untranslatedWords} />,
              value: (
                <FormattedMessage
                  {...messages.wordsValue}
                  values={{ count: untranslatedWords(row) }}
                />
              ),
            },
          ]}
        />
        <Box paddingTop="1u">
          <Rows spacing="1u">
            {run ? (
              <Button type="button" variant="outline" onClick={() => onAction(run)}>
                <FormattedMessage {...messages.viewAgentRun} />
              </Button>
            ) : null}
            {action.kind === "review" && mode !== "view-only" ? (
              <Button type="button" variant="outline" onClick={() => onAction(action)}>
                <FormattedMessage {...messages.reviewInEditor} />
              </Button>
            ) : null}
            {action.kind === "translate" && mode === "edit" ? (
              <Button type="button" onClick={() => onAction(action)}>
                <FormattedMessage {...messages.translateLanguage} values={{ language }} />
              </Button>
            ) : null}
            {statusJob && mode !== "view-only" ? (
              <Button
                render={<OrgNavLink href={`${jobsHref}/${encodeURIComponent(statusJob.id)}`} />}
                variant="outline"
              >
                <FormattedMessage {...messages.reviewPricing} />
              </Button>
            ) : null}
            {stringsHref ? (
              <Button
                render={<OrgNavLink href={stringsHref} />}
                variant={action.kind === "translate" ? "outline" : "default"}
              >
                <FormattedMessage {...messages.openLocaleStrings} values={{ language }} />
              </Button>
            ) : null}
          </Rows>
        </Box>
        <LanguageFiles
          organizationSlug={organizationSlug}
          projectId={projectId}
          row={row}
          branch={branch}
          linkBranch={linkBranch}
          opensFiles={stringsHref !== null}
          layout="stacked"
        />
      </Rows>
    </OverviewSheet>
  );
}

/** The files that still have work in one language. A click opens the editor on that work. */
function LanguageFiles({
  organizationSlug,
  projectId,
  row,
  branch,
  linkBranch,
  opensFiles,
  layout,
}: {
  organizationSlug: string;
  projectId: string;
  row: ProjectLocaleProgressRow;
  branch: string | null;
  /** The branch for links, or null on the default one. */
  linkBranch: string | null;
  /** False for a TMS whose files don't open in the editor. */
  opensFiles: boolean;
  layout: "columns" | "stacked";
}) {
  const filesQuery = useLocaleFileProgress(organizationSlug, projectId, row.locale, {
    enabled: true,
    branch,
  });
  const files = (filesQuery.data ?? []).map((file) => ({
    ...file,
    sourcePath: file.sourcePath ?? file.externalResourceId ?? "",
  }));
  return (
    <FilesToFinish
      files={files}
      isLoading={filesQuery.isLoading}
      isError={filesQuery.isLoadingError}
      isRetrying={filesQuery.isFetching}
      onRetry={() => void filesQuery.refetch()}
      layout={layout}
      // The side panel lists the words above the files.
      summary={layout === "columns" ? <LanguageWork row={row} /> : null}
      renderLink={
        opensFiles
          ? (file, queueFilter) => (
              <OrgNavLink
                href={buildFileWorkHref({
                  organizationSlug,
                  projectId,
                  file,
                  locale: row.locale,
                  branch: linkBranch,
                  queueFilter,
                })}
              />
            )
          : undefined
      }
      renderFilesPageLink={(label) => (
        <Button
          render={
            <OrgNavLink
              href={withBranchParam(
                `${buildProjectPath(organizationSlug, projectId, "files")}?${new URLSearchParams({ locale: row.locale })}`,
                linkBranch,
              )}
            />
          }
          size="sm"
          variant="ghost"
          width="content"
        >
          {label}
          <NextIcon data-icon="inline-end" />
        </Button>
      )}
    />
  );
}

/** The words of a language, by what is left to do with them. */
function LanguageWork({ row }: { row: ProjectLocaleProgressRow }) {
  const untranslated = untranslatedWords(row);
  const awaiting = awaitingReviewWords(row);
  return (
    <Row spacing="1.5u" spacingY="0.5u" alignY="center" width="auto" wrap="wrap">
      {untranslated > 0 ? (
        <StatusBadge status={untranslated === row.words.total ? "queued" : "running"}>
          <FormattedMessage {...messages.wordsLeft} values={{ count: untranslated }} />
        </StatusBadge>
      ) : null}
      {awaiting > 0 ? (
        <StatusBadge status="waiting">
          <FormattedMessage {...messages.wordsToReview} values={{ count: awaiting }} />
        </StatusBadge>
      ) : null}
      {row.words.approved > 0 ? (
        <StatusBadge status="done">
          <FormattedMessage {...messages.wordsApproved} values={{ count: row.words.approved }} />
        </StatusBadge>
      ) : null}
    </Row>
  );
}

/** Desktop: the expanded language row lists files with work left and this language's actions. */
export function LanguageRowDetails({
  organizationSlug,
  projectId,
  row,
  branch,
  linkBranch,
  mode,
  action,
  onAction,
  stringsHref,
  jobsHref,
  statusJob,
  onCollapse,
}: {
  organizationSlug: string;
  projectId: string;
  row: ProjectLocaleProgressRow;
  branch: string | null;
  /** The branch for links, or null on the default one. */
  linkBranch: string | null;
  mode: LanguagesMode;
  action: LanguageRowAction;
  onAction: (action: LanguageRowAction) => void;
  stringsHref: string | null;
  jobsHref: string;
  statusJob: ApiJob | null;
  onCollapse: () => void;
}) {
  const intl = useIntl();

  return (
    <Rows spacing="1.5u">
      <LanguageFiles
        organizationSlug={organizationSlug}
        projectId={projectId}
        row={row}
        branch={branch}
        linkBranch={linkBranch}
        opensFiles={stringsHref !== null}
        layout="columns"
      />
      <Row spacing="1u" wrap="wrap" alignY="center">
        {action.kind === "review" && mode !== "view-only" ? (
          <Button type="button" size="sm" variant="outline" onClick={() => onAction(action)}>
            <FormattedMessage {...messages.reviewInEditor} />
          </Button>
        ) : null}
        {action.kind === "translate" ? (
          <Button type="button" size="sm" variant="outline" onClick={() => onAction(action)}>
            <FormattedMessage
              {...messages.translateLanguage}
              values={{ language: formatLocaleDisplayName(intl, row.locale) }}
            />
          </Button>
        ) : null}
        {statusJob && mode !== "view-only" ? (
          <Button
            render={<OrgNavLink href={`${jobsHref}/${encodeURIComponent(statusJob.id)}`} />}
            size="sm"
            variant="outline"
          >
            <FormattedMessage {...messages.reviewPricing} />
          </Button>
        ) : null}
        {stringsHref ? (
          <Button render={<OrgNavLink href={stringsHref} />} size="sm" variant="outline">
            <FormattedMessage {...messages.openEditor} />
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" onClick={onCollapse}>
          <FormattedMessage {...messages.collapse} />
        </Button>
      </Row>
    </Rows>
  );
}
