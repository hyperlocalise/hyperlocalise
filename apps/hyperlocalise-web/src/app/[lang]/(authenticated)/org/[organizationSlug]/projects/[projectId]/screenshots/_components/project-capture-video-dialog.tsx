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
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { InfoIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Grid } from "@/components/ui/layout/grid";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  ProjectCaptureVideo,
  ProjectCaptureVideoRange,
} from "@/lib/visual-context/project-captures.types";
import { formatVideoTime, parseVideoTime } from "@/lib/visual-context/video-captions";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { ProjectCaptureStringSearch } from "./project-capture-bindings-dialog";
import { projectCaptureVideoDialogMessages as messages } from "./project-capture-video-dialog.messages";
import type { ProjectScreenshotKeyOption } from "./project-screenshots-match-dialog";

const NO_CAPTIONS = "none";

export type ProjectCaptureVideoDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  video: ProjectCaptureVideo | undefined;
  isLoading: boolean;
  isError: boolean;
  /** Loads the video again, with fresh links. */
  onReload: () => void;
  /** The person can manage and the capture is on the branch being viewed. */
  canChange: boolean;
  /** A main capture listed on a version branch. */
  inherited: boolean;
  /** A change is being saved. Changes are saved one at a time. */
  isSaving: boolean;
  /** The `notice` of `useFailureNotice`, shown above the buttons. */
  failure?: ReactNode;
  onAddRange: (range: { translationKeyId: string; startMs: number; endMs: number }) => void;
  onRemoveRange: (rangeId: string) => void;
  onSetCaptions: (sourcePath: string | null) => void;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
};

/** A recording with the strings visible in it and the subtitle file that plays over it. */
export function ProjectCaptureVideoDialog(props: ProjectCaptureVideoDialogProps) {
  const { open, onOpenChange, name, video, isLoading, isError, canChange, inherited } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="2xl">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} values={{ name }} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>
        <ScrollArea overscroll="contain" bleed="0.5u" maxHeight="screen">
          <Box display="flex" flexDirection="column" spacing="3u">
            {isError ? (
              <Row spacing="1.5u" alignY="center" textSize="small" textTone="critical">
                <FormattedMessage {...messages.loadFailed} />
                <Button size="sm" variant="outline" onClick={props.onReload}>
                  <FormattedMessage {...messages.retry} />
                </Button>
              </Row>
            ) : isLoading || !video ? (
              <Skeleton shape="control" width="full" aspectRatio="16/9" />
            ) : (
              <>
                {!canChange ? (
                  <Box
                    display="flex"
                    alignY="start"
                    spacing="1u"
                    borderRadius="medium"
                    background="info"
                    paddingX="1.5u"
                    paddingY="1u"
                    textSize="small"
                    textTone="info"
                  >
                    <InfoIcon className="mt-0.5 size-4 shrink-0" />
                    <FormattedMessage {...(inherited ? messages.inherited : messages.readOnly)} />
                  </Box>
                ) : null}
                <VideoStrings {...props} key={video.revisionId} video={video} />
                <VideoCaptions {...props} video={video} />
              </>
            )}
          </Box>
        </ScrollArea>
        {props.failure}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.close} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type LoadedProps = ProjectCaptureVideoDialogProps & { video: ProjectCaptureVideo };

function VideoStrings(props: LoadedProps) {
  const { video, canChange, isSaving, onAddRange, onReload } = props;
  const intl = useIntl();
  const player = useRef<HTMLVideoElement>(null);
  const [unplayable, setUnplayable] = useState(false);
  const [start, setStart] = useState("0:00");
  const [end, setEnd] = useState("");
  useEffect(() => setUnplayable(false), [video.videoUrl]);

  const startMs = parseVideoTime(start);
  const endMs = parseVideoTime(end);
  // The fields show tenths, so the end of the video can round past its length.
  const clampedEndMs =
    endMs !== null && endMs <= roundUpToTenth(video.durationMs)
      ? Math.min(endMs, video.durationMs)
      : null;
  const range =
    startMs !== null && clampedEndMs !== null && startMs < clampedEndMs
      ? { startMs, endMs: clampedEndMs }
      : null;
  const seek = (ms: number) => {
    if (player.current) player.current.currentTime = ms / 1000;
  };
  const currentTime = () => formatVideoTime(Math.round((player.current?.currentTime ?? 0) * 1000));

  return (
    <>
      <div className="overflow-hidden rounded-lg border bg-black">
        <video
          ref={player}
          src={video.videoUrl}
          poster={video.posterUrl ?? undefined}
          aria-label={intl.formatMessage(messages.playerLabel)}
          controls
          playsInline
          preload="metadata"
          className="block max-h-[40vh] w-full"
          onError={() => setUnplayable(true)}
        />
      </div>
      {unplayable ? (
        <Row
          spacing="1.5u"
          alignY="center"
          textSize="small"
          textTone="critical"
          width="auto"
          role="status"
        >
          <FormattedMessage {...messages.videoUnavailable} />
          <Button size="sm" variant="outline" onClick={onReload}>
            <FormattedMessage {...messages.retry} />
          </Button>
        </Row>
      ) : null}

      <Rows tagName="section" spacing="1u">
        <SectionHeading title={messages.rangesTitle} help={messages.rangesHelp} />
        {video.ranges.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.rangesEmpty} />
          </Text>
        ) : (
          <List variant="divided" density="compact" frame="outline">
            {video.ranges.map((item) => (
              <RangeRow key={item.id} {...props} range={item} onSeek={seek} />
            ))}
          </List>
        )}
        {canChange ? (
          <Box
            display="flex"
            flexDirection="column"
            spacing="1u"
            borderRadius="medium"
            border="standard"
            padding="1.5u"
          >
            <Title tagName="h4" typographyRole="group-title">
              <FormattedMessage {...messages.addTitle} />
            </Title>
            <Grid columns={{ base: 1, small: 2 }} spacing="1.5u">
              <TimeField
                label={messages.start}
                useCurrentLabel={messages.useCurrentStart}
                value={start}
                onChange={setStart}
                onUseCurrent={() => setStart(currentTime())}
              />
              <TimeField
                label={messages.end}
                useCurrentLabel={messages.useCurrentEnd}
                value={end}
                onChange={setEnd}
                onUseCurrent={() => setEnd(currentTime())}
              />
            </Grid>
            {!range && end !== "" ? (
              <Text size="xsmall" tone="critical" role="status">
                <FormattedMessage
                  {...messages.rangeInvalid}
                  values={{ duration: formatVideoTime(video.durationMs) }}
                />
              </Text>
            ) : null}
            <ProjectCaptureStringSearch
              initial=""
              disabled={isSaving || range === null}
              onSearchKeys={props.onSearchKeys}
              onPick={(translationKeyId) => {
                if (range) onAddRange({ translationKeyId, ...range });
              }}
            />
          </Box>
        ) : null}
      </Rows>
    </>
  );
}

