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
import { Language } from "@/components/ui/language";
import {
  BrowsersIcon,
  DotsThreeIcon,
  FilmStripIcon,
  ImageBrokenIcon,
  LinkIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { Grid } from "@/components/ui/layout/grid";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice } from "@/components/ui/failure-notice";
import { useRef, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Skeleton } from "@/components/ui/skeleton";
import { FileRow } from "@/components/ui/file-drop-area";
import type { FileProgress } from "@/components/ui/file-progress";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import {
  captureChoiceOf,
  captureViewportLabel,
  defaultCaptureChoice,
  groupProjectCaptures,
  selectCapture,
  type ProjectCaptureChoice,
  type ProjectCaptureGroup,
} from "./capture-groups";
import type {
  ProjectCapture,
  ProjectCaptureProblem,
  ProjectCaptureSource,
} from "@/packages/screenshots/describing-screenshots/capture";
import { mediaTime } from "@/lib/primitives/media/media-time";
import { List, ListItem } from "@/components/ui/list";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { capturesSectionMessages as messages } from "./captures-section.messages";
import { RelativeTime } from "@/components/ui/relative-time";

const ACCEPTED_CAPTURE_TYPES = ".zip,application/zip,.mp4,video/mp4";
const VISIBLE_PROBLEMS = 3;
const SKELETON_CARDS = 3;

const SOURCE_LABELS: Record<ProjectCaptureSource, MessageDescriptor> = {
  storybook: messages.sourceStorybook,
  upload: messages.sourceUpload,
  figma: messages.sourceFigma,
  extension: messages.sourceExtension,
  api: messages.sourceApi,
};

export type ProjectCaptureUploadRow = {
  id: string;
  name: string;
  size: number;
  progress: FileProgress;
  /** Message descriptor key for a failed upload. */
  error?:
    | "errorTooLarge"
    | "errorNotBundle"
    | "errorManifestInvalid"
    | "errorMismatch"
    | "errorInvalid"
    | "errorVideoTooLarge"
    | "errorVideoUnreadable"
    | "errorVideoSizeMismatch"
    | "errorVideoInvalid"
    | "errorNoSourceLocale"
    | "errorGeneric";
  /** The server's message, when it gave one. */
  message?: string;
  problems?: ProjectCaptureProblem[];
  unresolvedCount?: number;
};

export type CapturesSectionProps = {
  captures: ProjectCapture[];
  /** "Deleted" on the card of the preview that was just deleted. */
  deletedMarkAt?: (captureId: string) => ReactNode;
  truncated: boolean;
  canManage: boolean;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  search: string;
  onSearchChange: (search: string) => void;
  uploads: ProjectCaptureUploadRow[];
  onUploadFiles: (files: File[], replace?: ProjectCapture) => void;
  onClearUploads: () => void;
  onOpenBindings: (capture: ProjectCapture) => void;
  onOpenVideo: (capture: ProjectCapture) => void;
  /** Rejects with the reason when the capture was not deleted. */
  onDelete: (capture: ProjectCapture) => Promise<void>;
  isDeleting: boolean;
};

