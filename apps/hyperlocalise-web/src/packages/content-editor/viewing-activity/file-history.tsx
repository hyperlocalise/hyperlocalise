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
  CaretDownIcon,
  DownloadSimpleIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { FormattedMessage, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FileLabel } from "@/components/ui/file-label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Language, LanguageList } from "@/components/ui/language";
import { List } from "@/components/ui/list";
import { Spinner } from "@/components/ui/spinner";
import { Timeline, TimelineEntry, type TimelineActor } from "@/components/ui/timeline";
import { Text } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import {
  isService,
  serviceName,
  type FileOrigin,
} from "@/packages/projects/tracking-syncs/content-source";
import { OriginIcon } from "@/packages/projects/tracking-syncs/origin-icon";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import type { ActivityLogLinks } from "@/packages/workspace/following-activity/activity-log-list";

import {
  changedTheText,
  fileHistoryItemText,
  type FileHistoryEntry,
  type FileHistoryItem,
  type FileHistoryStringsEntry,
  type FileHistoryVersion,
} from "./file-history-entries";
import { fileHistoryMessages as messages } from "./file-history.messages";
import { SavedText } from "./saved-text";
import { historyActor, historyEventAction, historyEventTitle } from "./string-history";
import { stringHistoryMessages } from "./string-history.messages";
import { VersionStatus } from "./version-status";

/** How many strings of a row show before the rest is folded away. */
const STRINGS_SHOWN = 3;

export type FileHistoryProps = {
  /** Newest first, from `readFileHistory`. */
  entries: readonly FileHistoryEntry[];
  /** Names the file in each row, for the history of a whole project. */
  showFiles?: boolean;
  links: Pick<ActivityLogLinks, "renderJob"> & {
    renderFile: (href: string) => ReactElement<ComponentProps<"a">>;
  };
  /** Left out, the source files can't be downloaded. */
  onDownload?: (item: FileHistoryItem) => void;
  /** The row whose file is on its way. */
  downloadingId?: string;
  /** What went wrong with a download, shown in its row. */
  noticeOf?: (item: FileHistoryItem) => ReactNode;
  /** Fixes today, for stories and tests. */
  now?: number;
};

/** Everything that happened to a source file and its strings, with the file as it was each time. */
export function FileHistory({ entries, now, ...row }: FileHistoryProps) {
  return (
    <Timeline items={entries} keyOf={(entry) => entry.id} timeOf={(entry) => entry.at} now={now}>
      {(entry) =>
        entry.type === "file" ? (
          <FileRow {...row} item={entry.item} />
        ) : (
          <StringsRow {...row} entry={entry} />
        )
      }
    </Timeline>
  );
}

type RowProps = Omit<FileHistoryProps, "entries" | "now">;

/** A sync runs for nobody, so its service stands for who did it. */
function fileActor(item: FileHistoryItem, origin: FileOrigin | null | undefined): TimelineActor {
  if (origin && isService(origin) && item.actor.kind !== "user") {
    return {
      kind: "system",
      name: serviceName(origin),
      icon: <OriginIcon origin={origin} size="small" />,
    };
  }
  return historyActor(item.actor);
}

function FileRow({
  item,
  showFiles,
  links,
  onDownload,
  downloadingId,
  noticeOf,
}: RowProps & { item: FileHistoryItem }) {
  const version = item.fileVersion;
  const actor = fileActor(item, version?.origin);
  const title =
    item.eventType === "file_translations_imported"
      ? messages.translationsImported
      : actor.kind === "system"
        ? messages.synced
        : messages.uploaded;
  const locale = fileHistoryItemText(item, "targetLocale");
  const commit = version?.commitSha?.slice(0, 7);
  return (
    <TimelineEntry
      actor={actor}
      action="import"
      at={item.createdAt}
      title={(name) => <FormattedMessage {...title} values={{ name }} />}
      details={
        <>
          {locale ? <Language locale={locale} show="name" /> : null}
          {commit ? (
            <Text tagName="span" size="inherit" font="mono">
              <FormattedMessage {...messages.commit} values={{ sha: commit }} />
            </Text>
          ) : null}
          {version?.isCurrent ? (
            <Badge variant="secondary">
              <FormattedMessage {...messages.current} />
            </Badge>
          ) : null}
        </>
      }
      actions={
        version && onDownload ? (
          <Button
            size="xs"
            variant="outline"
            pending={downloadingId === item.id}
            pendingLabel={<FormattedMessage {...messages.downloading} />}
            onClick={() => onDownload(item)}
          >
            <DownloadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.download} />
          </Button>
        ) : null
      }
      notice={noticeOf?.(item)}
    >
      {showFiles ? <FileName item={item} links={links} /> : null}
      {version ? <VersionStrings version={version} /> : null}
    </TimelineEntry>
  );
}