function roundUpToTenth(ms: number) {
  return Math.ceil(ms / 100) * 100;
}

function SectionHeading({ title, help }: { title: MessageDescriptor; help: MessageDescriptor }) {
  return (
    <Box>
      <Title tagName="h3" typographyRole="group-title">
        <FormattedMessage {...title} />
      </Title>
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...help} />
      </Text>
    </Box>
  );
}

function RangeRow({
  range,
  canChange,
  isSaving,
  onRemoveRange,
  onSeek,
}: LoadedProps & { range: ProjectCaptureVideoRange; onSeek: (ms: number) => void }) {
  const intl = useIntl();
  const times = { start: formatVideoTime(range.startMs), end: formatVideoTime(range.endMs) };
  return (
    <ListItem>
      <Row spacing="1u" alignY="center">
        <Button
          size="compact"
          variant="outline"
          font="mono"
          aria-label={intl.formatMessage(messages.seekTo, times)}
          onClick={() => onSeek(range.startMs)}
        >
          <FormattedMessage {...messages.timeRange} values={times} />
        </Button>
        <Column alignY="center">
          <Tooltip whenTruncated>
            <TooltipTrigger render={<Text lineClamp={1} size="small" />}>
              <MessageText text={range.sourceText} />
            </TooltipTrigger>
            <TooltipContent>{range.sourceText}</TooltipContent>
          </Tooltip>
          <Text lineClamp={1} font="mono" size="xsmall" tone="subtle">
            {range.sourcePath ? `${range.sourcePath} · ` : ""}
            {range.key}
          </Text>
        </Column>
        {canChange ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={isSaving}
            aria-label={intl.formatMessage(messages.removeLabel, {
              text: range.sourceText,
              start: times.start,
            })}
            onClick={() => onRemoveRange(range.id)}
          >
            <FormattedMessage {...messages.remove} />
          </Button>
        ) : null}
      </Row>
    </ListItem>
  );
}

function TimeField({
  label,
  useCurrentLabel,
  value,
  onChange,
  onUseCurrent,
}: {
  label: MessageDescriptor;
  useCurrentLabel: MessageDescriptor;
  value: string;
  onChange: (value: string) => void;
  onUseCurrent: () => void;
}) {
  const intl = useIntl();
  return (
    <Rows spacing="0.5u">
      <Text tagName="span" size="xsmall" tone="subtle">
        <FormattedMessage {...label} />
      </Text>
      <Row spacing="1u">
        <Input
          font="mono"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={intl.formatMessage(label)}
        />
        <Button
          type="button"
          variant="outline"
          aria-label={intl.formatMessage(useCurrentLabel)}
          onClick={onUseCurrent}
        >
          <FormattedMessage {...messages.useCurrentTime} />
        </Button>
      </Row>
    </Rows>
  );
}

function VideoCaptions({ video, canChange, isSaving, onSetCaptions }: LoadedProps) {
  const intl = useIntl();
  const { captions } = video;
  // The chosen file stays an option when it is hidden from Files.
  const files =
    captions && !video.captionFiles.includes(captions.sourcePath)
      ? [captions.sourcePath, ...video.captionFiles]
      : video.captionFiles;
  return (
    <Rows tagName="section" spacing="1u">
      <SectionHeading title={messages.captionsTitle} help={messages.captionsHelp} />
      {files.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.captionsNoFiles} />
        </Text>
      ) : (
        <Select
          value={captions?.sourcePath ?? NO_CAPTIONS}
          disabled={!canChange || isSaving}
          onValueChange={(value) => {
            if (typeof value === "string") onSetCaptions(value === NO_CAPTIONS ? null : value);
          }}
        >
          <SelectTrigger aria-label={intl.formatMessage(messages.captionsTitle)} width="full">
            <SelectValue>
              {captions?.sourcePath ?? intl.formatMessage(messages.captionsNone)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_CAPTIONS}>
              <FormattedMessage {...messages.captionsNone} />
            </SelectItem>
            {files.map((file) => (
              <SelectItem key={file} value={file}>
                {file}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {captions ? (
        captions.status === "unavailable" ? (
          <Text size="xsmall" tone="critical" role="status">
            <FormattedMessage {...messages.captionsUnavailable} />
          </Text>
        ) : (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.captionsCues} values={{ count: captions.cues.length }} />
          </Text>
        )
      ) : null}
    </Rows>
  );
}