export function CapturesSection(props: CapturesSectionProps) {
  const {
    captures,
    deletedMarkAt,
    truncated,
    canManage,
    isLoading,
    isError,
    onRetry,
    search,
    onSearchChange,
    uploads,
    onUploadFiles,
    onClearUploads,
    onOpenBindings,
    onOpenVideo,
    onDelete,
    isDeleting,
  } = props;
  const intl = useIntl();
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<ProjectCapture | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<ProjectCapture | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const groups = groupProjectCaptures(captures);
  const isEmpty = !isLoading && !isError && captures.length === 0 && !search;

  // Nothing to show to someone who cannot upload: image-only projects stay as they were.
  if (isEmpty && !canManage && uploads.length === 0) return null;

  const pickFiles = (replace?: ProjectCapture) => {
    replaceTarget.current = replace;
    fileInput.current?.click();
  };

  return (
    <Rows tagName="section" spacing="1.5u" aria-labelledby="project-captures-heading">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
      >
        <Rows spacing="0.5u" minWidth="0">
          <Row spacing="1u" alignY="center">
            <BrowsersIcon className="size-4 text-muted-foreground" />
            <Title tagName="h2" id="project-captures-heading" typographyRole="card-title">
              <FormattedMessage {...messages.sectionTitle} />
            </Title>
            {captures.length > 0 ? (
              <Text tagName="span" size="small" weight="regular" tone="subtle">
                <FormattedMessage {...messages.captureCount} values={{ count: captures.length }} />
              </Text>
            ) : null}
          </Row>
          <Box tagName="p" maxWidth="form" textSize="small" textTone="subtle">
            <FormattedMessage {...messages.sectionDescription} />
            {canManage ? (
              <>
                {" "}
                <FormattedMessage {...messages.uploadHint} />
              </>
            ) : null}
          </Box>
        </Rows>
        <Row spacing="1u" alignY="center" width="auto">
          {captures.length > 0 || search ? (
            <SearchField
              width="medium"
              value={search}
              onValueChange={onSearchChange}
              label={intl.formatMessage(messages.searchPlaceholder)}
              placeholder={intl.formatMessage(messages.searchPlaceholder)}
            />
          ) : null}
          {canManage ? (
            <Button variant="outline" onClick={() => pickFiles()}>
              <UploadSimpleIcon />
              <FormattedMessage {...messages.uploadButton} />
            </Button>
          ) : null}
        </Row>
        {canManage ? (
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED_CAPTURE_TYPES}
            multiple
            hidden
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              const replace = replaceTarget.current;
              replaceTarget.current = undefined;
              if (files.length > 0) onUploadFiles(replace ? files.slice(0, 1) : files, replace);
            }}
          />
        ) : null}
      </Row>

      {uploads.length > 0 ? <UploadQueue uploads={uploads} onClear={onClearUploads} /> : null}

      {isError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={onRetry}
        />
      ) : isLoading ? (
        <Grid columns={{ base: 1, small: 2, extraLarge: 3 }} spacing="2u">
          {Array.from({ length: SKELETON_CARDS }, (_, index) => (
            <Skeleton key={index} height={72} />
          ))}
        </Grid>
      ) : isEmpty ? (
        <Empty size="compact" frame="dashed">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.emptyTitle} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage {...messages.emptyDescription} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <Grid columns={{ base: 1, small: 2, extraLarge: 3 }} spacing="2u">
            {groups.map((group) => (
              <CaptureGroupCard
                key={group.key}
                group={group}
                canManage={canManage}
                deletedMarkAt={deletedMarkAt}
                onReplace={(capture) => pickFiles(capture)}
                onDelete={setDeleteTarget}
                onOpenBindings={onOpenBindings}
                onOpenVideo={onOpenVideo}
              />
            ))}
          </Grid>
          {truncated ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.truncated} values={{ count: captures.length }} />
            </Text>
          ) : null}
        </>
      )}

      <DeleteDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (open) return;
          setDeleteTarget(null);
          setDeleteError(null);
        }}
        title={
          <FormattedMessage
            {...messages.deleteTitle}
            values={{ name: deleteTarget?.title?.trim() || deleteTarget?.screenId }}
          />
        }
        description={
          deleteTarget ? (
            <FormattedMessage
              {...messages.deleteDescription}
              values={{
                viewport: captureViewportLabel(deleteTarget),
              }}
            />
          ) : null
        }
        warning={<FormattedMessage {...messages.deleteWarning} />}
        confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
        pending={isDeleting}
        failure={
          deleteError ? (
            <FailureNotice title={intl.formatMessage(messages.deleteFailed)} reason={deleteError} />
          ) : null
        }
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeleteError(null);
          try {
            await onDelete(deleteTarget);
            setDeleteTarget(null);
          } catch (error) {
            setDeleteError(error instanceof Error ? error.message : String(error));
          }
        }}
      />
    </Rows>
  );
}

