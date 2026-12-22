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
import type { ReactNode } from "react";
import {
  ArrowRightIcon,
  ArrowSquareOutIcon,
  CheckCircleIcon,
  DownloadSimpleIcon,
  FileTextIcon,
  FolderSimpleIcon,
  GitBranchIcon,
  InfoIcon,
  LightningIcon,
  NotePencilIcon,
  SealCheckIcon,
  TextAaIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";

import { formatRelativeTimestamp } from "../../../_components/workspace-files-shared";
import {
  getJobName,
  getJobTargetLocaleIds,
  type ApiJob,
} from "../../../jobs/_components/jobs-page-view";
import type { ProjectListRow } from "../../_components/project-list";

import type {
  AttentionItem,
  JobProgressSummary,
  ProjectOverviewFocus,
  TmsStatus,
} from "./project-overview-focus-model";
import { jobLocales, jobSourceFiles } from "./project-overview-focus-model";
import { projectOverviewFocusMessages as messages } from "./project-overview-focus.messages";
import { stripTrailingJobTimestamp } from "./project-overview-view-model";

/** The panel shows this many attention rows; the rest are a link away. */
export const PROJECT_OVERVIEW_ATTENTION_LIMIT = 3;

function localeList(locales: readonly string[], intl: IntlShape, max = 2) {
  const names = locales.slice(0, max).map((locale) => formatLocaleDisplayName(intl, locale));
  const rest = locales.length - names.length;
  return rest > 0
    ? intl.formatMessage(messages.localesMore, { names: intl.formatList(names), count: rest })
    : intl.formatList(names);
}

/** How much work is left: in words, or in strings when none of them has countable words. */
function workAmount(work: { words: number; strings: number }, intl: IntlShape) {
  return work.words > 0
    ? intl.formatMessage(messages.wordsCount, { count: work.words })
    : intl.formatMessage(messages.stringsCount, { count: work.strings });
}

export function jobTitle(job: ApiJob, intl: IntlShape) {
  return stripTrailingJobTimestamp(getJobName(job, intl));
}

const FOCUS_HEADING_ID = "project-overview-focus";

function FocusHeading({
  children,
  icon,
  trailing,
}: {
  children: ReactNode;
  icon?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <Row spacing="3u" align="spaceBetween" alignY="center">
      <Row spacing="1u" alignY="center" width="content">
        {icon}
        <Title tagName="h2" typographyRole="section-title" id={FOCUS_HEADING_ID}>
          {children}
        </Title>
      </Row>
      {trailing}
    </Row>
  );
}

function FocusSection({
  children,
  spacing = "1.5u",
}: {
  children: ReactNode;
  spacing?: "1u" | "1.5u";
}) {
  return (
    <Rows spacing={spacing} tagName="section" aria-labelledby={FOCUS_HEADING_ID}>
      {children}
    </Rows>
  );
}

function TextLink({
  href,
  children,
  external,
}: {
  href: string;
  children: ReactNode;
  external?: boolean;
}) {
  return (
    <Link
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
    >
      {children}
      {external ? (
        <ArrowSquareOutIcon className="size-3.5" />
      ) : (
        <ArrowRightIcon className="size-3.5" />
      )}
    </Link>
  );
}

function StatusLine({
  tone,
  children,
}: {
  tone: "success" | "warning" | "destructive" | "muted";
  children: ReactNode;
}) {
  const Icon =
    tone === "success" ? CheckCircleIcon : tone === "muted" ? InfoIcon : WarningCircleIcon;
  return (
    <Row spacing="1u" alignY="center">
      <Icon
        className={cn(
          "size-4 shrink-0",
          tone === "success" && "text-success",
          tone === "warning" && "text-warning",
          tone === "destructive" && "text-destructive",
          tone === "muted" && "text-muted-foreground",
        )}
        aria-hidden
      />
      <Text size="small" tagName="span">
        {children}
      </Text>
    </Row>
  );
}

function Description({ children }: { children: ReactNode }) {
  return (
    <TypographyP size="small" tone="subtle" wrapStyle="pretty">
      {children}
    </TypographyP>
  );
}

function ActionsRow({ children }: { children: ReactNode }) {
  return (
    <Row spacing="1u" wrap="wrap" alignY="center">
      {children}
    </Row>
  );
}

const ATTENTION_ICON = {
  failed: { Icon: InfoIcon, className: "bg-destructive-muted text-destructive" },
  "retry-queued": { Icon: LightningIcon, className: "bg-primary-muted text-primary" },
  review: { Icon: NotePencilIcon, className: "bg-primary-muted text-primary" },
  qa: { Icon: SealCheckIcon, className: "bg-warning-muted text-warning" },
} as const;

export type AttentionAction =
  | { kind: "inspect-job"; job: ApiJob }
  | { kind: "view-run"; job: ApiJob }
  | { kind: "review-job"; job: ApiJob }
  | { kind: "open-qa" };

function attentionCopy(item: AttentionItem, viewOnly: boolean, intl: IntlShape) {
  switch (item.kind) {
    case "failed":
      return {
        title: intl.formatMessage(messages.jobFailedTitle, { name: jobTitle(item.job, intl) }),
        subtitle: intl.formatMessage(messages.jobFailedSubtitle, {
          locales: localeList(getJobTargetLocaleIds(item.job), intl),
          when: formatRelativeTimestamp(item.job.updatedAt, intl),
        }),
        action: intl.formatMessage(viewOnly ? messages.viewJob : messages.inspectJob),
        primary: !viewOnly,
      };
    case "retry-queued":
      return {
        title: intl.formatMessage(messages.retryQueuedTitle, { name: jobTitle(item.job, intl) }),
        subtitle: intl.formatMessage(messages.retryQueuedSubtitle, {
          locales: localeList(getJobTargetLocaleIds(item.job), intl),
          when: formatRelativeTimestamp(item.job.updatedAt, intl),
        }),
        action: intl.formatMessage(messages.viewRun),
        primary: false,
      };
    case "review": {
      const assignee = item.job.externalAssignedUsers?.[0];
      return {
        title: intl.formatMessage(messages.reviewTitle, { name: jobTitle(item.job, intl) }),
        subtitle: assignee
          ? intl.formatMessage(messages.reviewSubtitleAssigned, {
              locales: localeList(getJobTargetLocaleIds(item.job), intl),
              assignee,
            })
          : localeList(getJobTargetLocaleIds(item.job), intl),
        action: intl.formatMessage(viewOnly ? messages.viewJob : messages.review),
        primary: false,
      };
    }
    case "qa":
      return {
        title: intl.formatMessage(messages.qaTitle, { count: item.qa.errorCount }),
        subtitle: item.qa.topCheckType
          ? intl.formatMessage(messages.qaSubtitle, {
              locales: localeList(item.qa.locales, intl),
              check: item.qa.topCheckType.replaceAll("_", " "),
            })
          : localeList(item.qa.locales, intl),
        action: intl.formatMessage(viewOnly ? messages.viewFindings : messages.openQa),
        primary: false,
      };
    default:
      return assertNever(item);
  }
}

function attentionAction(item: AttentionItem): AttentionAction {
  switch (item.kind) {
    case "failed":
      return { kind: "inspect-job", job: item.job };
    case "retry-queued":
      return { kind: "view-run", job: item.job };
    case "review":
      return { kind: "review-job", job: item.job };
    case "qa":
      return { kind: "open-qa" };
    default:
      return assertNever(item);
  }
}

export function AttentionList({
  items,
  viewOnly,
  onAction,
  variant = "desktop",
}: {
  items: readonly AttentionItem[];
  viewOnly: boolean;
  onAction: (action: AttentionAction) => void;
  variant?: "desktop" | "mobile";
}) {
  const intl = useIntl();
  return (
    <ul className="flex flex-col">
      {items.slice(0, PROJECT_OVERVIEW_ATTENTION_LIMIT).map((item) => {
        const copy = attentionCopy(item, viewOnly, intl);
        const { Icon, className } = ATTENTION_ICON[item.kind];
        const key = item.kind === "qa" ? "qa" : `${item.kind}:${item.job.id}`;
        const icon = (
          <span
            className={cn(
              "inline-flex size-8 shrink-0 items-center justify-center rounded-lg",
              className,
            )}
            aria-hidden
          >
            <Icon className="size-4" />
          </span>
        );
        if (variant === "mobile") {
          return (
            <li key={key} className="border-b border-border/50 last:border-b-0">
              <button
                type="button"
                onClick={() => onAction(attentionAction(item))}
                className="flex w-full items-center gap-3 py-2.5 text-start outline-none focus-visible:bg-muted/50"
              >
                {icon}
                <span className="flex min-w-0 flex-1 flex-col">
                  <Text tagName="span" weight="medium" lineClamp={1}>
                    {copy.title}
                  </Text>
                  <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
                    {copy.subtitle} · {copy.action}
                  </Text>
                </span>
                <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          );
        }
        return (
          <li
            key={key}
            className="flex items-center gap-3 border-b border-border/50 py-2.5 last:border-b-0"
          >
            {icon}
            <span className="flex min-w-0 flex-1 flex-col">
              <Text tagName="span" size="small" weight="medium" lineClamp={1}>
                {copy.title}
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
                {copy.subtitle}
              </Text>
            </span>
            <Button
              type="button"
              size="sm"
              variant={copy.primary ? "default" : "outline"}
              onClick={() => onAction(attentionAction(item))}
            >
              {copy.action}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function FileChips({ files }: { files: readonly { name: string; count?: number }[] }) {
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((file) => (
        <li
          key={file.name}
          className="inline-flex max-w-60 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm text-foreground"
        >
          <FileTextIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <Text tagName="span" lineClamp={1} size="inherit">
            {file.name}
          </Text>
          {file.count !== undefined ? (
            <Text tagName="span" tone="subtle" numeric="tabular" size="inherit">
              {file.count}
            </Text>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function tmsCopy(status: TmsStatus) {
  switch (status) {
    case "connected":
      return { title: messages.tmsConnectedTitle, description: messages.tmsConnectedDescription };
    case "delayed":
      return { title: messages.tmsDelayedTitle, description: messages.tmsDelayedDescription };
    case "disconnected":
      return {
        title: messages.tmsDisconnectedTitle,
        description: messages.tmsDisconnectedDescription,
      };
    case "reconnected":
      return {
        title: messages.tmsReconnectedTitle,
        description: messages.tmsReconnectedDescription,
      };
    default:
      return assertNever(status);
  }
}

export type ProjectOverviewFocusPanelProps = {
  focus: ProjectOverviewFocus;
  organizationSlug: string;
  projectId: string;
  project: ProjectListRow;
  viewOnly: boolean;
  /** People who cannot approve translations get no review button. */
  canReview: boolean;
  providerLabel: string;
  /** Branch the overview shows; null for the default branch. */
  branch: string | null;
  isDefaultBranch: boolean;
  languageCount: number;
  editorHref: string | null;
  untranslatedHref: string | null;
  /** The editor filtered to strings awaiting approval. */
  reviewHref: string | null;
  /** Files that still have words to translate, from file progress. */
  changedFiles: readonly { name: string; count?: number }[];
  agentProgress: JobProgressSummary | null;
  aiAccess: "allowed" | "denied" | "loading";
  selectingLanguages: boolean;
  upgradeAction: ReactNode;
  onAttentionAction: (action: AttentionAction) => void;
  onTranslateAll: () => void;
  onChooseLanguages: () => void;
  onReviewJob: (job: ApiJob) => void;
  onDownloadTranslations: () => void;
  onRetrySync: () => void;
  isRetryingSync: boolean;
  onReconnect: () => void;
};

export function ProjectOverviewFocusPanel(props: ProjectOverviewFocusPanelProps) {
  const intl = useIntl();
  const { focus, organizationSlug, projectId, project } = props;
  const jobsHref = buildProjectPath(organizationSlug, projectId, "jobs");
  const qaHref = buildProjectPath(organizationSlug, projectId, "qa");
  const settingsHref = buildProjectPath(organizationSlug, projectId, "settings");
  const jobHref = (job: ApiJob) => `${jobsHref}/${encodeURIComponent(job.id)}`;

  switch (focus.kind) {
    case "setup":
      // The setup layout replaces the whole page body.
      return null;

    case "attention":
      return (
        <FocusSection spacing="1u">
          <FocusHeading
            trailing={
              focus.items.length > PROJECT_OVERVIEW_ATTENTION_LIMIT ? (
                <TextLink href={jobsHref}>
                  <FormattedMessage
                    {...messages.moreItems}
                    values={{ count: focus.items.length - PROJECT_OVERVIEW_ATTENTION_LIMIT }}
                  />
                </TextLink>
              ) : null
            }
          >
            <FormattedMessage
              {...(props.viewOnly
                ? messages.projectStatus
                : focus.heading === "updates"
                  ? messages.projectUpdates
                  : messages.needsAttention)}
            />
          </FocusHeading>
          <AttentionList
            items={focus.items}
            viewOnly={props.viewOnly}
            onAction={props.onAttentionAction}
          />
        </FocusSection>
      );

    case "agent-running": {
      const progress = props.agentProgress;
      const percent =
        progress && progress.total > 0
          ? Math.min(99, Math.floor((progress.translated / progress.total) * 100))
          : null;
      const started = focus.jobs
        .map((job) => job.createdAt)
        .toSorted()
        .at(0);
      return (
        <FocusSection>
          <FocusHeading
            trailing={
              <Text tagName="span" size="xsmall" tone="subtle">
                <FormattedMessage {...messages.autoRefresh} />
              </Text>
            }
          >
            <FormattedMessage {...messages.agentRunningTitle} />
          </FocusHeading>
          <Description>
            <FormattedMessage
              {...messages.agentRunningMeta}
              values={{
                files: intl.formatMessage(messages.filesCount, {
                  count: jobSourceFiles(focus.jobs).length || focus.jobs.length,
                }),
                languages: intl.formatMessage(messages.languagesCount, {
                  count: jobLocales(focus.jobs).length,
                }),
                when: started ? formatRelativeTimestamp(started, intl) : "—",
              }}
            />
          </Description>
          <Rows spacing="1u" aria-live="polite">
            <Row spacing="3u" align="spaceBetween" alignY="baseline">
              <Text tagName="span" size="small" weight="medium">
                {progress && progress.total > 0 ? (
                  <FormattedMessage
                    {...messages.agentDrafted}
                    values={{ done: progress.translated, total: progress.total }}
                  />
                ) : (
                  <FormattedMessage {...messages.agentPreparing} />
                )}
              </Text>
              {percent !== null ? (
                <Text tagName="span" size="small" tone="subtle" numeric="tabular">
                  <FormattedMessage {...messages.percent} values={{ percent }} />
                </Text>
              ) : null}
            </Row>
            <div
              role="progressbar"
              aria-label={intl.formatMessage(messages.agentRunningTitle)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent ?? undefined}
              className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className={cn(
                  "h-full rounded-full bg-primary-solid transition-[width] duration-500 ease-out-quint",
                  percent === null && "w-1/4 animate-pulse",
                )}
                style={percent !== null ? { width: `${percent}%` } : undefined}
              />
            </div>
          </Rows>
          <ActionsRow>
            <Button nativeButton={false} render={<Link href={jobHref(focus.jobs[0]!)} />}>
              <FormattedMessage {...messages.viewRunDetails} />
            </Button>
            {props.editorHref ? (
              <Button
                nativeButton={false}
                render={<Link href={props.editorHref} />}
                variant="outline"
              >
                <FormattedMessage {...messages.openEditor} />
              </Button>
            ) : null}
          </ActionsRow>
        </FocusSection>
      );
    }

    case "agent-review": {
      const total = props.agentProgress?.total ?? 0;
      return (
        <FocusSection>
          <FocusHeading
            trailing={
              <TextLink href={jobHref(focus.jobs[0]!)}>
                <FormattedMessage {...messages.viewRun} />
              </TextLink>
            }
          >
            {total > 0 ? (
              <FormattedMessage {...messages.translationsReadyTitle} values={{ count: total }} />
            ) : (
              <FormattedMessage
                {...messages.jobsReadyTitle}
                values={{ count: focus.jobs.length }}
              />
            )}
          </FocusHeading>
          <Description>
            <FormattedMessage
              {...messages.reviewReadyDescription}
              values={{ count: jobLocales(focus.jobs).length }}
            />
          </Description>
          <StatusLine tone="success">
            <FormattedMessage
              {...messages.reviewReadyMeta}
              values={{
                files: intl.formatMessage(messages.filesCount, {
                  count: jobSourceFiles(focus.jobs).length || focus.jobs.length,
                }),
                languages: intl.formatMessage(messages.languagesCount, {
                  count: jobLocales(focus.jobs).length,
                }),
              }}
            />
          </StatusLine>
          <ActionsRow>
            {props.viewOnly ? null : (
              <Button type="button" onClick={() => props.onReviewJob(focus.jobs[0]!)}>
                <FormattedMessage {...messages.reviewProposals} />
              </Button>
            )}
            {props.editorHref ? (
              <Button
                nativeButton={false}
                render={<Link href={props.editorHref} />}
                variant="outline"
              >
                <FormattedMessage {...messages.openEditor} />
              </Button>
            ) : null}
          </ActionsRow>
        </FocusSection>
      );
    }

    case "work-to-translate": {
      const recentlySynced =
        project.lastSyncedAt !== null &&
        Date.now() - Date.parse(project.lastSyncedAt) < 24 * 60 * 60 * 1000;
      const title =
        !props.isDefaultBranch && props.branch
          ? intl.formatMessage(messages.changesOnBranch, { branch: props.branch })
          : intl.formatMessage(recentlySynced ? messages.sourceUpdatedTitle : messages.readyTitle);
      const denied = props.aiAccess === "denied";
      return (
        <FocusSection>
          <FocusHeading
            icon={!props.isDefaultBranch ? <GitBranchIcon className="size-4" aria-hidden /> : null}
            trailing={
              props.untranslatedHref ? (
                <TextLink href={props.untranslatedHref}>
                  <FormattedMessage {...messages.viewChanges} />
                </TextLink>
              ) : null
            }
          >
            {title}
          </FocusHeading>
          <Description>
            <FormattedMessage
              {...(denied ? messages.workDescriptionNoAgent : messages.workDescription)}
              values={{
                words: workAmount(focus, intl),
                languages: intl.formatMessage(messages.languagesCount, {
                  count: focus.locales.length,
                }),
              }}
            />
          </Description>
          <FileChips files={props.changedFiles} />
          {props.viewOnly ? null : (
            <ActionsRow>
              {denied ? (
                <>
                  {props.upgradeAction}
                  {props.untranslatedHref ? (
                    <Button nativeButton={false} render={<Link href={props.untranslatedHref} />}>
                      <FormattedMessage {...messages.openChangedStrings} />
                    </Button>
                  ) : null}
                </>
              ) : (
                <>
                  {props.selectingLanguages ? (
                    <Button type="button" variant="outline" onClick={props.onTranslateAll}>
                      <LightningIcon data-icon="inline-start" />
                      <FormattedMessage
                        {...messages.translateAllLanguages}
                        values={{ count: props.languageCount }}
                      />
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        onClick={props.onTranslateAll}
                        disabled={props.aiAccess === "loading"}
                      >
                        <LightningIcon data-icon="inline-start" />
                        <FormattedMessage {...messages.translateChanges} />
                      </Button>
                      {focus.locales.length > 1 ? (
                        <Button type="button" variant="outline" onClick={props.onChooseLanguages}>
                          <FormattedMessage {...messages.chooseLanguages} />
                        </Button>
                      ) : null}
                    </>
                  )}
                  {props.untranslatedHref ? (
                    <Button
                      nativeButton={false}
                      render={<Link href={props.untranslatedHref} />}
                      variant="outline"
                    >
                      <FormattedMessage {...messages.openChangedStrings} />
                    </Button>
                  ) : null}
                </>
              )}
            </ActionsRow>
          )}
        </FocusSection>
      );
    }

    case "ready-to-review":
      return (
        <FocusSection>
          <FocusHeading
            trailing={
              props.reviewHref ? (
                <TextLink href={props.reviewHref}>
                  <FormattedMessage {...messages.viewStringsToReview} />
                </TextLink>
              ) : null
            }
          >
            <FormattedMessage {...messages.readyForReviewTitle} />
          </FocusHeading>
          <Description>
            <FormattedMessage
              {...messages.readyForReviewDescription}
              values={{
                words: workAmount(focus, intl),
                languages: intl.formatMessage(messages.languagesCount, {
                  count: focus.locales.length,
                }),
              }}
            />
          </Description>
          {props.reviewHref ? (
            <ActionsRow>
              {props.canReview ? (
                <Button nativeButton={false} render={<Link href={props.reviewHref} />}>
                  <FormattedMessage {...messages.reviewInEditor} />
                </Button>
              ) : null}
              <Button type="button" variant="outline" onClick={props.onDownloadTranslations}>
                <DownloadSimpleIcon data-icon="inline-start" />
                <FormattedMessage {...messages.downloadTranslations} />
              </Button>
            </ActionsRow>
          ) : null}
        </FocusSection>
      );

    case "caught-up":
      return (
        <FocusSection>
          <FocusHeading icon={<CheckCircleIcon className="size-5 text-success" aria-hidden />}>
            <FormattedMessage {...messages.allCaughtUp} />
          </FocusHeading>
          <Description>
            <FormattedMessage
              {...messages.allCaughtUpDescription}
              values={{ count: props.languageCount, branch: props.branch ?? "—" }}
            />
          </Description>
          <StatusLine tone="muted">
            <FormattedMessage {...messages.noOpenIssues} />
          </StatusLine>
          <ActionsRow>
            <Button type="button" onClick={props.onDownloadTranslations}>
              <DownloadSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.downloadTranslations} />
            </Button>
            <Button nativeButton={false} render={<Link href={qaHref} />} variant="outline">
              <FormattedMessage {...messages.viewQaResults} />
            </Button>
          </ActionsRow>
        </FocusSection>
      );

    case "tms": {
      const copy = tmsCopy(focus.status);
      const values = { provider: props.providerLabel, project: project.name };
      return (
        <FocusSection>
          <FocusHeading
            trailing={
              <TextLink href={settingsHref}>
                <FormattedMessage {...messages.connectionSettings} />
              </TextLink>
            }
          >
            <FormattedMessage {...copy.title} values={values} />
          </FocusHeading>
          <Description>
            <FormattedMessage {...copy.description} values={values} />
          </Description>
          {focus.status === "connected" || focus.status === "reconnected" ? (
            <StatusLine tone="success">
              <FormattedMessage
                {...(focus.status === "connected"
                  ? messages.tmsLastSyncSucceeded
                  : messages.tmsSyncComplete)}
                values={{ count: props.languageCount }}
              />
            </StatusLine>
          ) : focus.status === "delayed" ? (
            <StatusLine tone="warning">
              <FormattedMessage
                {...messages.tmsLastAttempt}
                values={{
                  when: project.lastSyncErrorAt
                    ? formatRelativeTimestamp(project.lastSyncErrorAt, intl)
                    : "—",
                  reason:
                    project.lastSyncErrorMessage ?? intl.formatMessage(messages.tmsNoResponse),
                }}
              />
            </StatusLine>
          ) : (
            <StatusLine tone="destructive">
              <FormattedMessage {...messages.tmsAuthorizationRequired} />
            </StatusLine>
          )}
          <ActionsRow>
            {focus.status === "delayed" ? (
              <Button type="button" onClick={props.onRetrySync} disabled={props.isRetryingSync}>
                <FormattedMessage
                  {...(props.isRetryingSync ? messages.retryingSync : messages.retrySync)}
                />
              </Button>
            ) : focus.status === "disconnected" ? (
              <Button type="button" onClick={props.onReconnect}>
                <FormattedMessage {...messages.reconnect} values={values} />
              </Button>
            ) : project.externalProjectUrl ? (
              <Button
                nativeButton={false}
                render={<a href={project.externalProjectUrl} target="_blank" rel="noreferrer" />}
              >
                <FormattedMessage {...messages.openInProvider} values={values} />
                <ArrowSquareOutIcon data-icon="inline-end" />
              </Button>
            ) : null}
          </ActionsRow>
        </FocusSection>
      );
    }

    default:
      return assertNever(focus);
  }
}

function SetupStep({
  done,
  icon,
  title,
  description,
  action,
}: {
  done: boolean;
  icon: ReactNode;
  title: ReactNode;
  description: ReactNode;
  action: ReactNode;
}) {
  return (
    <li className="flex items-center gap-4 border-b border-border/60 py-4">
      <span
        className={cn(
          "inline-flex size-5 shrink-0 items-center justify-center [&_svg]:size-5",
          done ? "text-success" : "text-muted-foreground",
        )}
        aria-hidden
      >
        {done ? <CheckCircleIcon /> : icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Text tagName="span" size="small" weight="medium">
          {title}
        </Text>
        <Text tagName="span" size="small" tone="subtle">
          {description}
        </Text>
      </span>
      {action}
    </li>
  );
}

/** A project with nothing to show yet, for people who cannot set it up. */
export function ProjectOverviewSetupViewOnly() {
  return (
    <section className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
      <Title tagName="h2" typographyRole="section-title">
        <FormattedMessage {...messages.notSetUpTitle} />
      </Title>
      <TypographyP size="small" tone="subtle" wrapStyle="pretty">
        <FormattedMessage {...messages.notSetUpDescription} />
      </TypographyP>
    </section>
  );
}

/** A project with nothing to show yet: bring in source files, then finish setup. */
export function ProjectOverviewSetup({
  organizationSlug,
  projectId,
  project,
}: {
  organizationSlug: string;
  projectId: string;
  project: ProjectListRow;
}) {
  const intl = useIntl();
  const filesHref = buildProjectPath(organizationSlug, projectId, "files");
  const settingsHref = buildProjectPath(organizationSlug, projectId, "settings");
  const source = project.sourceLocale
    ? formatLocaleDisplayName(intl, project.sourceLocale)
    : intl.formatMessage(messages.noSourceLanguage);
  const steps = [true, project.targetLocales.length > 0, Boolean(project.sourceLocaleLocked)];
  const complete = steps.filter(Boolean).length;

  return (
    <Rows spacing="4u">
      <section className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
        <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary-muted text-primary">
          <FolderSimpleIcon className="size-5" weight="fill" aria-hidden />
        </span>
        <Title tagName="h2" typographyRole="section-title">
          <FormattedMessage {...messages.addSourceFiles} />
        </Title>
        <TypographyP size="small" tone="subtle" wrapStyle="pretty">
          <FormattedMessage {...messages.addSourceFilesDescription} values={{ source }} />
        </TypographyP>
        <Row spacing="1u" wrap="wrap" align="center">
          <Button nativeButton={false} render={<Link href={filesHref} />}>
            <UploadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.uploadFiles} />
          </Button>
          <Button nativeButton={false} render={<Link href={settingsHref} />} variant="outline">
            <GitBranchIcon data-icon="inline-start" />
            <FormattedMessage {...messages.connectRepository} />
          </Button>
        </Row>
      </section>

      <Rows spacing="0.5u" tagName="section" aria-labelledby="project-overview-setup">
        <Row spacing="3u" align="spaceBetween" alignY="baseline">
          <Title tagName="h2" typographyRole="section-title" id="project-overview-setup">
            <FormattedMessage {...messages.projectSetup} />
          </Title>
          <Text tagName="span" size="small" weight="medium" tone="info">
            <FormattedMessage {...messages.setupProgress} values={{ done: complete, total: 3 }} />
          </Text>
        </Row>
        <ol className="flex flex-col">
          <SetupStep
            done={steps[0]!}
            icon={<CheckCircleIcon />}
            title={<FormattedMessage {...messages.setupSourceTitle} />}
            description={
              <FormattedMessage {...messages.setupSourceDescription} values={{ source }} />
            }
            action={
              project.sourceLocaleLocked ? null : (
                <Button
                  nativeButton={false}
                  render={<Link href={settingsHref} />}
                  variant="outline"
                  size="sm"
                >
                  <FormattedMessage {...messages.change} />
                </Button>
              )
            }
          />
          <SetupStep
            done={steps[1]!}
            icon={<TextAaIcon />}
            title={<FormattedMessage {...messages.setupTargetsTitle} />}
            description={<FormattedMessage {...messages.setupTargetsDescription} />}
            action={
              <Button
                nativeButton={false}
                render={<Link href={settingsHref} />}
                variant="outline"
                size="sm"
              >
                <FormattedMessage {...messages.addLanguages} />
              </Button>
            }
          />
          <SetupStep
            done={steps[2]!}
            icon={<FileTextIcon />}
            title={<FormattedMessage {...messages.setupImportTitle} />}
            description={<FormattedMessage {...messages.setupImportDescription} />}
            action={
              <Button
                nativeButton={false}
                render={<Link href={filesHref} />}
                variant="outline"
                size="sm"
              >
                <FormattedMessage {...messages.viewFiles} />
              </Button>
            }
          />
        </ol>
      </Rows>
    </Rows>
  );
}
