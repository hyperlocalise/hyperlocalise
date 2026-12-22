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
import { useRef, useState } from "react";
import {
  BrowsersIcon,
  CheckCircleIcon,
  DotsThreeIcon,
  FilmStripIcon,
  ImageBrokenIcon,
  LinkSimpleIcon,
  MagnifyingGlassIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { FormattedDate, FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/primitives/cn";
import {
  captureChoiceOf,
  captureViewportLabel,
  defaultCaptureChoice,
  groupProjectCaptures,
  selectCapture,
  type ProjectCaptureChoice,
  type ProjectCaptureGroup,
} from "@/lib/visual-context/project-capture-groups";
import type {
  ProjectCapture,
  ProjectCaptureProblem,
  ProjectCaptureSource,
} from "@/lib/visual-context/project-captures.types";
import { formatVideoTime } from "@/lib/visual-context/video-captions";
import { List, ListItem } from "@/components/ui/list";

import { projectCapturesSectionMessages as messages } from "./project-captures-section.messages";

const ACCEPTED_CAPTURE_TYPES = ".zip,application/zip,.mp4,video/mp4";
const VISIBLE_PROBLEMS = 3;
const SKELETON_CARDS = 3;
const CAPTURE_GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";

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
  status: "queued" | "uploading" | "done" | "failed";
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

export type ProjectCapturesSectionViewProps = {
  captures: ProjectCapture[];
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
  onDelete: (capture: ProjectCapture) => Promise<boolean>;
  isDeleting: boolean;
};

export function ProjectCapturesSectionView(props: ProjectCapturesSectionViewProps) {
  const {
    captures,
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
          <h2 id="project-captures-heading" className="flex items-center gap-2 font-medium">
            <BrowsersIcon className="size-4 text-muted-foreground" />
            <FormattedMessage {...messages.sectionTitle} />
            {captures.length > 0 ? (
              <Text tagName="span" size="small" weight="regular" tone="subtle">
                <FormattedMessage {...messages.captureCount} values={{ count: captures.length }} />
              </Text>
            ) : null}
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            <FormattedMessage {...messages.sectionDescription} />
            {canManage ? (
              <>
                {" "}
                <FormattedMessage {...messages.uploadHint} />
              </>
            ) : null}
          </p>
        </Rows>
        <Row spacing="1u" alignY="center" width="auto">
          {captures.length > 0 || search ? (
            <div className="relative">
              <MagnifyingGlassIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="w-56 ps-8"
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder={intl.formatMessage(messages.searchPlaceholder)}
                aria-label={intl.formatMessage(messages.searchPlaceholder)}
              />
            </div>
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
        <div className="flex items-center gap-3 rounded-lg border bg-muted px-3 py-2.5 text-sm">
          <WarningCircleIcon className="size-4 text-destructive" />
          <FormattedMessage {...messages.loadFailed} />
          <Button size="sm" variant="outline" className="ms-auto" onClick={onRetry}>
            <FormattedMessage {...messages.retry} />
          </Button>
        </div>
      ) : isLoading ? (
        <div className={CAPTURE_GRID}>
          {Array.from({ length: SKELETON_CARDS }, (_, index) => (
            <Skeleton key={index} height={72} />
          ))}
        </div>
      ) : isEmpty ? (
        <div className="rounded-xl border border-dashed bg-muted/40 px-4 py-5 text-sm">
          <Text weight="medium" size="inherit">
            <FormattedMessage {...messages.emptyTitle} />
          </Text>
          <p className="mt-1 text-muted-foreground">
            <FormattedMessage {...messages.emptyDescription} />
          </p>
        </div>
      ) : (
        <>
          <div className={CAPTURE_GRID}>
            {groups.map((group) => (
              <CaptureGroupCard
                key={group.key}
                group={group}
                canManage={canManage}
                onReplace={(capture) => pickFiles(capture)}
                onDelete={setDeleteTarget}
                onOpenBindings={onOpenBindings}
                onOpenVideo={onOpenVideo}
              />
            ))}
          </div>
          {truncated ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.truncated} values={{ count: captures.length }} />
            </Text>
          ) : null}
        </>
      )}

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.deleteTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? (
                <FormattedMessage
                  {...messages.deleteDescription}
                  values={{
                    name: deleteTarget.title?.trim() || deleteTarget.screenId,
                    viewport: captureViewportLabel(deleteTarget),
                  }}
                />
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...messages.cancel} />
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeleting}
              onClick={async () => {
                if (!deleteTarget) return;
                if (await onDelete(deleteTarget)) setDeleteTarget(null);
              }}
            >
              {isDeleting ? <Spinner /> : null}
              <FormattedMessage {...messages.deleteConfirm} />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Rows>
  );
}

