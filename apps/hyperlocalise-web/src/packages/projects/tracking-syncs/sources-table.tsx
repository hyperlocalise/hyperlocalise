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
import { NoValue } from "@/components/ui/no-value";
import {
  ArticleIcon,
  ArrowDownIcon,
  ArrowsClockwiseIcon,
  ArrowsDownUpIcon,
  ArrowUpIcon,
  ClockIcon,
  CodeIcon,
  DownloadSimpleIcon,
  FlowArrowIcon,
  FolderSimpleIcon,
  GitCommitIcon,
  HandTapIcon,
  HourglassIcon,
  MinusIcon,
  type Icon,
} from "@phosphor-icons/react";
import { cloneElement, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { ChatIcon, ImportIcon, IntegrationsIcon, JobsIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RelativeTime } from "@/components/ui/relative-time";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableGroupRow,
  TableHead,
  TableHeader,
  TableLoadingRows,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useAction } from "@/hooks/use-action";

import {
  isService,
  serviceName,
  type AddedFileGroup,
  type ContentSource,
  type FileOrigin,
  type NewContentHandling,
  type ProjectSources,
  type SourceStatus,
  type SourceTrigger,
} from "./content-source";
import { OriginIcon } from "./origin-icon";
import { sourcesTableMessages as messages } from "./sources-table.messages";

const COLUMN_COUNT = 7;

type Tone = ComponentProps<typeof Text>["tone"];
type Cue = { icon: Icon; tone: Tone; message: MessageDescriptor };

const TRIGGERS = {
  manual: { icon: HandTapIcon, tone: "subtle", message: messages.manual },
  hourly: { icon: ClockIcon, tone: "info", message: messages.hourly },
  daily: { icon: ClockIcon, tone: "info", message: messages.daily },
  weekly: { icon: ClockIcon, tone: "info", message: messages.weekly },
  push: { icon: GitCommitIcon, tone: "positive", message: messages.push },
  publish: { icon: ArticleIcon, tone: "positive", message: messages.publish },
  service_change: {
    icon: ArrowsClockwiseIcon,
    tone: "positive",
    message: messages.service_change,
  },
  file_added: { icon: ImportIcon, tone: "positive", message: messages.file_added },
  chat: { icon: ChatIcon, tone: "primary", message: messages.chat },
  other: { icon: FlowArrowIcon, tone: "subtle", message: messages.other },
} satisfies Record<SourceTrigger, Cue>;

const NEW_CONTENT = {
  ai: { icon: UnicornIcon, tone: "primary", message: messages.ai },
  job: { icon: JobsIcon, tone: "info", message: messages.job },
  workflow: { icon: FlowArrowIcon, tone: "info", message: messages.workflow },
  wait: { icon: HourglassIcon, tone: "warn", message: messages.wait },
} satisfies Record<NewContentHandling, Cue>;

const NOTHING_NEW: Cue = { icon: MinusIcon, tone: "subtle", message: messages.nothingNew };

const STATUSES: Record<SourceStatus, { kind: StatusKind; message: MessageDescriptor }> = {
  never: { kind: "queued", message: messages.never },
  running: { kind: "running", message: messages.running },
  synced: { kind: "done", message: messages.synced },
  needs_look: { kind: "problem", message: messages.needs_look },
  failed: { kind: "failed", message: messages.failed },
  skipped: { kind: "stopped", message: messages.skipped },
  paused: { kind: "stopped", message: messages.paused },
};

const DOWNLOAD: Cue = { icon: DownloadSimpleIcon, tone: "subtle", message: messages.byDownload };
const PLUGIN: Cue = { icon: IntegrationsIcon, tone: "info", message: messages.inPlugin };

type ToolOrigin = Exclude<FileOrigin, ContentSource["service"]>;

const TOOLS: Record<
  ToolOrigin,
  { name: MessageDescriptor; detail: MessageDescriptor; back: Cue; runs: Cue }
