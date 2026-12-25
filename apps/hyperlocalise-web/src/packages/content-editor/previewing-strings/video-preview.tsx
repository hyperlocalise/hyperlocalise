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
import { contentLang } from "@/lib/i18n/content-language";
import { Column } from "@/components/ui/layout/column";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ContentEditorVisualContextVideoLoader } from "./preview-loaders";
import { cn } from "@/lib/primitives/cn";
import { isErr } from "@/lib/primitives/result/results";
import type { ContentEditorVisualContextAsset } from "@/packages/strings/describing-strings/visual-context";
import type { HtmlPreviewStringLookup } from "@/lib/visual-context/html-preview-text";
import type {
  ProjectCaptureVideo,
  ProjectCaptureVideoCue,
} from "@/packages/screenshots/describing-screenshots/capture";
import {
  listVideoCaptures,
  videoCaptionLines,
  videoCuesAt,
  type VideoCaptionMode,
} from "@/lib/visual-context/video-captions";
import { formatVideoTime } from "@/packages/screenshots/describing-screenshots/video-time";

import { contentEditorVideoPreviewMessages as messages } from "./video-preview.messages";

const NO_CUES: ProjectCaptureVideoCue[] = [];

export type ContentEditorVideoPreviewProps = {
  assets: readonly ContentEditorVisualContextAsset[] | undefined;
  /** `assets` are still the previous string's, because this string's are loading. */
  isPending?: boolean;
  segmentKey: string;
  sourceText: string;
  /** The editor's text for the string, unsaved edits included. */
  targetText: string;
  sourceLocale: string;
  targetLocale: string;
  loadVideo: ContentEditorVisualContextVideoLoader;
  lookupString?: HtmlPreviewStringLookup;
};

/**
 * The recordings related to the string. A string can be in one two ways, shown apart: text
 * recorded in the picture, which the player goes to, and a caption, which plays over the
 * picture with the draft as the reviewer types.
 */
