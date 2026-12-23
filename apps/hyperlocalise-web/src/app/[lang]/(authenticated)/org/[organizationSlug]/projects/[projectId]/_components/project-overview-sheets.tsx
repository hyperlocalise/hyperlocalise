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
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CaretDownIcon, CheckCircleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { Text } from "@/components/ui/typography";
import { useIsMobile } from "@/hooks/use-mobile";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { readJobFailureDetails } from "@/lib/projects/jobs/job-failure-details";
import { cn } from "@/lib/primitives/cn";
import {
  agentRunHasReviewableProposals,
  parseAgentRunProposalItems,
  type AgentRunProposalItem,
} from "@/lib/providers/agent-runs/agent-run-proposals";
import { List, ListItem } from "@/components/ui/list";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { RelativeTime } from "@/components/ui/relative-time";

import { getJobTargetLocaleIds, type ApiJob } from "../../../jobs/_components/job-row";
import type { AgentRunRecord } from "../jobs/[jobId]/_components/job-detail-types";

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
      <SheetContent
        className={cn(
          "sm:max-w-md",
          "data-[side=bottom]:max-h-[85dvh] data-[side=bottom]:rounded-t-2xl",
        )}
      >
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {description ? <SheetDescription>{description}</SheetDescription> : null}
        </SheetHeader>
        <ScrollArea overscroll="contain" className="min-h-0 flex-1">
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
  const eventsQuery = useJobEvents(organizationSlug, open && job ? job.id : null);
  const retry = useRetryJob(organizationSlug, projectId);
  if (!job) return null;

  const failure = readJobFailureDetails(job);
  const events = eventsQuery.data ?? [];
  const progress = summarizeJobProgress([events]);
  const remaining = Math.max(0, progress.total - progress.translated);
  const localeIds = getJobTargetLocaleIds(job);
  const locales = localeIds.map((locale) => formatLocaleDisplayName(intl, locale));
  const localesLeft = remainingJobLocales(localeIds, events);
  // With nothing finished, or nothing left, only the whole job can be retried.
  const canRetryLeft = localesLeft.length > 0 && localesLeft.length < localeIds.length;
  const retryJob = (scope?: "remaining") =>
    retry.mutate(
      { jobId: job.id, scope },
      {
        onSuccess: () => {
          toast.success(intl.formatMessage(messages.retryQueued));
          onOpenChange(false);
        },
        onError: () => toast.error(intl.formatMessage(messages.retryFailed)),
      },
    );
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
            values={{ file, locales: intl.formatList(locales) }}
          />
        ) : (
          intl.formatList(locales)
        )
      }
      footer={
        <Row spacing="1u" align="end" wrap="wrap">
          <Button render={<Link href={jobHref} />} variant="outline">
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
              value: intl.formatList(locales),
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
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.retryNote} />
          </Text>
        )}
      </Rows>
    </OverviewSheet>
  );
}

function useReviewableAgentRun(organizationSlug: string, job: ApiJob | null, enabled: boolean) {
  const { client } = useGoSvcClient();
  return useQuery({
    queryKey: ["job-agent-runs", organizationSlug, job?.id],
    enabled: enabled && Boolean(job?.externalProviderKind),
    queryFn: async () => {
      const { agentRuns } = await client.job.listAgentRuns<AgentRunRecord>(
        organizationSlug,
        job!.id,
      );
      return (
        agentRuns
          .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt))
          .find((run) => agentRunHasReviewableProposals(run)) ?? null
      );
    },
  });
}

function TextBlock({
  label,
  children,
  muted,
}: {
  label: ReactNode;
  children: ReactNode;
  muted?: boolean;
}) {
  return (
    <Rows spacing="0.5u">
      <SectionLabel>{label}</SectionLabel>
      <div
        className={cn(
          "rounded-lg border border-border px-3 py-2",
          muted ? "bg-muted-faint" : "bg-primary-muted/40",
        )}
      >
        <Text
          size="small"
          tone={muted ? "subtle" : "content"}
          breakBehavior="word"
          className="whitespace-pre-wrap"
        >
          {children}
        </Text>
      </div>
    </Rows>
  );
}