> = {
  uploads: {
    name: messages.uploads,
    detail: messages.uploadsDetail,
    back: DOWNLOAD,
    runs: TRIGGERS.manual,
  },
  figma: {
    name: messages.figma,
    detail: messages.pluginDetail,
    back: PLUGIN,
    runs: TRIGGERS.manual,
  },
  canva: {
    name: messages.canva,
    detail: messages.pluginDetail,
    back: PLUGIN,
    runs: TRIGGERS.manual,
  },
  sanity_plugin: {
    name: messages.sanity_plugin,
    detail: messages.pluginDetail,
    back: PLUGIN,
    runs: TRIGGERS.manual,
  },
  api: {
    name: messages.api,
    detail: messages.apiDetail,
    back: { icon: CodeIcon, tone: "info", message: messages.inCli },
    runs: { icon: CodeIcon, tone: "info", message: messages.fromScript },
  },
  agent: {
    name: messages.agent,
    detail: messages.agentDetail,
    back: DOWNLOAD,
    runs: TRIGGERS.chat,
  },
  translations: {
    name: messages.translations,
    detail: messages.translationsDetail,
    back: DOWNLOAD,
    runs: TRIGGERS.manual,
  },
  sample: {
    name: messages.sample,
    detail: messages.sampleDetail,
    back: DOWNLOAD,
    runs: TRIGGERS.manual,
  },
  other: {
    name: messages.otherOrigin,
    detail: messages.otherDetail,
    back: DOWNLOAD,
    runs: TRIGGERS.manual,
  },
};

function toolRow(origin: FileOrigin) {
  return isService(origin)
    ? {
        name: serviceName(origin),
        detail: messages.serviceDetail,
        back: DOWNLOAD,
        runs: {
          icon: ArrowsClockwiseIcon,
          tone: "positive",
          message: messages.bySync,
        } satisfies Cue,
      }
    : TOOLS[origin];
}

function sendsBack(source: ContentSource): Cue {
  if (!source.sendsBack) {
    return { icon: ArrowDownIcon, tone: "info", message: messages.importOnly };
  }
  return {
    icon: source.bringsIn ? ArrowsDownUpIcon : ArrowUpIcon,
    tone: "info",
    message:
      source.service === "gitlab"
        ? messages.mergeRequest
        : source.service === "github" || source.service === "bitbucket"
          ? messages.pullRequest
          : messages.toService,
  };
}

/** One line that is cut where it doesn't fit, and shows in full on hover. */
function Line({
  size,
  tone,
  weight,
  children,
}: Pick<ComponentProps<typeof Text>, "size" | "tone" | "weight" | "children">) {
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger
        render={<Text tagName="div" size={size} tone={tone} weight={weight} lineClamp={1} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{children}</TooltipContent>
    </Tooltip>
  );
}

/** An icon, a line, and a quieter line under it. */
function CueLines({
  icon,
  detail,
  children,
}: {
  icon: ReactNode;
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Row spacing="1u" alignY="center" minWidth="0">
      {icon}
      <Box minWidth="0" flexSize="grow">
        {children}
        {detail ? (
          <Line size="xsmall" tone="subtle">
            {detail}
          </Line>
        ) : null}
      </Box>
    </Row>
  );
}

function CueCell({ cue, detail }: { cue: Cue; detail?: ReactNode }) {
  const { icon: CueIcon, tone, message } = cue;
  return (
    <CueLines
      icon={
        <Text tagName="span" size="small" tone={tone} aria-hidden flexSize="fixed">
          <CueIcon className="size-4" />
        </Text>
      }
      detail={detail}
    >
      <Line size="small">
        <FormattedMessage {...message} />
      </Line>
    </CueLines>
  );
}

