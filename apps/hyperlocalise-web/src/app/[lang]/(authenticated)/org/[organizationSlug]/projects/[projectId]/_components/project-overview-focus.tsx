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
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import {
  FailedIcon,
  ForwardIcon,
  NeedsReviewIcon,
  QaIcon,
  QueuedIcon,
} from "@/components/ui/app-icons";
import { IconTile } from "@/components/ui/icon-tile";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import type { ReactNode } from "react";
import {
  ArrowSquareOutIcon,
  CheckCircleIcon,
  DownloadSimpleIcon,
  TranslateIcon,
  FileTextIcon,
  GitBranchIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { List } from "@/components/ui/list";
import { Progress } from "@/components/ui/progress";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import type { AiFeaturesAccessStatus } from "@/lib/billing/use-ai-features-access";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type { ProjectSourceChanges } from "@/lib/go-svc/go-svc-project-api";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import { RelativeTime } from "@/components/ui/relative-time";

import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";
import { getJobName, getJobTargetLocaleIds, type ApiJob } from "../../../jobs/_components/job-row";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";
import { percentDone, percentOf } from "@/lib/primitives/percent-done";

import type {
  AttentionItem,
  JobProgressSummary,
  ProjectOverviewFocus,
  TmsStatus,
} from "./project-overview-focus-model";
import type { ContentSource } from "@/packages/projects/tracking-syncs/content-source";
import { sourceCauseMessage } from "@/packages/projects/tracking-syncs/source-state";
import { sourceStateMessages } from "@/packages/projects/tracking-syncs/source-state.messages";
import { sourcesTableMessages } from "@/packages/projects/tracking-syncs/sources-table.messages";
import { jobLocales, jobSourceFiles, sourceFileName } from "./project-overview-focus-model";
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

/** "2 new strings and 3 changed strings", leaving out a count of zero. */
function changedStringsAmount(changes: ProjectSourceChanges, intl: IntlShape) {
  return intl.formatList([
    ...(changes.newStrings > 0
      ? [intl.formatMessage(messages.newStringsCount, { count: changes.newStrings })]
      : []),
    ...(changes.changedStrings > 0
      ? [intl.formatMessage(messages.changedStringsCount, { count: changes.changedStrings })]
      : []),
  ]);
}

/** The panel names this many files. */
export const PROJECT_OVERVIEW_FILE_LIMIT = 4;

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
    <OrgNavLink
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:underline"
    >
      {children}
      {external ? <ArrowSquareOutIcon className="size-3.5" /> : <ForwardIcon className="size-4" />}
    </OrgNavLink>
  );
}

