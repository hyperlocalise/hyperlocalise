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
import {
  cloneElement,
  useState,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { ChatIcon, ImportIcon, IntegrationsIcon, JobsIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { CellText } from "@/components/ui/cell-text";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { NoValue } from "@/components/ui/no-value";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowName } from "@/components/ui/row-name";
import { statusSortValue } from "@/components/ui/status-badge";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { useAction } from "@/hooks/use-action";

import {
  isService,
  serviceName,
  type AddedFileGroup,
  type ContentSource,
  type FileOrigin,
  type NewContentHandling,
  type ProjectSources,
  type SourceTrigger,
} from "./content-source";
import { OriginIcon } from "./origin-icon";
import { SourceOutcomeBadge, SourceStart, sourceStatusKind } from "./source-state";
import { sourcesTableMessages as messages } from "./sources-table.messages";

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

/**
 * An icon and a line. Its quieter part takes the room that is left, and gives way first. All of it
 * shows on hover while it is cut.
 */
function CueLine({
  icon: CueIcon,
  tone,
  weight,
  detail,
  children,
}: {
  icon: Icon;
  tone: Tone;
  weight?: "regular" | "fill";
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Row spacing="1u" alignY="center" minWidth="0" constrainChildren={false}>
      <Text tagName="span" size="small" tone={tone} aria-hidden flexSize="fixed">
        <CueIcon className="size-4" weight={weight} />
      </Text>
      {detail ? (
        <>
          <Text tagName="span" size="small" tone="content" flexSize="fixed">
            {children}
          </Text>
          <Tooltip whenTruncated>
            <TooltipTrigger
              render={
                <Text
                  tagName="span"
                  display="block"
                  size="xsmall"
                  tone="subtle"
                  minWidth="0"
                  lineClamp={1}
                />
              }
            >
              {detail}
            </TooltipTrigger>
            <TooltipContent>{detail}</TooltipContent>
          </Tooltip>
        </>
      ) : (
        <CellText>{children}</CellText>
      )}
    </Row>
  );
}

function CueCell({ cue, detail }: { cue: Cue; detail?: ReactNode }) {
  return (
    <CueLine icon={cue.icon} tone={cue.tone} detail={detail}>
      <FormattedMessage {...cue.message} />
    </CueLine>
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

/** A sync, or the files that one tool added. */
type SourceRow =
  | { id: string; source: ContentSource; group?: undefined }
  | { id: string; group: AddedFileGroup; source?: undefined };

function SyncNowButton({
  source,
  onSyncNow,
  onStart,
  onFail,
}: {
  source: ContentSource;
  onSyncNow: (source: ContentSource) => Promise<void>;
  onStart: () => void;
  onFail: (error: unknown) => void;
}) {
  const intl = useIntl();
  const syncNow = useAction<void>({
    onStart,
    run: () => onSyncNow(source),
    onFail: (_input, error) => onFail(error),
  });
  return (
    <Button
      size="xs"
      variant="outline"
      pending={syncNow.isPending || source.status === "running"}
      aria-label={intl.formatMessage(messages.syncNowLabel, { name: source.name })}
      onClick={() => syncNow.start()}
    >
      <FormattedMessage {...messages.syncNow} />
    </Button>
  );
}

/** Everything that feeds a project, one row each. Without `project` it shows that it loads. */
export function SourcesTable({
  project,
  sourceLink,
  integrationsLink,
  onSyncNow,
}: {
  project: ProjectSources | null;
  /** An empty link to where the source is set up. */
  sourceLink: (source: ContentSource) => ReactElement;
  /** An empty link to where accounts are connected. Leave it out for people who may not. */
  integrationsLink?: ReactElement;
  /** Starts a sync that was set up here. Leave it out for people who may not. */
  onSyncNow?: (source: ContentSource) => Promise<void>;
}) {
  const intl = useIntl();
  const table = useTableLayout("sources");
  const failure = useFailureNotice();
  const [failedId, setFailedId] = useState<string | null>(null);

  const rows: SourceRow[] = [
    ...(project?.sources ?? []).map((source) => ({ id: source.id, source })),
    ...(project?.files ?? []).map((group) => ({ id: `files:${group.origin}`, group })),
  ];

  const nameOf = ({ source, group }: SourceRow) => {
    if (source) return source.name;
    const { name } = toolRow(group.origin);
    return typeof name === "string" ? name : intl.formatMessage(name);
  };
  const detailOf = ({ source, group }: SourceRow) => {
    if (source) {
      return sourceDetail(
        source,
        source.setUpIn === "automation"
          ? intl.formatMessage(messages.viaAutomation)
          : source.setUpIn === "workflow"
            ? intl.formatMessage(messages.viaWorkflow)
            : null,
      );
    }
    const keyNames = group.origin === "api" ? group.apiKeyNames : [];
    return keyNames.length > 0
      ? intl.formatMessage(messages.apiKeys, {
          count: keyNames.length,
          names: intl.formatList(keyNames, { type: "unit" }),
        })
      : intl.formatMessage(toolRow(group.origin).detail, { count: group.peopleCount });
  };
  const backOf = ({ source, group }: SourceRow) =>
    source ? sendsBack(source) : toolRow(group.origin).back;
  const runsOf = ({ source, group }: SourceRow): Cue =>
    source ? TRIGGERS[source.trigger] : toolRow(group.origin).runs;
  const runsDetailOf = ({ source }: SourceRow) => {
    if (source?.alsoOnPush) {
      return (
        <FormattedMessage
          {...(source.service === "contentful" ? messages.alsoOnPublish : messages.alsoOnPush)}
        />
      );
    }
    return source?.nextRunAt ? (
      <FormattedMessage
        {...messages.nextRun}
        values={{ time: <RelativeTime value={source.nextRunAt} /> }}
      />
    ) : null;
  };
  const newContentOf = ({ source, group }: SourceRow): Cue => {
    if (group) return project ? NEW_CONTENT[project.newContent] : NOTHING_NEW;
    return source.bringsIn ? NEW_CONTENT[source.newContent] : NOTHING_NEW;
  };
  /** Null for a sync that brings nothing in. */
  const folderOf = ({ source, group }: SourceRow) => {
    const { projectFolder, fileCount } = source ?? group;
    if (source && !source.bringsIn) return null;
    if (projectFolder) return `${projectFolder}/`;
    return fileCount === null ? null : intl.formatMessage(messages.wholeProject);
  };
  const filesOf = ({ source, group }: SourceRow) =>
    source && !source.bringsIn ? null : (source ?? group).fileCount;
  const lastOf = ({ source, group }: SourceRow) =>
    source ? source.lastSyncedAt : group.lastAddedAt;

  const actionOf = ({ source }: SourceRow) => {
    if (!source) return <></>;
    if (source.cause === "sign_in_expired") {
      return integrationsLink ? (
        <Button
          size="xs"
          variant="outline"
          aria-label={intl.formatMessage(messages.reconnectLabel, { name: source.name })}
          render={integrationsLink}
        >
          <FormattedMessage {...messages.reconnect} />
        </Button>
      ) : (
        <Text tagName="span" size="xsmall" tone="subtle">
          <FormattedMessage {...messages.askAnAdmin} />
        </Text>
      );
    }
    if (source.status === "failed" || source.status === "needs_look") {
      return (
        <Button
          size="xs"
          variant="outline"
          aria-label={intl.formatMessage(messages.seeWhyLabel, { name: source.name })}
          render={sourceLink(source)}
        >
          <FormattedMessage {...messages.seeWhy} />
        </Button>
      );
    }
    if (source.setUpIn !== "sync" || !onSyncNow) return <></>;
    return (
      <SyncNowButton
        source={source}
        onSyncNow={onSyncNow}
        onStart={failure.clear}
        onFail={(error) => {
          setFailedId(source.id);
          failure.show(intl.formatMessage(messages.syncFailed), error);
        }}
      />
    );
  };

  const columns: GroupedTableColumn<SourceRow>[] = [
    {
      id: "from",
      label: intl.formatMessage(messages.from),
      primary: true,
      loadingShape: "identity",
      sortValue: nameOf,
      cell: (row) => (
        <RowName
          leading={<OriginIcon origin={row.source?.service ?? row.group!.origin} />}
          name={
            row.source ? cloneElement(sourceLink(row.source), undefined, nameOf(row)) : nameOf(row)
          }
          fullName={nameOf(row)}
          detail={detailOf(row)}
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(messages.status),
      kind: "status",
      width: "medium",
      minRem: 8.5,
      sortValue: ({ source }) => source && statusSortValue(sourceStatusKind(source)),
      cell: ({ source }) => (source ? <SourceOutcomeBadge outcome={source} /> : null),
    },
    {
      id: "folder",
      label: intl.formatMessage(messages.folder),
      width: "medium",
      minRem: 6.5,
      maxRem: 18,
      sortValue: folderOf,
      cell: (row) => {
        const folder = folderOf(row);
        return folder ? (
          <CueLine icon={FolderSimpleIcon} tone="info" weight="fill">
            {folder}
          </CueLine>
        ) : (
          <NoValue
            label={intl.formatMessage(
              row.source?.bringsIn === false ? messages.nothingNew : messages.noFolder,
            )}
          />
        );
      },
    },
    {
      id: "runs",
      label: intl.formatMessage(messages.runs),
      kind: "choice",
      width: "medium",
      minRem: 7.25,
      maxRem: 18,
      sortValue: (row) => intl.formatMessage(runsOf(row).message),
      cell: (row) => <CueCell cue={runsOf(row)} detail={runsDetailOf(row)} />,
    },
    {
      id: "new-content",
      label: intl.formatMessage(messages.newContent),
      kind: "choice",
      width: "medium",
      minRem: 8.25,
      sortValue: (row) => intl.formatMessage(newContentOf(row).message),
      cell: (row) => <CueCell cue={newContentOf(row)} />,
    },
    {
      id: "sends-back",
      label: intl.formatMessage(messages.sendsBack),
      kind: "choice",
      width: "medium",
      minRem: 8.75,
      sortValue: (row) => intl.formatMessage(backOf(row).message),
      cell: (row) => <CueCell cue={backOf(row)} />,
    },
    {
      id: "files",
      label: intl.formatMessage(messages.files),
      numeric: true,
      width: "narrow",
      minRem: 4.5,
      sortValue: filesOf,
      cell: (row) => {
        const count = filesOf(row);
        return count === null ? null : intl.formatNumber(count);
      },
    },
    {
      id: "last-update",
      label: intl.formatMessage(messages.lastUpdate),
      kind: "date",
      width: "compact",
      minRem: 8.25,
      sortValue: (row) => {
        const last = lastOf(row);
        return last ? Date.parse(last) : null;
      },
      cell: (row) => {
        const last = lastOf(row);
        if (last) return <RelativeTime value={last} />;
        return row.source ? <SourceStart source={row.source} /> : null;
      },
    },
    {
      id: "actions",
      label: intl.formatMessage(messages.actions),
      hideLabel: true,
      actions: true,
      align: "end",
      width: "narrow",
      cell: actionOf,
    },
  ];

  return (
    <Rows spacing="1u">
      <Row spacing="0" alignX="end">
        <TableColumnsMenu columns={columns} table={table} />
      </Row>
      <ListTable
        ariaLabel={intl.formatMessage(messages.tableLabel)}
        columns={columns}
        table={table}
        rows={rows}
        isLoading={!project}
        loadingRows={4}
        getRowId={({ id }) => id}
        rowFailure={({ id }) => (id === failedId ? failure.notice : null)}
      />
    </Rows>
  );
}