function CaptureGroupCard({
  group,
  canManage,
  onReplace,
  onDelete,
  onOpenBindings,
  onOpenVideo,
}: {
  group: ProjectCaptureGroup;
  canManage: boolean;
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
  const choose = (field: keyof ProjectCaptureChoice) => (values: string[]) => {
    const value = values[0];
    if (!value) return;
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
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={latest.thumbnailUrl}
            alt=""
            className="size-full object-contain object-top"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
            <ImageBrokenIcon className="size-6" />
            <FormattedMessage {...messages.thumbnailMissing} />
          </div>
        )}
        <div className="absolute start-2 top-2 flex gap-1">
          <Badge variant="outline" className="bg-card/90 backdrop-blur">
            <FormattedMessage {...SOURCE_LABELS[group.source]} />
          </Badge>
          {capture.inherited ? (
            <Badge variant="outline" className="bg-card/90 backdrop-blur">
              <FormattedMessage {...messages.fromMain} />
            </Badge>
          ) : null}
        </div>
      </div>

      <Box display="flex" flexSize="grow" flexDirection="column" spacing="1.5u" padding="1.5u">
        <Row spacing="1u" alignY="start">
          <Column alignY="start">
            <h3 className="truncate font-medium" title={group.title}>
              {group.title}
            </h3>
            <Text lineClamp={1} font="mono" size="xsmall" tone="subtle" title={group.screenId}>
              {group.screenId}
            </Text>
          </Column>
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
                  <LinkSimpleIcon />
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
          value={shown.locale}
          onChange={choose("locale")}
        />

        {latest ? (
          <dl className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <div>
              {latest.capturedAt ? (
                <FormattedMessage
                  {...messages.capturedAt}
                  values={{ date: <FormattedDate value={latest.capturedAt} dateStyle="medium" /> }}
                />
              ) : (
                <FormattedMessage
                  {...messages.uploadedAt}
                  values={{ date: <FormattedDate value={latest.uploadedAt} dateStyle="medium" /> }}
                />
              )}
            </div>
            <div>{captureViewportLabel(capture)}</div>
            {latest.durationMs ? <div>{formatVideoTime(latest.durationMs)}</div> : null}
            <div>
              <FormattedMessage
                {...messages.mappedKeys}
                values={{ count: latest.mappedKeyCount }}
              />
            </div>
            <div>
              <FormattedMessage {...messages.revision} values={{ revision: latest.revision }} />
            </div>
          </dl>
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
            className="border-warning-border bg-warning-muted text-warning hover:bg-warning/20"
            onClick={() => onOpenBindings(capture)}
          >
            <WarningCircleIcon />
            <FormattedMessage {...messages.unresolved} values={{ count: latest.unresolvedCount }} />
          </Button>
        ) : null}

        {capture.failure ? (
          <FailureNotice capture={capture} problems={capture.failure.problems} />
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
}: {
  label: MessageDescriptor;
  options: string[];
  value: string;
  onChange: (values: string[]) => void;
}) {
  const intl = useIntl();
  if (options.length < 2) return null;
  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      <span className="w-16 shrink-0 text-xs text-muted-foreground">
        <FormattedMessage {...label} />
      </span>
      <ToggleGroup
        size="sm"
        aria-label={intl.formatMessage(label)}
        value={[value]}
        onValueChange={onChange}
        className="flex-wrap"
      >
        {options.map((option) => (
          <ToggleGroupItem key={option} value={option} className="font-mono text-xs">
            {option}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Row>
  );
}

function FailureNotice({
  capture,
  problems,
}: {
  capture: ProjectCapture;
  problems: ProjectCaptureProblem[];
}) {
  return (
    <div className="rounded-lg bg-destructive-muted px-3 py-2 text-xs text-destructive">
      <p className="flex items-center gap-1.5 font-medium">
        <WarningCircleIcon className="size-4 shrink-0" />
        <FormattedMessage {...messages.failureTitle} />
      </p>
      {capture.latest ? (
        <p className="mt-0.5">
          <FormattedMessage
            {...messages.failureKeepsPrevious}
            values={{ revision: capture.latest.revision }}
          />
        </p>
      ) : null}
      <ProblemList problems={problems} />
    </div>
  );
}

function ProblemList({ problems }: { problems: ProjectCaptureProblem[] }) {
  if (problems.length === 0) return null;
  const hidden = problems.length - VISIBLE_PROBLEMS;
  return (
    <div className="mt-1.5">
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
    </div>
  );
}

const UPLOAD_STATUS: Record<ProjectCaptureUploadRow["status"], MessageDescriptor> = {
  queued: messages.uploadQueued,
  uploading: messages.uploadUploading,
  done: messages.uploadDone,
  failed: messages.uploadFailed,
};

function UploadQueue({
  uploads,
  onClear,
}: {
  uploads: ProjectCaptureUploadRow[];
  onClear: () => void;
}) {
  const settled = uploads.every((row) => row.status === "done" || row.status === "failed");
  return (
    <Box borderRadius="panel" border="standard" background="surface">
      <div className="flex items-center justify-between border-b px-3 py-2 text-sm font-medium">
        <FormattedMessage {...messages.uploadQueueTitle} />
        {settled ? (
          <Button size="sm" variant="ghost" onClick={onClear}>
            <FormattedMessage {...messages.uploadClear} />
          </Button>
        ) : null}
      </div>
      <List variant="divided" density="compact" size="small">
        {uploads.map((row) => (
          <ListItem key={row.id}>
            <Box display="flex" flexDirection="column" spacing="0.5u" paddingX="1.5u">
              <Row spacing="1u" alignY="center">
                {row.status === "uploading" ? (
                  <Spinner />
                ) : row.status === "done" ? (
                  <CheckCircleIcon
                    className={cn("size-4", row.unresolvedCount ? "text-warning" : "text-success")}
                  />
                ) : row.status === "failed" ? (
                  <WarningCircleIcon className="size-4 text-destructive" />
                ) : null}
                <span className="min-w-0 flex-1 truncate font-mono text-xs">{row.name}</span>
                <span
                  className={cn(
                    "text-xs text-muted-foreground",
                    row.status === "failed" && "text-destructive",
                    row.status === "done" && row.unresolvedCount && "text-warning",
                  )}
                >
                  {row.status === "done" && row.unresolvedCount ? (
                    <FormattedMessage
                      {...messages.uploadDoneUnresolved}
                      values={{ count: row.unresolvedCount }}
                    />
                  ) : (
                    <FormattedMessage {...UPLOAD_STATUS[row.status]} />
                  )}
                </span>
              </Row>
              {row.status === "failed" ? (
                <Text tagName="div" size="xsmall" tone="critical">
                  {row.message ??
                    (row.error ? <FormattedMessage {...messages[row.error]} /> : null)}
                  {row.problems ? <ProblemList problems={row.problems} /> : null}
                </Text>
              ) : null}
            </Box>
          </ListItem>
        ))}
      </List>
    </Box>
  );
}