function CaptureGroupCard({
  group,
  canManage,
  deletedMarkAt,
  onReplace,
  onDelete,
  onOpenBindings,
  onOpenVideo,
}: {
  group: ProjectCaptureGroup;
  canManage: boolean;
  deletedMarkAt?: (captureId: string) => ReactNode;
  onReplace: (capture: ProjectCapture) => void;
  onDelete: (capture: ProjectCapture) => void;
  onOpenBindings: (capture: ProjectCapture) => void;
  onOpenVideo: (capture: ProjectCapture) => void;
}) {
  const intl = useIntl();
  const [choice, setChoice] = useState<ProjectCaptureChoice>(() => defaultCaptureChoice(group));
  const [changed, setChanged] = useState<keyof ProjectCaptureChoice>("viewport");
  const capture = selectCapture(group, choice, changed);
  if (!capture) return null;
  const shown = captureChoiceOf(capture);
  const latest = capture.latest;
  const canChange = canManage && !capture.inherited;
  const deletedMark = deletedMarkAt?.(capture.id);
  const choose = (field: keyof ProjectCaptureChoice) => (value: string) => {
    setChanged(field);
    setChoice({ ...shown, [field]: value });
  };

  return (
    <Box
      tagName="article"
      display="flex"
      flexDirection="column"
      overflow="hidden"
      borderRadius="panel"
      border="standard"
      background="surface"
    >
      <div className="relative flex aspect-video items-center justify-center overflow-hidden border-b bg-muted">
        {latest?.thumbnailUrl ? (
          // Signed object-storage URL; next/image cannot optimize it.
          <img
            src={latest.thumbnailUrl}
            alt=""
            className="size-full object-contain object-top"
            loading="lazy"
          />
        ) : (
          <Rows spacing="0.5u" alignX="center" textSize="xsmall" textTone="subtle">
            <ImageBrokenIcon className="size-6" />
            <FormattedMessage {...messages.thumbnailMissing} />
          </Rows>
        )}
        <div className="absolute start-2 top-2 flex gap-1">
          <Badge variant="secondary">
            <FormattedMessage {...SOURCE_LABELS[group.source]} />
          </Badge>
          {capture.inherited ? (
            <Badge variant="secondary">
              <FormattedMessage {...messages.fromMain} />
            </Badge>
          ) : null}
        </div>
      </div>

      <Box display="flex" flexSize="grow" flexDirection="column" spacing="1.5u" padding="1.5u">
        <Row spacing="1u" alignY="start">
          <Column alignY="start">
            <Tooltip whenTruncated>
              <TooltipTrigger
                render={<Title tagName="h3" typographyRole="card-title" lineClamp={1} />}
              >
                {group.title}
              </TooltipTrigger>
              <TooltipContent>{group.title}</TooltipContent>
            </Tooltip>
            <Tooltip whenTruncated>
              <TooltipTrigger
                render={<Text lineClamp={1} font="mono" size="xsmall" tone="subtle" />}
              >
                {group.screenId}
              </TooltipTrigger>
              <TooltipContent>{group.screenId}</TooltipContent>
            </Tooltip>
          </Column>
          {deletedMark ?? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={intl.formatMessage(messages.actions)}
                  />
                }
              >
                <DotsThreeIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {latest?.mediaType === "html" ? (
                  <DropdownMenuItem onClick={() => onOpenBindings(capture)}>
                    <LinkIcon />
                    <FormattedMessage {...messages.viewBindings} />
                  </DropdownMenuItem>
                ) : null}
                {latest?.mediaType === "video" ? (
                  <DropdownMenuItem onClick={() => onOpenVideo(capture)}>
                    <FilmStripIcon />
                    <FormattedMessage {...messages.viewVideo} />
                  </DropdownMenuItem>
                ) : null}
                {canChange ? (
                  <>
                    <DropdownMenuItem onClick={() => onReplace(capture)}>
                      <UploadSimpleIcon />
                      <FormattedMessage {...messages.replace} />
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => onDelete(capture)}>
                      <FormattedMessage {...messages.delete} />
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </Row>

        <ChoiceRow
          label={messages.viewportLabel}
          options={group.viewports}
          value={shown.viewport}
          onChange={choose("viewport")}
        />
        <ChoiceRow
          label={messages.variantLabel}
          options={group.variants}
          value={shown.variant}
          onChange={choose("variant")}
        />
        <ChoiceRow
          label={messages.localeLabel}
          options={group.locales}
          renderOption={(locale) => <Language locale={locale} show="code" />}
          value={shown.locale}
          onChange={choose("locale")}
        />

        {latest ? (
          <Box display="flex" flexWrap="wrap" spacing="1.5u" textSize="xsmall" textTone="subtle">
            <Box>
              {latest.capturedAt ? (
                <FormattedMessage
                  {...messages.capturedAt}
                  values={{ date: <RelativeTime value={latest.capturedAt} inSentence /> }}
                />
              ) : (
                <FormattedMessage
                  {...messages.uploadedAt}
                  values={{ date: <RelativeTime value={latest.uploadedAt} inSentence /> }}
                />
              )}
            </Box>
            <Box>{captureViewportLabel(capture)}</Box>
            {latest.durationMs ? <Box>{mediaTime(latest.durationMs / 1000)}</Box> : null}
            <Box>
              <FormattedMessage
                {...messages.mappedKeys}
                values={{ count: latest.mappedKeyCount }}
              />
            </Box>
            <Box>
              <FormattedMessage {...messages.revision} values={{ revision: latest.revision }} />
            </Box>
          </Box>
        ) : (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.noRevision} />
          </Text>
        )}

        {latest && latest.unresolvedCount > 0 ? (
          <Button
            size="sm"
            variant="outline"
            align="start"
            tone="warning"
            onClick={() => onOpenBindings(capture)}
          >
            <WarningCircleIcon />
            <FormattedMessage {...messages.unresolved} values={{ count: latest.unresolvedCount }} />
          </Button>
        ) : null}

        {capture.failure ? (
          <CaptureFailureNotice capture={capture} problems={capture.failure.problems} />
        ) : null}
      </Box>
    </Box>
  );
}