export const ContentEditorVideoPreview = observer(function ContentEditorVideoPreview(
  props: ContentEditorVideoPreviewProps,
) {
  const intl = useIntl();
  const captures = useMemo(() => listVideoCaptures(props.assets), [props.assets]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [mode, setMode] = useState<VideoCaptionMode>("target");
  const capture = captures.find((item) => item.captureId === chosen) ?? captures[0];
  if (!capture) return null;

  // The recording on screen stays for the next string when that string is in it too, wherever
  // it comes in that string's list.
  if (capture.captureId !== chosen) setChosen(capture.captureId);

  return (
    <Rows spacing="1u" data-testid="content-editor-video-preview">
      {captures.length > 1 ? (
        <Row spacing="1u" alignY="center">
          <RowLabel label={messages.videoLabel} />
          <Select
            value={capture.captureId}
            onValueChange={(value) => {
              if (typeof value === "string") setChosen(value);
            }}
          >
            <SelectTrigger
              size="sm"
              aria-label={intl.formatMessage(messages.videoLabel)}
              width="full"
            >
              <SelectValue>{captureTitle(capture)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {captures.map((item) => (
                <SelectItem key={item.captureId} value={item.captureId}>
                  {captureTitle(item)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
      ) : null}
      <VideoCapture
        key={`${capture.revisionId}:${props.targetLocale}`}
        {...props}
        capture={capture}
        mode={mode}
        onModeChange={setMode}
      />
    </Rows>
  );
});

function captureTitle(capture: ContentEditorVisualContextAsset) {
  return capture.title?.trim() || capture.screenId;
}

function RowLabel({ label }: { label: MessageDescriptor }) {
  return (
    <Column tagName="span" width="4rem" alignY="center" textSize="xsmall" textTone="subtle">
      <FormattedMessage {...label} />
    </Column>
  );
}

type VideoLoad =
  | { status: "loading" }
  | { status: "failed"; posterUrl?: string | null }
  | { status: "ready"; video: ProjectCaptureVideo };

const VideoCapture = observer(function VideoCapture(
  props: ContentEditorVideoPreviewProps & {
    capture: ContentEditorVisualContextAsset;
    mode: VideoCaptionMode;
    onModeChange: (mode: VideoCaptionMode) => void;
  },
) {
  const { capture, mode, segmentKey, targetLocale } = props;
  const intl = useIntl();
  const title = captureTitle(capture);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<VideoLoad>({ status: "loading" });
  // The loader may be a new function on every render; only the revision and language decide.
  const loadVideoRef = useRef(props.loadVideo);
  useLayoutEffect(() => {
    loadVideoRef.current = props.loadVideo;
  }, [props.loadVideo]);

  useEffect(() => {
    let current = true;
    setLoad({ status: "loading" });
    void loadVideoRef
      .current(capture.revisionId, targetLocale)
      .then((result) => {
        if (!current) return;
        setLoad(isErr(result) ? { status: "failed" } : { status: "ready", video: result.value });
      })
      .catch(() => {
        if (current) setLoad({ status: "failed" });
      });
    return () => {
      current = false;
    };
  }, [capture.revisionId, targetLocale, attempt]);

  const video = load.status === "ready" ? load.video : null;
  const posterUrl =
    load.status === "failed" ? (capture.fallbackImageUrl ?? load.posterUrl) : undefined;
  const captions = video?.captions ?? null;
  const cues = captions?.status === "ready" ? captions.cues : NO_CUES;
  // The string is a caption only when its own file is the one that plays: another file can
  // use the same cue keys.
  const activeKey = !props.isPending && capture.captionSourcePath ? segmentKey : null;
  const activeCue = activeKey ? cues.find((cue) => cue.key === activeKey) : undefined;
  const recorded = (props.isPending ? [] : capture.occurrences).flatMap((occurrence) =>
    occurrence.startMs !== undefined && occurrence.endMs !== undefined
      ? [{ startMs: occurrence.startMs, endMs: occurrence.endMs }]
      : [],
  );
  const startMs = recorded[0]?.startMs ?? activeCue?.startMs ?? null;
  const cuesOnScreen = useCuesOnScreen(videoRef, cues, video?.videoUrl ?? null);
  const lines = videoCaptionLines({
    cues: cuesOnScreen,
    sourcePath: captions?.sourcePath ?? "",
    mode,
    activeKey,
    sourceText: props.sourceText,
    targetText: props.targetText,
    sourceLocale: props.sourceLocale,
    targetLocale,
    lookup: props.lookupString,
  });

  const seek = (ms: number) => {
    if (videoRef.current) videoRef.current.currentTime = ms / 1000;
  };
  // Another string of the same recording moves the player there. It never starts playing by
  // itself.
  useEffect(() => {
    if (startMs !== null) seek(startMs);
  }, [startMs, segmentKey, video?.videoUrl]);

  const notice = !captions
    ? null
    : captions.status === "unavailable"
      ? messages.captionsUnavailable
      : !activeKey
        ? null
        : !activeCue
          ? messages.cueMissing
          : video && activeCue.startMs >= video.durationMs
            ? messages.cueAfterEnd
            : null;

  return (
    <Rows spacing="1u">
      {cues.length > 0 ? (
        <Row spacing="1u" alignY="center">
          <RowLabel label={messages.captionsLabel} />
          <ToggleGroup
            size="compact"
            aria-label={intl.formatMessage(messages.captionsLabel)}
            value={[mode]}
            onValueChange={(values: string[]) => {
              const next = values[0];
              if (next === "target" || next === "source" || next === "off") {
                props.onModeChange(next);
              }
            }}
          >
            <ToggleGroupItem value="target">
              <FormattedMessage {...messages.captionsTranslation} />
            </ToggleGroupItem>
            <ToggleGroupItem value="source">
              <FormattedMessage {...messages.captionsSource} />
            </ToggleGroupItem>
            <ToggleGroupItem value="off">
              <FormattedMessage {...messages.captionsOff} />
            </ToggleGroupItem>
          </ToggleGroup>
        </Row>
      ) : null}

      <figure className="overflow-hidden rounded-xl border border-border bg-background">
        <figcaption className="truncate border-b border-border px-3 py-(--editor-item-py-tight) text-xs text-muted-foreground">
          {title}
        </figcaption>
        {load.status === "loading" ? (
          <Box padding="1.5u" role="status">
            <VisuallyHidden>
              <FormattedMessage {...messages.loading} />
            </VisuallyHidden>
            <Skeleton shape="control" width="full" aspectRatio="16/9" />
          </Box>
        ) : null}
        {video ? (
          <div className="relative bg-black">
            <video
              ref={videoRef}
              src={video.videoUrl}
              poster={video.posterUrl ?? undefined}
              aria-label={intl.formatMessage(messages.playerLabel, { title })}
              controls
              // Full screen shows the bare video, without the captions over it.
              controlsList="nofullscreen nodownload noremoteplayback"
              disablePictureInPicture
              playsInline
              preload="metadata"
              className="block max-h-[60vh] w-full"
              style={{ aspectRatio: `${capture.viewport.width} / ${capture.viewport.height}` }}
              onLoadedMetadata={() => {
                if (startMs !== null) seek(startMs);
              }}
              onError={() => setLoad({ status: "failed", posterUrl: video.posterUrl })}
            />
            {lines.length > 0 ? (
              <div
                className="pointer-events-none absolute inset-x-2 bottom-18 flex flex-col items-center gap-1"
                data-testid="content-editor-video-captions"
              >
                {lines.map((line) => (
                  <p
                    key={line.key}
                    lang={contentLang(line.locale)}
                    dir="auto"
                    className={cn(
                      "max-w-full rounded-sm bg-black/75 px-2 py-0.5 text-center text-sm whitespace-pre-line text-white",
                      line.isActive && "ring-2 ring-primary",
                    )}
                  >
                    {line.text}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {load.status === "failed" ? (
          <Box padding="1.5u" display="flex" flexDirection="column" spacing="1u" alignY="start">
            <Text size="xsmall" lineHeight="relaxed" tone="subtle" role="status">
              <FormattedMessage {...messages.unavailable} />
            </Text>
            {/* Trying again asks for a new link: the old one may have expired. */}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setAttempt((value) => value + 1)}
            >
              <FormattedMessage {...messages.retry} />
            </Button>
            {posterUrl ? (
              // Signed object-storage URL; next/image cannot optimize it.
              <img
                src={posterUrl}
                alt={intl.formatMessage(messages.posterAlt, { title })}
                className="block h-auto w-full rounded-lg border border-border"
              />
            ) : null}
          </Box>
        ) : null}
      </figure>

      {recorded.length > 0 ? (
        <Rows spacing="0.5u">
          <TimeRow
            label={messages.recordedLabel}
            ranges={recorded}
            disabled={!video}
            onSeek={seek}
          />
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.recordedHelp} />
          </Text>
        </Rows>
      ) : null}
      {activeCue ? (
        <TimeRow
          label={messages.captionLabel}
          ranges={[activeCue]}
          disabled={!video}
          onSeek={seek}
        />
      ) : null}
      {notice ? (
        <Text size="xsmall" tone="subtle" role="status">
          <FormattedMessage {...notice} />
        </Text>
      ) : null}
    </Rows>
  );
});

function TimeRow({
  label,
  ranges,
  disabled,
  onSeek,
}: {
  label: MessageDescriptor;
  ranges: readonly { startMs: number; endMs: number }[];
  disabled: boolean;
  onSeek: (ms: number) => void;
}) {
  const intl = useIntl();
  return (
    <Row
      spacing="1u"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      textSize="xsmall"
      width="auto"
    >
      <Text tagName="span" tone="subtle" size="inherit">
        <FormattedMessage {...label} />
      </Text>
      {ranges.map((range) => {
        const values = { start: formatVideoTime(range.startMs), end: formatVideoTime(range.endMs) };
        return (
          <Button
            key={`${range.startMs}:${range.endMs}`}
            type="button"
            size="xs"
            variant="outline"
            font="mono"
            disabled={disabled}
            aria-label={intl.formatMessage(messages.seekTo, values)}
            onClick={() => onSeek(range.startMs)}
          >
            <FormattedMessage {...messages.timeRange} values={values} />
          </Button>
        );
      })}
    </Row>
  );
}

/**
 * The cues at the player's current time. `timeupdate` fires about four times a second, which is
 * late for a cue, so while the video plays every frame is checked. The component renders only
 * when the cues on screen change.
 */
function useCuesOnScreen(
  videoRef: RefObject<HTMLVideoElement | null>,
  cues: ProjectCaptureVideoCue[],
  videoUrl: string | null,
) {
  const [shown, setShown] = useState<ProjectCaptureVideoCue[]>(NO_CUES);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || cues.length === 0) {
      setShown(NO_CUES);
      return;
    }
    let frame = 0;
    const update = () => {
      const next = videoCuesAt(cues, Math.round(video.currentTime * 1000));
      setShown((previous) =>
        previous.length === next.length && previous.every((cue, index) => cue === next[index])
          ? previous
          : next,
      );
    };
    const tick = () => {
      update();
      frame = video.paused || video.ended ? 0 : requestAnimationFrame(tick);
    };
    const onPlay = () => {
      cancelAnimationFrame(frame);
      tick();
    };
    const events = ["timeupdate", "seeking", "seeked", "loadedmetadata", "pause"];
    for (const event of events) video.addEventListener(event, update);
    video.addEventListener("play", onPlay);
    update();
    return () => {
      cancelAnimationFrame(frame);
      for (const event of events) video.removeEventListener(event, update);
      video.removeEventListener("play", onPlay);
    };
  }, [videoRef, cues, videoUrl]);
  return shown;
}