function FolderCell({ folder, fileCount }: { folder: string | null; fileCount: number | null }) {
  const intl = useIntl();
  return (
    <CueLines
      icon={
        <Text tagName="span" size="small" tone="info" aria-hidden flexSize="fixed">
          <FolderSimpleIcon className="size-4" weight="fill" />
        </Text>
      }
      detail={
        fileCount === null ? undefined : (
          <FormattedMessage {...messages.fileCount} values={{ count: fileCount }} />
        )
      }
    >
      <Line size="small" tone={folder ? undefined : "subtle"}>
        {folder ? (
          `${folder}/`
        ) : fileCount === null ? (
          <NoValue label={intl.formatMessage(messages.noFolder)} />
        ) : (
          <FormattedMessage {...messages.wholeProject} />
        )}
      </Line>
    </CueLines>
  );
}

function sourceDetail(source: ContentSource, via: string | null): string {
  return [
    serviceName(source.service),
    source.resource,
    source.branch,
    source.serviceFolder && `${source.serviceFolder}/`,
    via,
  ]
    .filter(Boolean)
    .join(" · ");
}

function SourceRow({
  source,
  link,
  onSyncNow,
}: {
  source: ContentSource;
  link: ReactElement;
  onSyncNow?: () => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const syncNow = useAction<void>({
    onStart: failure.clear,
    run: async () => onSyncNow?.(),
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.syncFailed), error),
  });
  const via =
    source.setUpIn === "automation"
      ? intl.formatMessage(messages.viaAutomation)
      : source.setUpIn === "workflow"
        ? intl.formatMessage(messages.viaWorkflow)
        : null;
  const needsLook = source.status === "failed" || source.status === "needs_look";
  const status = STATUSES[source.status];

  return (
    <>
      <TableRow>
        <TableRowHeader>
          <CueLines
            icon={<OriginIcon origin={source.service} />}
            detail={sourceDetail(source, via)}
          >
            <Line size="small" weight="medium">
              {cloneElement(link, undefined, source.name)}
            </Line>
          </CueLines>
        </TableRowHeader>
        <TableCell label={<FormattedMessage {...messages.folder} />}>
          {source.bringsIn ? (
            <FolderCell folder={source.projectFolder} fileCount={source.fileCount} />
          ) : (
            <CueCell cue={NOTHING_NEW} />
          )}
        </TableCell>
        <TableCell label={<FormattedMessage {...messages.sendsBack} />}>
          <CueCell cue={sendsBack(source)} />
        </TableCell>
        <TableCell label={<FormattedMessage {...messages.runs} />}>
          <CueCell
            cue={TRIGGERS[source.trigger]}
            detail={
              source.alsoOnPush ? (
                <FormattedMessage
                  {...(source.service === "contentful"
                    ? messages.alsoOnPublish
                    : messages.alsoOnPush)}
                />
              ) : source.nextRunAt ? (
                <FormattedMessage
                  {...messages.nextRun}
                  values={{ time: <RelativeTime value={source.nextRunAt} /> }}
                />
              ) : undefined
            }
          />
        </TableCell>
        <TableCell label={<FormattedMessage {...messages.newContent} />}>
          <CueCell cue={source.bringsIn ? NEW_CONTENT[source.newContent] : NOTHING_NEW} />
        </TableCell>
        <TableCell label={<FormattedMessage {...messages.status} />}>
          <Rows spacing="0">
            <StatusBadge status={status.kind} maxWidth="full">
              <FormattedMessage {...status.message} />
            </StatusBadge>
            {source.lastRunAt ? (
              <Text size="xsmall" tone="subtle">
                <RelativeTime value={source.lastRunAt} />
              </Text>
            ) : null}
          </Rows>
        </TableCell>
        <TableCell align="end">
          {needsLook ? (
            <Button
              size="xs"
              variant="outline"
              aria-label={intl.formatMessage(messages.seeWhyLabel, { name: source.name })}
              render={link}
            >
              <FormattedMessage {...messages.seeWhy} />
            </Button>
          ) : onSyncNow ? (
            <Button
              size="xs"
              variant="outline"
              pending={syncNow.isPending || source.status === "running"}
              aria-label={intl.formatMessage(messages.syncNowLabel, { name: source.name })}
              onClick={() => syncNow.start()}
            >
              <FormattedMessage {...messages.syncNow} />
            </Button>
          ) : null}
        </TableCell>
      </TableRow>
      {failure.notice ? (
        <TableRow>
          <TableCell colSpan={COLUMN_COUNT}>{failure.notice}</TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function AddedFilesRow({
  group,
  newContent,
}: {
  group: AddedFileGroup;
  newContent: NewContentHandling;
}) {
  const intl = useIntl();
  const tool = toolRow(group.origin);
  const keyNames = group.origin === "api" ? group.apiKeyNames : [];
  return (
    <TableRow>
      <TableRowHeader>
        <CueLines
          icon={<OriginIcon origin={group.origin} />}
          detail={
            keyNames.length > 0 ? (
              <FormattedMessage
                {...messages.apiKeys}
                values={{
                  count: keyNames.length,
                  names: intl.formatList(keyNames, { type: "unit" }),
                }}
              />
            ) : (
              <FormattedMessage {...tool.detail} values={{ count: group.peopleCount }} />
            )
          }
        >
          <Line size="small" weight="medium">
            {typeof tool.name === "string" ? tool.name : <FormattedMessage {...tool.name} />}
          </Line>
        </CueLines>
      </TableRowHeader>
      <TableCell label={<FormattedMessage {...messages.folder} />}>
        <FolderCell folder={group.projectFolder} fileCount={group.fileCount} />
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.sendsBack} />}>
        <CueCell cue={tool.back} />
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.runs} />}>
        <CueCell cue={tool.runs} />
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.newContent} />}>
        <CueCell cue={NEW_CONTENT[newContent]} />
      </TableCell>
      <TableCell label={<FormattedMessage {...messages.status} />} colSpan={2}>
        {group.lastAddedAt ? (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...messages.lastAdded}
              values={{ time: <RelativeTime value={group.lastAddedAt} /> }}
            />
          </Text>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

/** Everything that feeds a project, one row each. Without `project` it shows that it loads. */
export function SourcesTable({
  project,
  sourceLink,
  onSyncNow,
}: {
  project: ProjectSources | null;
  /** An empty link to where the source is set up. */
  sourceLink: (source: ContentSource) => ReactElement;
  /** Starts a sync that was set up here. Leave it out for people who may not. */
  onSyncNow?: (source: ContentSource) => Promise<void>;
}) {
  const intl = useIntl();
  return (
    <Table
      frame="outline"
      layout="fixed"
      rowHover
      minWidth="xlarge"
      stackBelow="medium"
      busy={!project}
      aria-label={intl.formatMessage(messages.tableLabel)}
    >
      <TableHeader background="muted">
        <TableRow>
          <TableHead width="wide">
            <FormattedMessage {...messages.from} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.folder} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.sendsBack} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.runs} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.newContent} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.status} />
          </TableHead>
          <TableHead width="narrow" hideLabel>
            <FormattedMessage {...messages.actions} />
          </TableHead>
        </TableRow>
      </TableHeader>
      {project ? null : (
        <TableBody>
          <TableLoadingRows columns={COLUMN_COUNT} rows={4} />
        </TableBody>
      )}
      {project && project.sources.length > 0 ? (
        <TableBody>
          <TableGroupRow colSpan={COLUMN_COUNT} count={intl.formatNumber(project.sources.length)}>
            <FormattedMessage {...messages.syncs} />
          </TableGroupRow>
          {project.sources.map((source) => (
            <SourceRow
              key={source.id}
              source={source}
              link={sourceLink(source)}
              onSyncNow={
                source.setUpIn === "sync" && onSyncNow ? () => onSyncNow(source) : undefined
              }
            />
          ))}
        </TableBody>
      ) : null}
      {project && project.files.length > 0 ? (
        <TableBody>
          <TableGroupRow colSpan={COLUMN_COUNT} count={intl.formatNumber(project.files.length)}>
            <FormattedMessage {...messages.addedFiles} />
          </TableGroupRow>
          {project.files.map((group) => (
            <AddedFilesRow key={group.origin} group={group} newContent={project.newContent} />
          ))}
        </TableBody>
      ) : null}
    </Table>
  );
}