/** What a version did to the strings, or why it did nothing. */
function VersionStrings({ version }: { version: FileHistoryVersion }) {
  switch (version.ingestState) {
    case "pending":
    case "ingesting":
      return (
        <Cue icon={<Spinner size="sm" />} tone="subtle">
          <FormattedMessage {...messages.reading} />
        </Cue>
      );
    case "failed":
      return (
        <Cue icon={<WarningCircleIcon aria-hidden />} tone="critical">
          <FormattedMessage {...messages.readFailed} />
        </Cue>
      );
    case "skipped":
      return (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.replaced} />
        </Text>
      );
    case "ingested":
      return version.changes ? <StringCounts changes={version.changes} /> : null;
    default:
      return assertNever(version.ingestState);
  }
}

function StringCounts({ changes }: { changes: NonNullable<FileHistoryVersion["changes"]> }) {
  const { added, changed, removed } = changes;
  if (added + changed + removed === 0) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.noStringsChanged} />
      </Text>
    );
  }
  return (
    <Row spacing="1.5u" spacingY="0.5u" wrap="wrap" constrainChildren={false}>
      {added > 0 ? (
        <Cue icon={<PlusIcon aria-hidden weight="bold" />} tone="positive">
          <FormattedMessage {...messages.stringsAdded} values={{ count: added }} />
        </Cue>
      ) : null}
      {changed > 0 ? (
        <Cue icon={<PencilSimpleIcon aria-hidden weight="bold" />} tone="info">
          <FormattedMessage {...messages.stringsChanged} values={{ count: changed }} />
        </Cue>
      ) : null}
      {removed > 0 ? (
        <Cue icon={<TrashIcon aria-hidden weight="bold" />} tone="critical">
          <FormattedMessage {...messages.stringsRemoved} values={{ count: removed }} />
        </Cue>
      ) : null}
    </Row>
  );
}

/** An icon and a few words in one color. */
function Cue({
  icon,
  tone,
  children,
}: {
  icon: ReactNode;
  tone: "positive" | "info" | "critical" | "subtle";
  children: ReactNode;
}) {
  return (
    <Text tagName="span" size="small" tone={tone} numeric="tabular">
      <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
        {icon}
        {children}
      </Row>
    </Text>
  );
}

/** One string, as the string's own history says it. */
function stringTitle(item: FileHistoryItem): MessageDescriptor {
  if (item.eventType !== "string_segment_translation_updated") return historyEventTitle(item);
  if (fileHistoryItemText(item, "jobId")) return stringHistoryMessages.translatedInJob;
  const isApproval = isApproved(item);
  if (!changedTheText(item)) {
    return isApproval ? stringHistoryMessages.approved : stringHistoryMessages.statusChanged;
  }
  // Without the text we only know that it was approved.
  if (isApproval) {
    return item.textChange
      ? stringHistoryMessages.editedAndApproved
      : stringHistoryMessages.approved;
  }
  return item.textChange?.before === null ? stringHistoryMessages.added : historyEventTitle(item);
}

function isApproved(item: FileHistoryItem): boolean {
  const status = fileHistoryItemText(item, "nextStatus");
  return status === "approved" || status === "reviewed";
}

function stringsTitle({ kind, items }: FileHistoryStringsEntry): MessageDescriptor {
  const [item] = items;
  if (item.eventType === "string_segment_translation_updated") {
    if (fileHistoryItemText(item, "jobId")) return messages.translatedStringsInJob;
    if (item.actor.kind === "agent") return messages.translatedStrings;
    if (kind === "approval" && !(item.textChange && changedTheText(item))) {
      return messages.approvedStrings;
    }
    return messages.editedStrings;
  }
  switch (item.eventType) {
    case "string_segment_approved":
      return messages.approvedStrings;
    case "string_segment_status_changed":
      return kind === "approval"
        ? messages.approvedStrings
        : item.payload.sentBack === true
          ? messages.sentBackStrings
          : messages.changedStrings;
    case "string_segment_locked":
      return messages.lockedStrings;
    case "string_segment_unlocked":
      return messages.unlockedStrings;
    case "string_segment_hidden":
      return messages.hiddenStrings;
    case "string_segment_unhidden":
      return messages.shownStrings;
    case "string_segment_comments_deleted":
      return messages.commentsDeletedOnStrings;
    default:
      return messages.changedStrings;
  }
}