function StatusLine({
  tone,
  children,
}: {
  tone: "success" | "warning" | "destructive";
  children: ReactNode;
}) {
  const Icon = tone === "success" ? CheckCircleIcon : WarningCircleIcon;
  return (
    <Row spacing="1u" alignY="center">
      <Icon
        className={cn(
          "size-4 shrink-0",
          tone === "success" && "text-success",
          tone === "warning" && "text-warning",
          tone === "destructive" && "text-destructive",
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
  failed: { Icon: FailedIcon, tone: "destructive" },
  "retry-queued": { Icon: QueuedIcon, tone: "subtle" },
  review: { Icon: NeedsReviewIcon, tone: "warning" },
  qa: { Icon: QaIcon, tone: "warning" },
  sync: { Icon: FailedIcon, tone: "destructive" },
} as const;

export type AttentionAction =
  | { kind: "inspect-job"; job: ApiJob }
  | { kind: "view-run"; job: ApiJob }
  | { kind: "review-job"; job: ApiJob }
  | { kind: "open-qa" }
  | { kind: "open-sync"; source: ContentSource };

function attentionCopy(item: AttentionItem, viewOnly: boolean, intl: IntlShape) {
  switch (item.kind) {
    case "failed":
      return {
        title: intl.formatMessage(messages.jobFailedTitle, { name: jobTitle(item.job, intl) }),
        subtitle: intl.formatMessage(messages.jobFailedSubtitle, {
          locales: localeList(getJobTargetLocaleIds(item.job), intl),
          when: formatRelativeTimestamp(item.job.updatedAt, intl, undefined, { inSentence: true }),
        }),
        action: intl.formatMessage(viewOnly ? messages.viewJob : messages.inspectJob),
        primary: !viewOnly,
      };
    case "retry-queued":
      return {
        title: intl.formatMessage(messages.retryQueuedTitle, { name: jobTitle(item.job, intl) }),
        subtitle: intl.formatMessage(messages.retryQueuedSubtitle, {
          locales: localeList(getJobTargetLocaleIds(item.job), intl),
          when: formatRelativeTimestamp(item.job.updatedAt, intl, undefined, { inSentence: true }),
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
    case "sync": {
      const { name, cause, lastSyncedAt } = item.source;
      return {
        title: intl.formatMessage(messages.syncFailedTitle, { name }),
        subtitle: [
          cause ? intl.formatMessage(sourceCauseMessage(cause)) : null,
          lastSyncedAt
            ? intl.formatMessage(sourceStateMessages.lastSyncedAt, {
                time: formatRelativeTimestamp(lastSyncedAt, intl, undefined, { inSentence: true }),
              })
            : intl.formatMessage(sourceStateMessages.nothingSyncedYet),
        ]
          .filter(Boolean)
          .join(" · "),
        action: intl.formatMessage(sourcesTableMessages.seeWhy),
        primary: false,
      };
    }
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
    case "sync":
      return { kind: "open-sync", source: item.source };
    default:
      return assertNever(item);
  }
}

function attentionKey(item: AttentionItem) {
  switch (item.kind) {
    case "qa":
      return "qa";
    case "sync":
      return `sync:${item.source.id}`;
    default:
      return `${item.kind}:${item.job.id}`;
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
    <Rows tagName="ul" role="list" spacing="0" dividers="faint">
      {items.slice(0, PROJECT_OVERVIEW_ATTENTION_LIMIT).map((item) => {
        const copy = attentionCopy(item, viewOnly, intl);
        const { Icon, tone } = ATTENTION_ICON[item.kind];
        const key = attentionKey(item);
        const icon = (
          <IconTile tone={tone}>
            <Icon className="size-4" />
          </IconTile>
        );
        if (variant === "mobile") {
          return (
            <Box tagName="li" key={key}>
              <button
                type="button"
                onClick={() => onAction(attentionAction(item))}
                className="flex w-full items-center gap-3 py-2.5 text-start outline-none focus-visible:bg-accent-muted"
              >
                {icon}
                <Box
                  tagName="span"
                  display="flex"
                  minWidth="0"
                  flexSize="grow"
                  flexDirection="column"
                >
                  <Text tagName="span" weight="medium" lineClamp={1}>
                    {copy.title}
                  </Text>
                  <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
                    {copy.subtitle} · {copy.action}
                  </Text>
                </Box>
                <ForwardIcon className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </Box>
          );
        }
        return (
          <Box tagName="li" key={key} display="flex" alignY="center" spacing="1.5u" paddingY="1u">
            {icon}
            <Box tagName="span" display="flex" minWidth="0" flexSize="grow" flexDirection="column">
              <Text tagName="span" size="small" weight="medium" lineClamp={1}>
                {copy.title}
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
                {copy.subtitle}
              </Text>
            </Box>
            <Button
              type="button"
              size="sm"
              variant={copy.primary ? "default" : "outline"}
              onClick={() => onAction(attentionAction(item))}
            >
              {copy.action}
            </Button>
          </Box>
        );
      })}
    </Rows>
  );
}

/** `key` tells apart files of the same name in different folders. */
export type FileChip = { key: string; name: string; count?: number };

function FileChips({ files }: { files: readonly FileChip[] }) {
  if (files.length === 0) return null;
  return (
    <List direction="row" spacing="1u">
      {files.map((file) => (
        <Box
          tagName="li"
          key={file.key}
          display="inline-flex"
          minWidth="0"
          alignY="center"
          spacing="1u"
          borderRadius="medium"
          border="standard"
          background="surface"
          paddingX="1.5u"
          paddingY="0.5u"
          textSize="small"
          textTone="content"
        >
          <FileKindIcon path={file.name} size="small" />
          <Text tagName="span" maxWidth="12rem" size="inherit">
            <MiddleCutText>{file.name}</MiddleCutText>
          </Text>
          {file.count !== undefined ? (
            <Text tagName="span" tone="subtle" numeric="tabular" size="inherit">
              {file.count}
            </Text>
          ) : null}
        </Box>
      ))}
    </List>
  );
}

function tmsCopy(status: TmsStatus) {
  switch (status) {
    case "connected":
      return { title: messages.tmsConnectedTitle, description: messages.tmsConnectedDescription };
    case "disconnected":
      return {
        title: messages.tmsDisconnectedTitle,
        description: messages.tmsDisconnectedDescription,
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
  /** The editor filtered to the strings the last sync or upload added or changed. */
  changesHref: string | null;
  /** The editor filtered to strings awaiting approval. */
  reviewHref: string | null;
  /** Files that still have words to translate, from file progress. */
  changedFiles: readonly FileChip[];
  agentProgress: JobProgressSummary | null;
  aiAccess: AiFeaturesAccessStatus;
  selectingLanguages: boolean;
  upgradeAction: ReactNode;
  onAttentionAction: (action: AttentionAction) => void;
  onTranslateAll: () => void;
  onChooseLanguages: () => void;
  onReviewJob: (job: ApiJob) => void;
  onDownloadTranslations: () => void;
  /** Set for two seconds after a download, for the button that started it. */
  downloadedLabel?: string | null;
  onReconnect: () => void;
};

/** The heading of a state with strings to translate; it names the branch when it is not the default. */
function WorkHeading({
  isDefaultBranch,
  branch,
  title,
  linkHref,
  linkLabel,
}: Pick<ProjectOverviewFocusPanelProps, "isDefaultBranch" | "branch"> & {
  title: ReactNode;
  linkHref: string | null;
  linkLabel: ReactNode;
}) {
  return (
    <FocusHeading
      icon={!isDefaultBranch ? <GitBranchIcon className="size-4" aria-hidden /> : null}
      trailing={linkHref ? <TextLink href={linkHref}>{linkLabel}</TextLink> : null}
    >
      {!isDefaultBranch && branch ? (
        <FormattedMessage {...messages.changesOnBranch} values={{ branch }} />
      ) : (
        title
      )}
    </FocusHeading>
  );
}

/** Translate with the agent, or open the strings in the editor. */
function WorkActions({
  viewOnly,
  aiAccess,
  upgradeAction,
  selectingLanguages,
  languageCount,
  onTranslateAll,
  onChooseLanguages,
  canTranslate,
  canChooseLanguages,
  openHref,
  openLabel,
}: Pick<
  ProjectOverviewFocusPanelProps,
  | "viewOnly"
  | "aiAccess"
  | "upgradeAction"
  | "selectingLanguages"
  | "languageCount"
  | "onTranslateAll"
  | "onChooseLanguages"
> & {
  /** False when every string has a translation already, so the agent has nothing to draft. */
  canTranslate: boolean;
  canChooseLanguages: boolean;
  openHref: string | null;
  openLabel: ReactNode;
}) {
  if (viewOnly) return null;
  const agentOffered = canTranslate && (aiAccess === "allowed" || aiAccess === "loading");
  return (
    <ActionsRow>
      {!agentOffered ? (
        canTranslate && aiAccess === "denied" ? (
          upgradeAction
        ) : null
      ) : selectingLanguages ? (
        <Button type="button" variant="outline" onClick={onTranslateAll}>
          {/* oxlint-disable-next-line hyperlocalise/ai-button-cost -- It opens the dialog that shows the cost. */}
          <UnicornIcon data-icon="inline-start" />
          <FormattedMessage {...messages.translateAllLanguages} values={{ count: languageCount }} />
        </Button>
      ) : (
        <>
          <Button type="button" onClick={onTranslateAll} disabled={aiAccess === "loading"}>
            {/* oxlint-disable-next-line hyperlocalise/ai-button-cost -- It opens the dialog that shows the cost. */}
            <UnicornIcon data-icon="inline-start" />
            <FormattedMessage {...messages.translateChanges} />
          </Button>
          {canChooseLanguages ? (
            <Button type="button" variant="outline" onClick={onChooseLanguages}>
              <FormattedMessage {...messages.chooseLanguages} />
            </Button>
          ) : null}
        </>
      )}
      {openHref ? (
        <Button
          render={<OrgNavLink href={openHref} />}
          variant={agentOffered ? "outline" : "default"}
        >
          {openLabel}
        </Button>
      ) : null}
    </ActionsRow>
  );
}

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
          ? Math.min(99, percentOf(progress.translated, progress.total))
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
                when: <RelativeTime inSentence value={started} />,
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
                  <FormattedMessage
                    {...messages.percent}
                    values={{ percent: percentDone(percent) }}
                  />
                </Text>
              ) : null}
            </Row>
            <Progress
              size="medium"
              value={percent}
              aria-label={intl.formatMessage(messages.agentRunningTitle)}
            />
          </Rows>
          <ActionsRow>
            <Button render={<OrgNavLink href={jobHref(focus.jobs[0]!)} />}>
              <FormattedMessage {...messages.viewRunDetails} />
            </Button>
            {props.editorHref ? (
              <Button render={<OrgNavLink href={props.editorHref} />} variant="outline">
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
              <Button render={<OrgNavLink href={props.editorHref} />} variant="outline">
                <FormattedMessage {...messages.openEditor} />
              </Button>
            ) : null}
          </ActionsRow>
        </FocusSection>
      );
    }

    case "source-updated": {
      const { changes } = focus;
      const denied = props.aiAccess === "denied" || props.aiAccess === "switched_off";
      const untranslated = changes.locales.filter((row) => row.untranslatedStrings > 0);
      return (
        <FocusSection>
          <WorkHeading
            {...props}
            title={<FormattedMessage {...messages.sourceUpdatedTitle} />}
            linkHref={props.changesHref}
            linkLabel={<FormattedMessage {...messages.viewChanges} />}
          />
          <Description>
            <FormattedMessage
              {...(untranslated.length === 0
                ? messages.sourceUpdatedDescriptionTranslated
                : denied
                  ? messages.sourceUpdatedDescriptionNoAgent
                  : messages.sourceUpdatedDescription)}
              values={{
                strings: changedStringsAmount(changes, intl),
                files:
                  changes.files.length === 1
                    ? sourceFileName(changes.files[0]!.sourcePath)
                    : intl.formatMessage(messages.filesCount, { count: changes.files.length }),
              }}
            />
          </Description>
          <FileChips
            files={changes.files.slice(0, PROJECT_OVERVIEW_FILE_LIMIT).map((file) => ({
              key: file.sourcePath,
              name: sourceFileName(file.sourcePath),
              count: file.newStrings + file.changedStrings,
            }))}
          />
          <WorkActions
            {...props}
            canTranslate={untranslated.length > 0}
            canChooseLanguages={untranslated.length > 1}
            openHref={props.changesHref}
            openLabel={<FormattedMessage {...messages.openChangedStrings} />}
          />
        </FocusSection>
      );
    }

    case "work-to-translate":
      return (
        <FocusSection>
          <WorkHeading
            {...props}
            title={<FormattedMessage {...messages.readyTitle} />}
            linkHref={props.untranslatedHref}
            linkLabel={<FormattedMessage {...messages.viewStrings} />}
          />
          <Description>
            <FormattedMessage
              {...(props.aiAccess === "denied" || props.aiAccess === "switched_off"
                ? messages.workDescriptionNoAgent
                : messages.workDescription)}
              values={{
                words: workAmount(focus, intl),
                languages: intl.formatMessage(messages.languagesCount, {
                  count: focus.locales.length,
                }),
              }}
            />
          </Description>
          <FileChips files={props.changedFiles} />
          <WorkActions
            {...props}
            canTranslate
            canChooseLanguages={focus.locales.length > 1}
            openHref={props.untranslatedHref}
            openLabel={<FormattedMessage {...messages.openUntranslatedStrings} />}
          />
        </FocusSection>
      );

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
                <Button render={<OrgNavLink href={props.reviewHref} />}>
                  <FormattedMessage {...messages.reviewInEditor} />
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                onClick={props.onDownloadTranslations}
                done={props.downloadedLabel}
              >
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
          <Empty frame="dashed">
            <EmptyHeader>
              <EmptyScene scene="rest" />
              <EmptyTitle tagName="h2" id={FOCUS_HEADING_ID}>
                <FormattedMessage {...messages.allCaughtUp} />
              </EmptyTitle>
              <EmptyDescription>
                <FormattedMessage
                  {...(props.branch
                    ? messages.allCaughtUpDescription
                    : messages.allCaughtUpNoBranch)}
                  values={{ count: props.languageCount, branch: props.branch }}
                />
              </EmptyDescription>
              <EmptyDescription>
                <FormattedMessage {...messages.noOpenIssues} />
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Row spacing="1u" wrap="wrap" align="center">
                <Button
                  type="button"
                  onClick={props.onDownloadTranslations}
                  done={props.downloadedLabel}
                >
                  <DownloadSimpleIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.downloadTranslations} />
                </Button>
                <Button render={<OrgNavLink href={qaHref} />} variant="outline">
                  <FormattedMessage {...messages.viewQaResults} />
                </Button>
              </Row>
            </EmptyContent>
          </Empty>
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
          <ActionsRow>
            {focus.status === "disconnected" ? (
              <Button type="button" onClick={props.onReconnect}>
                <FormattedMessage {...messages.reconnect} values={values} />
              </Button>
            ) : project.externalProjectUrl ? (
              <Button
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
    <Box
      tagName="li"
      display="flex"
      alignY="center"
      spacing="2u"
      border="bottom"
      borderTone="faint"
      paddingY="2u"
    >
      <span
        className={cn(
          "inline-flex size-5 shrink-0 items-center justify-center [&_svg]:size-5",
          done ? "text-success" : "text-muted-foreground",
        )}
        aria-hidden
      >
        {done ? <CheckCircleIcon /> : icon}
      </span>
      <Box
        tagName="span"
        display="flex"
        minWidth="0"
        flexSize="grow"
        flexDirection="column"
        spacing="0.25u"
      >
        <Text tagName="span" size="small" weight="medium">
          {title}
        </Text>
        <Text tagName="span" size="small" tone="subtle">
          {description}
        </Text>
      </Box>
      {action}
    </Box>
  );
}

/** A project with nothing to show yet, for people who cannot set it up. */
export function ProjectOverviewSetupViewOnly() {
  return (
    <Empty frame="dashed">
      <EmptyHeader>
        <EmptyScene scene="files" />
        <EmptyTitle tagName="h2">
          <FormattedMessage {...messages.notSetUpTitle} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.notSetUpDescription} />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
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
      <Empty frame="dashed">
        <EmptyHeader>
          <EmptyScene scene="files" />
          <EmptyTitle tagName="h2">
            <FormattedMessage {...messages.addSourceFiles} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage {...messages.addSourceFilesDescription} values={{ source }} />
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Row spacing="1u" wrap="wrap" align="center">
            <Button render={<OrgNavLink href={filesHref} />}>
              <UploadSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.uploadFiles} />
            </Button>
            <Button render={<OrgNavLink href={settingsHref} />} variant="outline">
              <GitBranchIcon data-icon="inline-start" />
              <FormattedMessage {...messages.connectRepository} />
            </Button>
          </Row>
        </EmptyContent>
      </Empty>

      <Rows spacing="0.5u" tagName="section" aria-labelledby="project-overview-setup">
        <Row spacing="3u" align="spaceBetween" alignY="baseline">
          <Title tagName="h2" typographyRole="section-title" id="project-overview-setup">
            <FormattedMessage {...messages.projectSetup} />
          </Title>
          <Text tagName="span" size="small" weight="medium" tone="info">
            <FormattedMessage {...messages.setupProgress} values={{ done: complete, total: 3 }} />
          </Text>
        </Row>
        <List ordered spacing="0">
          <SetupStep
            done={steps[0]!}
            icon={<CheckCircleIcon />}
            title={<FormattedMessage {...messages.setupSourceTitle} />}
            description={
              <FormattedMessage {...messages.setupSourceDescription} values={{ source }} />
            }
            action={
              project.sourceLocaleLocked ? null : (
                <Button render={<OrgNavLink href={settingsHref} />} variant="outline" size="sm">
                  <FormattedMessage {...messages.change} />
                </Button>
              )
            }
          />
          <SetupStep
            done={steps[1]!}
            icon={<TranslateIcon />}
            title={<FormattedMessage {...messages.setupTargetsTitle} />}
            description={<FormattedMessage {...messages.setupTargetsDescription} />}
            action={
              <Button render={<OrgNavLink href={settingsHref} />} variant="outline" size="sm">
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
              <Button render={<OrgNavLink href={filesHref} />} variant="outline" size="sm">
                <FormattedMessage {...messages.viewFiles} />
              </Button>
            }
          />
        </List>
      </Rows>
    </Rows>
  );
}