function ChoiceRow({
  label,
  options,
  value,
  onChange,
  renderOption,
}: {
  label: MessageDescriptor;
  options: string[];
  /** What people see for an option, when it is more than its text. */
  renderOption?: (option: string) => ReactNode;
  value: string;
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  if (options.length < 2) return null;
  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      <Column tagName="span" width="4rem" alignY="center" textSize="xsmall" textTone="subtle">
        <FormattedMessage {...label} />
      </Column>
      <SegmentedControl
        size="compact"
        variant="outline"
        aria-label={intl.formatMessage(label)}
        value={value}
        onValueChange={onChange}
      >
        {options.map((option) => (
          <SegmentedControlItem key={option} value={option}>
            {renderOption ? renderOption(option) : option}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </Row>
  );
}

function CaptureFailureNotice({
  capture,
  problems,
}: {
  capture: ProjectCapture;
  problems: ProjectCaptureProblem[];
}) {
  return (
    <Box
      borderRadius="medium"
      background="critical"
      paddingX="1.5u"
      paddingY="1u"
      textSize="xsmall"
      textTone="critical"
    >
      <Row tagName="p" spacing="1u" alignY="center" textWeight="medium">
        <WarningCircleIcon className="size-3.5 shrink-0" />
        <FormattedMessage {...messages.failureTitle} />
      </Row>
      {capture.latest ? (
        <Box tagName="p" paddingTop="0.25u">
          <FormattedMessage
            {...messages.failureKeepsPrevious}
            values={{ revision: capture.latest.revision }}
          />
        </Box>
      ) : null}
      <ProblemList problems={problems} />
    </Box>
  );
}

function ProblemList({ problems }: { problems: ProjectCaptureProblem[] }) {
  if (problems.length === 0) return null;
  const hidden = problems.length - VISIBLE_PROBLEMS;
  return (
    <Box paddingTop="0.5u">
      <List spacing="0.5u">
        {problems.slice(0, VISIBLE_PROBLEMS).map((problem, index) => (
          <ListItem key={index}>
            <Text tagName="div" breakBehavior="word" size="inherit">
              {problem.path ? (
                <Text tagName="span" font="mono" size="inherit">
                  {problem.path}:{" "}
                </Text>
              ) : null}
              {problem.message}
            </Text>
          </ListItem>
        ))}
        {hidden > 0 ? (
          <ListItem>
            <FormattedMessage {...messages.moreProblems} values={{ count: hidden }} />
          </ListItem>
        ) : null}
      </List>
    </Box>
  );
}

function UploadQueue({
  uploads,
  onClear,
}: {
  uploads: ProjectCaptureUploadRow[];
  onClear: () => void;
}) {
  const intl = useIntl();
  const settled = uploads.every(
    ({ progress }) => progress.state === "done" || progress.state === "failed",
  );
  return (
    <Box borderRadius="panel" border="standard" background="surface">
      {/* Only the outcome is read out: every step of the progress would be too much. */}
      <VisuallyHidden aria-live="polite">
        {uploads.map(({ id, name, progress: { state } }) =>
          state === "done" || state === "failed" ? (
            <Text key={id} tagName="span">
              <FormattedMessage
                {...messages.uploadsAnnounced}
                values={{
                  name,
                  outcome: intl.formatMessage(
                    state === "done" ? messages.uploadDone : messages.uploadFailed,
                  ),
                }}
              />
            </Text>
          ) : null,
        )}
      </VisuallyHidden>
      <Box
        display="flex"
        alignY="center"
        alignX="spaceBetween"
        border="bottom"
        paddingX="1.5u"
        paddingY="1u"
        textSize="small"
        textWeight="medium"
      >
        <FormattedMessage {...messages.uploadQueueTitle} />
        {settled ? (
          <Button size="sm" variant="ghost" onClick={onClear}>
            <FormattedMessage {...messages.uploadClear} />
          </Button>
        ) : null}
      </Box>
      <List variant="divided" density="compact" size="small">
        {uploads.map((row) => (
          <ListItem key={row.id}>
            <Box paddingX="1.5u">
              <FileRow
                frame="none"
                file={row}
                progress={row.progress}
                detail={
                  row.progress.state === "done" && row.unresolvedCount ? (
                    <Text tagName="span" size="inherit" tone="warn">
                      <FormattedMessage
                        {...messages.uploadDoneUnresolved}
                        values={{ count: row.unresolvedCount }}
                      />
                    </Text>
                  ) : undefined
                }
                problem={
                  row.progress.state === "failed"
                    ? (row.message ?? (
                        <FormattedMessage {...messages[row.error ?? "errorGeneric"]} />
                      ))
                    : undefined
                }
              />
              {row.problems ? (
                // In line with the name, which stands after the icon.
                <Box paddingStart="6u" textSize="xsmall" textTone="critical">
                  <ProblemList problems={row.problems} />
                </Box>
              ) : null}
            </Box>
          </ListItem>
        ))}
      </List>
    </Box>
  );
}