function StringsRow({ entry, showFiles, links }: RowProps & { entry: FileHistoryStringsEntry }) {
  const { items, stringCount } = entry;
  const [item] = items;
  const isOne = stringCount === 1;
  const locales = [
    ...new Set(items.flatMap((each) => fileHistoryItemText(each, "targetLocale") ?? [])),
  ];
  const projectId = fileHistoryItemText(item, "projectId");
  const jobId = fileHistoryItemText(item, "jobId");
  const status = fileHistoryItemText(item, "nextStatus");
  const title = isOne ? stringTitle(item) : stringsTitle(entry);
  const isEdit = item.eventType === "string_segment_translation_updated";
  return (
    <TimelineEntry
      actor={historyActor(item.actor)}
      action={isEdit && jobId ? "add" : historyEventAction(entry.kind)}
      at={entry.at}
      data-activity-kind={entry.kind}
      title={(name) => <FormattedMessage {...title} values={{ name, count: stringCount }} />}
      details={
        <>
          <LanguageList locales={locales} show="name" limit={5} />
          {isEdit && status && !isApproved(item) ? <VersionStatus status={status} /> : null}
          {projectId && jobId
            ? links.renderJob?.(
                { projectId, jobId },
                {
                  className: "text-foreground underline underline-offset-2",
                  children: <FormattedMessage {...messages.viewJob} />,
                },
              )
            : null}
          {entry.mayHaveMore ? <FormattedMessage {...messages.moreNotLoaded} /> : null}
        </>
      }
    >
      {showFiles ? <FileName item={item} links={links} /> : null}
      <Strings items={items} showLocales={locales.length > 1} />
    </TimelineEntry>
  );
}

function Strings({
  items,
  showLocales,
}: {
  items: readonly FileHistoryItem[];
  showLocales: boolean;
}) {
  const shown = items.length <= STRINGS_SHOWN + 1 ? items : items.slice(0, STRINGS_SHOWN);
  const rest = items.slice(shown.length);
  const list = (some: readonly FileHistoryItem[]) => (
    <List spacing="1u">
      {some.map((item) => (
        <Box key={item.id} tagName="li">
          <StringChange item={item} showLocale={showLocales} />
        </Box>
      ))}
    </List>
  );
  if (items.length === 1) return <StringChange item={items[0]} showLocale={false} />;
  return (
    <Rows spacing="1u">
      {list(shown)}
      {rest.length > 0 ? (
        <Collapsible>
          <CollapsibleTrigger variant="text" size="xsmall">
            <FormattedMessage {...messages.moreStrings} values={{ count: rest.length }} />
            <CaretDownIcon aria-hidden className="size-3.5 group-aria-expanded:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent paddingTop="1u">{list(rest)}</CollapsibleContent>
        </Collapsible>
      ) : null}
    </Rows>
  );
}

/** Which string, and its new text against the old one. Where the text stayed, its source text. */
function StringChange({ item, showLocale }: { item: FileHistoryItem; showLocale: boolean }) {
  const { string, textChange } = item;
  const locale = fileHistoryItemText(item, "targetLocale");
  if (!string && !textChange) return null;
  return (
    <>
      <Row spacing="1u" wrap="wrap" alignY="center">
        {string ? (
          <Text tagName="span" size="xsmall" tone="subtle" font="mono" breakBehavior="anywhere">
            {string.key}
          </Text>
        ) : null}
        {showLocale && locale ? (
          <Text tagName="span" size="xsmall" tone="subtle">
            <Language locale={locale} show="code" />
          </Text>
        ) : null}
      </Row>
      {textChange && locale ? (
        <SavedText
          before={changedTheText(item) ? (textChange.before ?? undefined) : textChange.after}
          after={textChange.after}
          locale={locale}
        />
      ) : string ? (
        <Text
          size="small"
          lineHeight="loose"
          breakBehavior="word"
          preserveWhitespace
          lineClamp={2}
          dir="auto"
          lang=""
        >
          <MessageText text={string.sourceText} />
        </Text>
      ) : null}
    </>
  );
}

function FileName({ item, links }: { item: FileHistoryItem; links: RowProps["links"] }) {
  const sourcePath = fileHistoryItemText(item, "sourcePath") ?? item.target.displayName;
  if (!sourcePath) return null;
  return (
    <FileLabel
      path={sourcePath}
      size="small"
      render={item.target.href ? links.renderFile(item.target.href) : undefined}
    />
  );
}