function LocalePicker({
  locales,
  value,
  onChange,
}: {
  locales: readonly string[];
  value: string | null;
  onChange: (locale: string | null) => void;
}) {
  const intl = useIntl();
  const label = (locale: string | null) =>
    locale ? formatLocaleDisplayName(intl, locale) : intl.formatMessage(messages.allLanguages);
  return (
    <DropdownMenu presentation="auto">
      <DropdownMenuTrigger
        render={<Button type="button" variant="outline" size="sm" />}
        aria-label={intl.formatMessage(messages.languageLabel)}
      >
        {label(value)}
        <CaretDownIcon data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={6}>
        <DropdownMenuRadioGroup
          value={value ?? ""}
          onValueChange={(next) => onChange((next as string) || null)}
        >
          {["", ...locales].map((locale) => (
            <DropdownMenuRadioItem
              key={locale || "all"}
              value={locale}
              closeOnSelect
              indicator="start"
            >
              {label(locale || null)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ProposalReview({
  organizationSlug,
  job,
  run,
  initialLocale,
}: {
  organizationSlug: string;
  job: ApiJob;
  run: AgentRunRecord;
  initialLocale: string | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const [locale, setLocale] = useState<string | null>(initialLocale);
  const [index, setIndex] = useState(0);
  const [reviewed, setReviewed] = useState<ReadonlySet<string>>(() => new Set());

  const proposals = useMemo(() => parseAgentRunProposalItems(run.changedItems), [run]);
  const locales = useMemo(() => [...new Set(proposals.map((item) => item.locale))], [proposals]);
  const pending = proposals.filter(
    (item) =>
      item.reviewState === "pending" &&
      !reviewed.has(item.itemId) &&
      (locale === null || item.locale === locale),
  );
  const current: AgentRunProposalItem | undefined = pending[Math.min(index, pending.length - 1)];

  const review = useMutation({
    mutationFn: (input: { itemId: string; reviewState: "accepted" | "rejected" }) =>
      client.job.reviewAgentRun<AgentRunRecord>(organizationSlug, job.id, run.id, {
        updates: [input],
      }),
    onSuccess: (_, input) => {
      setReviewed((previous) => new Set(previous).add(input.itemId));
      void queryClient.invalidateQueries({
        queryKey: ["job-agent-runs", organizationSlug, job.id],
      });
    },
    onError: () => toast.error(intl.formatMessage(messages.proposalSaveFailed)),
  });

  const warningKinds = current
    ? Object.entries(current.warnings)
        .filter(([, flagged]) => flagged)
        .map(([kind]) => kind)
    : [];

  return (
    <Rows spacing="2u">
      <Row spacing="1u" align="spaceBetween" alignY="center">
        <LocalePicker
          locales={locales}
          value={locale}
          onChange={(next) => {
            setLocale(next);
            setIndex(0);
          }}
        />
        {pending.length > 0 ? (
          <Row spacing="1u" alignY="center" width="content">
            <Text tagName="span" size="small" tone="subtle" numeric="tabular">
              <FormattedMessage
                {...messages.proposalPosition}
                values={{ index: Math.min(index, pending.length - 1) + 1, total: pending.length }}
              />
            </Text>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={index >= pending.length - 1}
              onClick={() => setIndex((value) => value + 1)}
            >
              <FormattedMessage {...messages.next} />
            </Button>
          </Row>
        ) : null}
      </Row>
      {current ? (
        <Rows spacing="2u">
          <Text size="xsmall" tone="subtle" font="mono" breakBehavior="all">
            {current.key}
          </Text>
          <TextBlock label={<FormattedMessage {...messages.sourceLabel} />} muted>
            {current.sourceText}
          </TextBlock>
          <TextBlock label={<FormattedMessage {...messages.currentLabel} />} muted>
            {current.from || intl.formatMessage(messages.currentEmpty)}
          </TextBlock>
          <TextBlock label={<FormattedMessage {...messages.proposalLabel} />}>
            {current.to}
          </TextBlock>
          <Row spacing="1u" alignY="center">
            {warningKinds.length > 0 ? (
              <WarningCircleIcon className="size-4 shrink-0 text-warning" aria-hidden />
            ) : (
              <CheckCircleIcon className="size-4 shrink-0 text-success" aria-hidden />
            )}
            <Text tagName="span" size="small" tone="subtle">
              {warningKinds.length > 0 ? (
                <FormattedMessage
                  {...messages.qaWarnings}
                  values={{ kinds: intl.formatList(warningKinds) }}
                />
              ) : (
                <FormattedMessage {...messages.qaPassed} />
              )}
            </Text>
          </Row>
          <Row spacing="1u" align="end">
            <Button
              type="button"
              variant="outline"
              disabled={review.isPending}
              onClick={() => review.mutate({ itemId: current.itemId, reviewState: "rejected" })}
            >
              <FormattedMessage {...messages.reject} />
            </Button>
            <Button
              type="button"
              disabled={review.isPending}
              onClick={() => review.mutate({ itemId: current.itemId, reviewState: "accepted" })}
            >
              <FormattedMessage {...messages.applyAndNext} />
            </Button>
          </Row>
        </Rows>
      ) : (
        <Rows spacing="0.5u" align="center">
          <CheckCircleIcon className="size-6 text-success" aria-hidden />
          <Text weight="medium">
            <FormattedMessage {...messages.proposalsDone} />
          </Text>
          <Text size="small" tone="subtle" alignment="center">
            <FormattedMessage {...messages.proposalsDoneDescription} />
          </Text>
        </Rows>
      )}
    </Rows>
  );
}

/**
 * Agent proposals when the job has a reviewable run (provider-backed jobs); otherwise the
 * review job's summary with a link to the strings in the editor.
 */
export function ReviewSheet({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  job,
  locale,
  reviewHref,
  viewOnly,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  job: ApiJob | null;
  locale: string | null;
  /** Editor filtered to strings awaiting review, or null when there is no editor. */
  reviewHref: string | null;
  viewOnly: boolean;
}) {
  const intl = useIntl();
  const runQuery = useReviewableAgentRun(organizationSlug, job, open && !viewOnly);
  if (!job) return null;

  const jobHref = `${buildProjectPath(organizationSlug, projectId, "jobs")}/${encodeURIComponent(job.id)}`;
  const run = runQuery.data ?? null;
  const locales = getJobTargetLocaleIds(job).map((id) => formatLocaleDisplayName(intl, id));
  const file = jobFileName(job);
  const due = job.dueAt ?? job.externalDueDate;

  if (run) {
    const pendingCount = parseAgentRunProposalItems(run.changedItems).filter(
      (item) => item.reviewState === "pending",
    ).length;
    return (
      <OverviewSheet
        open={open}
        onOpenChange={onOpenChange}
        title={<FormattedMessage {...messages.reviewProposalsTitle} />}
        description={
          <FormattedMessage
            {...messages.reviewProposalsDescription}
            values={{ name: jobTitle(job, intl), count: pendingCount }}
          />
        }
      >
        <ProposalReview
          key={run.id}
          organizationSlug={organizationSlug}
          job={job}
          run={run}
          initialLocale={locale}
        />
      </OverviewSheet>
    );
  }

  return (
    <OverviewSheet
      open={open}
      onOpenChange={onOpenChange}
      title={
        <FormattedMessage {...messages.reviewJobTitle} values={{ name: jobTitle(job, intl) }} />
      }
      footer={
        <Row spacing="1u" align="end" wrap="wrap">
          <Button render={<Link href={jobHref} />} variant="outline">
            <FormattedMessage {...messages.viewJob} />
          </Button>
          {reviewHref ? (
            <Button render={<Link href={reviewHref} />}>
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
              value: due
                ? intl.formatDate(due, { dateStyle: "medium" })
                : intl.formatMessage(messages.noDueDate),
            },
            ...(file ? [{ label: <FormattedMessage {...messages.fieldFile} />, value: file }] : []),
            {
              label: <FormattedMessage {...messages.fieldScope} />,
              value: intl.formatList(locales),
            },
          ]}
        />
        {runQuery.isLoading ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.proposalsLoading} />
          </Text>
        ) : job.assigneeType === "agent" && !viewOnly ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.proposalsUnavailable} />
          </Text>
        ) : null}
      </Rows>
    </OverviewSheet>
  );
}

/** Mobile: a language row opens its numbers and actions in a bottom sheet. */
export function LanguageSheet({
  open,
  onOpenChange,
  row,
  jobs,
  mode,
  onAction,
  stringsHref,
  jobsHref,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
  const percent =
    row.words.total > 0 ? Math.floor((row.words.translated / row.words.total) * 100) : 0;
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
                render={<Link href={`${jobsHref}/${encodeURIComponent(statusJob.id)}`} />}
                variant="outline"
              >
                <FormattedMessage {...messages.reviewPricing} />
              </Button>
            ) : null}
            {stringsHref ? (
              <Button
                render={<Link href={stringsHref} />}
                variant={action.kind === "translate" ? "outline" : "default"}
              >
                <FormattedMessage {...messages.openLocaleStrings} values={{ language }} />
              </Button>
            ) : null}
          </Rows>
        </Box>
      </Rows>
    </OverviewSheet>
  );
}

/** Desktop: the expanded language row lists files with work left and this language's actions. */
export function LanguageRowDetails({
  organizationSlug,
  projectId,
  row,
  branch,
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
  mode: LanguagesMode;
  action: LanguageRowAction;
  onAction: (action: LanguageRowAction) => void;
  stringsHref: string | null;
  jobsHref: string;
  statusJob: ApiJob | null;
  onCollapse: () => void;
}) {
  const intl = useIntl();
  const filesQuery = useLocaleFileProgress(organizationSlug, projectId, row.locale, {
    enabled: true,
    branch,
  });
  const files = (filesQuery.data ?? []).filter(
    (file) => file.phrases.total > 0 && file.phrases.approved < file.phrases.total,
  );

  return (
    <Box padding="2u" background="muted" borderRadius="standard">
      <Rows spacing="1.5u">
        <SectionLabel>
          <FormattedMessage {...messages.filesWithWork} />
        </SectionLabel>
        {filesQuery.isLoading ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.loadingFiles} />
          </Text>
        ) : files.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.noFilesWithWork} />
          </Text>
        ) : (
          <List variant="divided" density="compact">
            {files.map((file) => (
              <ListItem key={file.sourcePath ?? file.externalResourceId}>
                <Row spacing="2u" align="spaceBetween" alignY="center">
                  <Text tagName="span" size="small" lineClamp={1} font="mono">
                    {file.sourcePath ?? file.externalResourceId}
                  </Text>
                  <Text
                    tagName="span"
                    size="xsmall"
                    tone="subtle"
                    numeric="tabular"
                    flexSize="fixed"
                  >
                    <FormattedMessage
                      {...messages.fileStrings}
                      values={{ translated: file.phrases.translated, total: file.phrases.total }}
                    />
                  </Text>
                </Row>
              </ListItem>
            ))}
          </List>
        )}
        <Text size="small" tone="subtle">
          <FormattedMessage
            {...messages.languageSummary}
            values={{
              approved: intl.formatMessage(messages.wordsValue, { count: row.words.approved }),
              awaiting: intl.formatMessage(messages.wordsValue, {
                count: awaitingReviewWords(row),
              }),
              untranslated: intl.formatMessage(messages.wordsValue, {
                count: untranslatedWords(row),
              }),
            }}
          />
        </Text>
        <Row spacing="1u" wrap="wrap" alignY="center">
          {action.kind === "review" && mode !== "view-only" ? (
            <Button type="button" size="sm" onClick={() => onAction(action)}>
              <FormattedMessage {...messages.reviewInEditor} />
            </Button>
          ) : null}
          {action.kind === "translate" ? (
            <Button type="button" size="sm" onClick={() => onAction(action)}>
              <FormattedMessage
                {...messages.translateLanguage}
                values={{ language: formatLocaleDisplayName(intl, row.locale) }}
              />
            </Button>
          ) : null}
          {statusJob && mode !== "view-only" ? (
            <Button
              render={<Link href={`${jobsHref}/${encodeURIComponent(statusJob.id)}`} />}
              size="sm"
              variant="outline"
            >
              <FormattedMessage {...messages.reviewPricing} />
            </Button>
          ) : null}
          {stringsHref ? (
            <Button render={<Link href={stringsHref} />} size="sm" variant="outline">
              <FormattedMessage {...messages.openEditor} />
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="ghost" onClick={onCollapse}>
            <FormattedMessage {...messages.collapse} />
          </Button>
        </Row>
      </Rows>
    </Box>
  );
}
