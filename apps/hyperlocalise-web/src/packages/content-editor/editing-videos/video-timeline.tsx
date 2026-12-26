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
import {
  ArrowsOutSimpleIcon,
  PauseIcon,
  PlayIcon,
  SpeakerHighIcon,
  SpeakerSlashIcon,
} from "@phosphor-icons/react";
import { useEffect, useRef } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { STATUS_STYLES } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { videoTimecode, type VideoTextElement } from "@/lib/projects/files/video-refinements";
import { IMAGE_TEXT_STATUS } from "@/packages/content-editor/editing-images/image-text-list";
import { imageTextListMessages } from "@/packages/content-editor/editing-images/image-text-list.messages";
import type { ImageTextState } from "@/packages/content-editor/editing-images/image-text-state";
import { videoTimelineMessages as messages } from "./video-timeline.messages";
import { isAtMoment, markLines, videoMoments } from "./video-text-state";
import { videoWorkspaceMessages } from "./video-workspace.messages";

/** Marks closer than this part of the timeline go on different lines. */
const MARK_GAP = 0.14;
const MARK_LINES = 4;
/** The browser stops the middle of the thumb this far from the ends of the track. */
const THUMB_HALF_REM = 0.5;

/** The buttons of the player, the time, and a mark for each moment with text. */
export function VideoTimeline({
  time: currentTime,
  duration,
  isPlaying,
  hasSound,
  disabled,
  elements,
  stateOf,
  onSeek,
  onPlayPause,
  onSoundChange,
  onFullscreen,
  onOpenText,
  readTime,
}: {
  time: number;
  duration: number;
  isPlaying: boolean;
  hasSound: boolean;
  disabled: boolean;
  /** In time order, as in the list. */
  elements: VideoTextElement[];
  stateOf: (element: VideoTextElement) => ImageTextState | null;
  onSeek: (time: number) => void;
  onPlayPause: () => void;
  onSoundChange: (hasSound: boolean) => void;
  onFullscreen: () => void;
  onOpenText: (id: string, byPointer: boolean) => void;
  /** Where the video is right now, between two changes of `time`. */
  readTime: () => number | undefined;
}) {
  const intl = useIntl();
  const playheadRef = useRef<HTMLInputElement>(null);
  const readTimeRef = useRef(readTime);
  useEffect(() => {
    readTimeRef.current = readTime;
  });
  // A video tells its time four times a second, which makes the playhead hop. Only the playhead
  // follows each frame, so the list beside it isn't drawn again for that.
  useEffect(() => {
    if (!isPlaying) return;
    let frame = requestAnimationFrame(function follow() {
      const now = readTimeRef.current();
      if (playheadRef.current && now !== undefined) playheadRef.current.value = String(now);
      frame = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frame);
  }, [isPlaying]);
  const end = duration || 1;
  const moments = videoMoments(elements);
  const lines = markLines(
    moments.map(({ timestamp }) => Math.min(1, timestamp / end)),
    MARK_GAP,
    MARK_LINES,
  );
  return (
    <Box
      tagName="section"
      display="flex"
      flexDirection="column"
      spacing="1u"
      border="standard"
      borderTone="faint"
      background="surface"
      paddingX="2u"
      paddingY="1.5u"
      aria-label={intl.formatMessage(videoWorkspaceMessages.timeline)}
    >
      <Row spacing="1u" alignY="center">
        <Button
          size="icon"
          shape="pill"
          disabled={disabled}
          aria-label={intl.formatMessage(isPlaying ? messages.pause : messages.play)}
          onClick={onPlayPause}
        >
          {isPlaying ? <PauseIcon weight="fill" /> : <PlayIcon weight="fill" />}
        </Button>
        <Text tagName="span" size="small" numeric="tabular">
          {videoTimecode(currentTime)} / {videoTimecode(duration)}
        </Text>
        <Box pushToEnd display="flex" alignY="center" spacing="0.5u">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={intl.formatMessage(hasSound ? messages.mute : messages.unmute)}
            onClick={() => onSoundChange(!hasSound)}
          >
            {hasSound ? <SpeakerHighIcon /> : <SpeakerSlashIcon />}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={disabled}
            aria-label={intl.formatMessage(messages.fullscreen)}
            onClick={onFullscreen}
          >
            <ArrowsOutSimpleIcon />
          </Button>
        </Box>
      </Row>
      <input
        ref={playheadRef}
        type="range"
        min={0}
        max={end}
        step={isPlaying ? "any" : 0.1}
        value={Math.min(currentTime, end)}
        disabled={disabled}
        onChange={(event) => onSeek(Number(event.target.value))}
        aria-label={intl.formatMessage(videoWorkspaceMessages.seek)}
        aria-valuetext={videoTimecode(currentTime)}
        className="h-5 w-full accent-primary pointer-coarse:h-11"
      />
      {duration && moments.length ? (
        // oxlint-disable-next-line hyperlocalise/no-raw-html -- as high as its lines of marks
        <div className="relative" style={{ height: `${(Math.max(...lines) + 1) * 1.75}rem` }}>
          {moments.map((moment, index) => {
            const states = moment.elements.map(stateOf);
            const state = states.find((each) => each === "outdated") ?? states[0] ?? null;
            const StateIcon =
              state === "outdated" ? STATUS_STYLES[IMAGE_TEXT_STATUS.outdated].icon : null;
            const first = intl.formatNumber(moment.first + 1);
            const last = intl.formatNumber(moment.first + moment.elements.length);
            const isRange = moment.elements.length > 1;
            const range = intl.formatMessage(messages.range, { first, last });
            const time = videoTimecode(moment.timestamp);
            const name = isRange
              ? intl.formatMessage(messages.markOfSeveral, { range, time })
              : intl.formatMessage(messages.markOfOne, { index: first, time });
            const position = Math.min(1, moment.timestamp / end);
            return (
              <button
                key={moment.elements[0]!.id}
                type="button"
                data-slot="media-mark"
                aria-label={
                  state === null
                    ? name
                    : intl.formatMessage(messages.markWithState, {
                        mark: name,
                        state: intl.formatMessage(imageTextListMessages[state]),
                      })
                }
                aria-current={isAtMoment(moment.elements[0]!, currentTime) || undefined}
                onClick={(event) => onOpenText(moment.elements[0]!.id, event.detail > 0)}
                className={cn(
                  // oxlint-disable-next-line hyperlocalise/no-outset-state-indicators -- nothing around the timeline clips, and inside a filled mark the outline would not show
                  "absolute flex h-6 min-w-6 -translate-x-1/2 items-center justify-center gap-0.5 rounded-sm px-1 text-xs tabular-nums transition-[scale] duration-feedback ease-out-quint motion-safe:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rtl:translate-x-1/2",
                  state === "outdated"
                    ? "bg-warning-solid text-warning-foreground"
                    : "bg-primary-solid text-primary-foreground",
                  isAtMoment(moment.elements[0]!, currentTime) && "ring-2 ring-ring ring-offset-2",
                )}
                style={{
                  insetInlineStart: `calc(${THUMB_HALF_REM}rem + ${position} * (100% - ${THUMB_HALF_REM * 2}rem))`,
                  top: `${lines[index]! * 1.75}rem`,
                }}
              >
                {isRange ? range : first}
                {StateIcon ? <StateIcon aria-hidden className="size-3" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </Box>
  );
}
